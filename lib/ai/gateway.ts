import { env } from '@/lib/env'
import { generateTraceId, logLlmCall, logLlmEvent } from './tracing'

export type LlmProviderName = 'bizrouter' | 'local'

const BIZROUTER_FALLBACK_MODEL = 'bizrouter/deepseek-v4.1-flash'

const PROVIDERS: LlmProviderName[] = ['bizrouter', 'local']

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  name?: string
  tool_call_id?: string
  tool_calls?: ToolCall[]
}

export type ResponseFormat = 'json' | { schema: object }

export interface GatewayCompletionOptions {
  model?: string
  messages: ChatMessage[]
  tools?: unknown[]
  tool_choice?: string
  baseUrl?: string
  apiKey?: string
  maxTokens?: number
  temperature?: number
  userId?: string
  preferred?: LlmProviderName
  responseFormat?: ResponseFormat
  traceId?: string
}

export interface GatewayCompletionResult {
  content: string
  tool_calls?: ToolCall[]
  model: string
}

interface ProviderConfig {
  name: LlmProviderName
  apiKey?: string
  baseUrl: string
  model: string
  isConfigured: boolean
}

function getProviderConfig(
  name: LlmProviderName,
  overrides: { baseUrl?: string; apiKey?: string; model?: string } = {},
): ProviderConfig | null {
  switch (name) {
    case 'bizrouter':
      return {
        name,
        apiKey: overrides.apiKey ?? env.BIZROUTER_API_KEY,
        baseUrl: overrides.baseUrl ?? env.BIZROUTER_BASE_URL,
        model: overrides.model ?? env.BIZROUTER_MODEL,
        isConfigured: !!(overrides.apiKey ?? env.BIZROUTER_API_KEY),
      }
    case 'local':
      return {
        name,
        apiKey: overrides.apiKey,
        baseUrl: overrides.baseUrl ?? env.LOCAL_LLM_BASE_URL ?? '',
        model: overrides.model ?? env.LOCAL_LLM_MODEL ?? 'local-model',
        isConfigured: !!env.LOCAL_LLM_BASE_URL,
      }
    default:
      return null
  }
}

function injectJsonInstruction(
  messages: ChatMessage[],
  responseFormat?: ResponseFormat,
): ChatMessage[] {
  if (!responseFormat) return messages
  let instruction = 'You must respond with valid JSON only.'
  if (typeof responseFormat === 'object' && responseFormat.schema) {
    instruction += ` Follow this JSON schema: ${JSON.stringify(responseFormat.schema)}`
  }

  const hasSystem = messages.some((m) => m.role === 'system')
  if (hasSystem) {
    return messages.map((m) =>
      m.role === 'system' ? { ...m, content: `${m.content}\n\n${instruction}` } : m,
    )
  }
  return [{ role: 'system', content: instruction }, ...messages]
}

async function callOpenAiCompatible(
  config: ProviderConfig,
  options: GatewayCompletionOptions,
): Promise<GatewayCompletionResult> {
  const messages = injectJsonInstruction(options.messages, options.responseFormat)
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    max_tokens: options.maxTokens ?? 1024,
    temperature: options.temperature ?? 0.3,
  }

  // 추론 토큰이 max_tokens를 다 쓰면 빈 답이 나오므로 effort를 낮추고 상한을 1024 이상으로 둔다
  if (config.name === 'bizrouter') {
    body.reasoning_effort = 'low'
    body.max_tokens = Math.max(body.max_tokens as number, 1024)
  }

  if (options.tools && options.tools.length > 0) {
    body.tools = options.tools
    if (options.tool_choice) body.tool_choice = options.tool_choice
  }

  if (options.responseFormat) {
    body.response_format = { type: 'json_object' }
  }

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(config.name === 'bizrouter' ? { 'X-Title': 'EUM Platform' } : {}),
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`LLM API 오류: ${err}`)
  }

  const data = await res.json()
  const message = data.choices?.[0]?.message ?? {}
  return {
    content: message.content ?? '',
    tool_calls: message.tool_calls,
    model: data.model ?? config.model,
  }
}

function buildProviderOrder(preferred: LlmProviderName): LlmProviderName[] {
  return [preferred, ...PROVIDERS.filter((p) => p !== preferred)]
}

/** 호출 가능한 LLM 공급자가 하나라도 설정돼 있는지 */
export function isLlmConfigured(): boolean {
  return PROVIDERS.some((p) => getProviderConfig(p)?.isConfigured)
}

export async function chatCompletionGateway(
  options: GatewayCompletionOptions,
): Promise<GatewayCompletionResult> {
  const traceId = options.traceId ?? generateTraceId()
  const primary = options.preferred ?? env.PRIMARY_LLM_PROVIDER ?? 'bizrouter'
  const order = buildProviderOrder(primary)

  let lastError: Error | undefined
  const start = Date.now()

  const logDuration = () => Date.now() - start

  for (const name of order) {
    const isPrimary = name === primary
    const config = getProviderConfig(name, {
      baseUrl: isPrimary ? options.baseUrl : undefined,
      apiKey: isPrimary ? options.apiKey : undefined,
      model: isPrimary ? options.model : undefined,
    })

    if (!config || !config.isConfigured) continue

    try {
      let result: GatewayCompletionResult
      try {
        result = await callOpenAiCompatible(config, options)
      } catch (e) {
        // BizRouter 기본 모델 실패 시 폴백 모델로 1회만 재시도
        if (config.name !== 'bizrouter' || config.model === BIZROUTER_FALLBACK_MODEL) throw e
        result = await callOpenAiCompatible({ ...config, model: BIZROUTER_FALLBACK_MODEL }, options)
      }
      const duration = logDuration()

      void logLlmEvent({
        traceId,
        userId: options.userId,
        model: result.model,
        durationMs: duration,
        tokens: undefined,
      })
      void logLlmCall({
        user_id: options.userId,
        model: result.model,
        messages: options.messages,
        response: result.content,
        tool_calls: result.tool_calls,
        duration_ms: duration,
        error: null,
      })

      return result
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
      void logLlmEvent({
        traceId,
        userId: options.userId,
        model: config.model,
        durationMs: logDuration(),
        error: lastError.message,
      })
    }
  }

  void logLlmEvent({
    traceId,
    userId: options.userId,
    model: options.model,
    durationMs: logDuration(),
    error: lastError?.message ?? 'LLM API not configured',
  })
  throw lastError ?? new Error('LLM API not configured')
}
