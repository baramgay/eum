import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import type { QueryResult } from '@/lib/nlquery'
import { retrieveContext } from '@/lib/ai/retriever'
import { enrichSources } from '@/lib/ai/context-builder'
import { buildSystemPrompt } from '@/lib/ai/prompts'
import { buildFollowUpQuestions } from '@/lib/ai/followups'
import { detectIntentHints, formatIntentHintBlock } from '@/lib/ai/intent-hints'
import {
  executeToolCallsParallel,
  isPrimaryToolResult,
} from '@/lib/ai/tool-executor'
import { chatCompletionGateway, type ChatMessage, type ToolCall } from '@/lib/ai/gateway'
import { generateTraceId } from '@/lib/ai/tracing'
import { checkAndIncrementQuota, GUEST_USER_ID } from '@/lib/ai/quotas'
import { isAuthDisabled } from '@/lib/auth-mode'
import { sanitizeForLlm, sanitizeOutput } from '@/lib/ai/safety'
import { buildDynamicTools } from '@/lib/ai/tools'
import type { AccessScope } from '@/lib/ai/nl-to-sql'
import { SlidingWindowRateLimiter, aiIpLimiter, getClientIp } from '@/lib/rate-limit'
import type { SupabaseClient } from '@supabase/supabase-js'

const limiter = new SlidingWindowRateLimiter(60_000, 10)
/** 도구 호출 라운드 상한 — 무한 루프 방지 */
const MAX_TOOL_ROUNDS = 3

function buildTitle(text: string): string {
  const trimmed = text.trim()
  return trimmed.length > 22 ? trimmed.slice(0, 22) + '…' : trimmed
}

async function callLlm(
  messages: ChatMessage[],
  tools: unknown[],
  userId: string,
  traceId: string,
): Promise<{ content: string; tool_calls?: ToolCall[]; model?: string }> {
  return chatCompletionGateway({
    messages,
    tools,
    tool_choice: 'auto',
    userId,
    traceId,
  })
}

interface ChatBody {
  messages?: ChatMessage[]
  conversation_id?: string
}

async function loadConversationMessages(
  supabase: SupabaseClient,
  conversationId: string,
  userId: string,
): Promise<ChatMessage[]> {
  const { data: conv } = await supabase
    .from('conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('user_id', userId)
    .single()

  if (!conv) return []

  const { data: rows } = await supabase
    .from('conversation_messages')
    .select('role,content,tool_calls')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })

  return (rows ?? []).map((r) => ({
    role: r.role as ChatMessage['role'],
    content: r.content ?? '',
    tool_calls: r.tool_calls,
  }))
}

async function upsertConversation(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string | undefined,
  messages: ChatMessage[],
): Promise<string | undefined> {
  const firstUser = messages.find((m) => m.role === 'user')
  const title = firstUser ? buildTitle(firstUser.content) : '새 대화'

  if (conversationId) {
    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .eq('id', conversationId)
      .eq('user_id', userId)
      .single()

    if (existing) {
      await supabase
        .from('conversations')
        .update({ title, updated_at: new Date().toISOString() })
        .eq('id', conversationId)
      return conversationId
    }
  }

  const { data: created } = await supabase
    .from('conversations')
    .insert({ user_id: userId, title })
    .select('id')
    .single()

  return created?.id ?? undefined
}

async function saveMessages(
  supabase: SupabaseClient,
  conversationId: string,
  messages: ChatMessage[],
): Promise<void> {
  if (messages.length === 0) return
  await supabase.from('conversation_messages').insert(
    messages.map((m) => ({
      conversation_id: conversationId,
      role: m.role,
      content: m.content,
      tool_calls: m.tool_calls ?? null,
    })),
  )
}

export async function POST(req: NextRequest) {
  if (!aiIpLimiter.isAllowed(getClientIp(req)).allowed) {
    return NextResponse.json({ error: '너무 많은 요청입니다. 잠시 후 다시 시도해 주세요.' }, { status: 429 })
  }
  const authClient = await createClient()
  const { data: { user }, error: userError } = await authClient.auth.getUser()
  // 공개 체험 게스트: 대화 저장 없이 공개 데이터 범위·전체 일일 총량 안에서 허용
  const guest = !user && isAuthDisabled()
  if (!guest && (userError || !user)) {
    return NextResponse.json({ error: '인증되지 않았습니다' }, { status: 401 })
  }
  const userId = user?.id ?? GUEST_USER_ID

  // 분당 10회 속도 제한(게스트는 IP 단위)
  const rate = limiter.isAllowed(user ? userId : `guest:${getClientIp(req)}`)
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '너무 많은 요청입니다. 잠시 후 다시 시도해 주세요.' },
      {
        status: 429,
        headers: {
          'X-RateLimit-Limit': '10',
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(rate.resetAt),
        },
      },
    )
  }

  let body: ChatBody = {}
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON 본문을 파싱할 수 없습니다' }, { status: 400 })
  }

  const clientMessages = (body.messages ?? []).filter(
    (m): m is ChatMessage =>
      !!m && (m.role === 'user' || m.role === 'assistant' || m.role === 'system' || m.role === 'tool'),
  )
  const lastUser = [...clientMessages].reverse().find((m) => m.role === 'user')
  if (!lastUser) {
    return NextResponse.json({ error: '사용자 메시지가 필요합니다' }, { status: 400 })
  }

  // 안전 레이어: 민감정보 마스킹 + 프롬프트 인젝션 탐지
  const { sanitized: sanitizedUserContent, injection } = sanitizeForLlm(lastUser.content)
  if (injection) {
    return NextResponse.json(
      { error: '부적절한 프롬프트가 감지되어 처리할 수 없습니다.' },
      { status: 400 },
    )
  }

  const supabase = await createServiceClient()

  // 원자적 할당량 체크 + 첫 번째 LLM 호출 카운터 증가 (TOCTOU 방지)
  const quota = await checkAndIncrementQuota(userId, supabase)
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.reason }, { status: 429 })
  }

  const traceId = generateTraceId()

  // 서버 측 대화 기록 로드 및 병합
  let conversationId: string | null | undefined = guest ? undefined : body.conversation_id
  const serverMessages = conversationId
    ? await loadConversationMessages(supabase, conversationId, userId)
    : []

  const conversationMessages = serverMessages.length > 0
    ? [...serverMessages, { ...lastUser, content: sanitizedUserContent }]
    : clientMessages.map((m) =>
        m.role === 'user' && m === lastUser ? { ...m, content: sanitizedUserContent } : m,
      )

  conversationId = guest ? null : await upsertConversation(supabase, userId, conversationId, conversationMessages)

  const intentHint = detectIntentHints(sanitizedUserContent)
  const intentBlock = formatIntentHintBlock(intentHint)

  const [sources, tools] = await Promise.all([
    retrieveContext(supabase, sanitizedUserContent, 6),
    buildDynamicTools(supabase),
  ])
  const enrichedSources = await enrichSources(supabase, sources)
  const systemPrompt = buildSystemPrompt(enrichedSources, intentBlock)

  try {
    const scope: AccessScope = guest ? { role: 'public' } : {
      role: user?.app_metadata?.role as string | undefined,
      tenantId: user?.app_metadata?.tenant_id as string | undefined,
    }

    // 멀티 라운드 도구 루프 (라운드 내 도구는 병렬 실행)
    let workingMessages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...conversationMessages,
    ]
    let assistantContent = ''
    let toolResult: QueryResult | undefined
    let lastModel: string | undefined
    let lastToolCalls: ToolCall[] | undefined
    const toolTrace: { name: string; ok: boolean; summary?: string }[] = []

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      if (round > 0) {
        const q = await checkAndIncrementQuota(userId, supabase)
        if (!q.allowed) break
      }

      const llmOut = await callLlm(workingMessages, tools, userId, traceId)
      lastModel = llmOut.model
      assistantContent = llmOut.content ?? assistantContent

      const calls = llmOut.tool_calls
      if (!calls || !Array.isArray(calls) || calls.length === 0) {
        break
      }

      lastToolCalls = calls as ToolCall[]
      workingMessages.push({
        role: 'assistant',
        content: llmOut.content ?? '',
        tool_calls: lastToolCalls,
      })

      const executed = await executeToolCallsParallel(supabase, lastToolCalls, userId, scope)
      for (const { call, exec } of executed) {
        const { content, result } = exec
        const ok = !content.includes('"error"') || !!result
        toolTrace.push({
          name: call.function.name,
          ok,
          summary: result?.summary ?? result?.intent ?? undefined,
        })
        if (result && isPrimaryToolResult(call.function.name)) {
          if (!toolResult || (result.rows?.length ?? 0) >= (toolResult.rows?.length ?? 0)) {
            toolResult = result
          }
        }
        workingMessages.push({
          role: 'tool',
          content,
          tool_call_id: call.id,
        })
      }
    }

    // 도구만 호출하고 최종 텍스트가 비면 요약 문장 보강
    if (!assistantContent.trim() && toolResult) {
      assistantContent =
        toolResult.summary ||
        `조회 결과 ${toolResult.rows?.length ?? 0}건을 가져왔습니다. 아래 표를 확인하세요.`
    }

    const { sanitized: sanitizedOutput, toxic } = sanitizeOutput(assistantContent)
    if (toxic) {
      return NextResponse.json(
        { error: '부적절한 응답이 생성되어 반환할 수 없습니다.' },
        { status: 500 },
      )
    }

    const follow_up = buildFollowUpQuestions({
      question: sanitizedUserContent,
      sources: enrichedSources,
      result: toolResult,
      max: 4,
    })

    // 대화 메시지 저장
    if (conversationId) {
      await saveMessages(supabase, conversationId, [
        { role: 'user', content: sanitizedUserContent },
        { role: 'assistant', content: sanitizedOutput, tool_calls: lastToolCalls },
      ])
      await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId)
    }

    return NextResponse.json({
      content: sanitizedOutput,
      result: toolResult,
      sources: enrichedSources,
      model: lastModel,
      conversation_id: conversationId,
      follow_up,
      tool_trace: toolTrace,
      intent_keys: intentHint?.keys ?? [],
      trace_id: traceId,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[ai/chat] 실패:', msg)
    const friendly =
      msg.includes('not configured') || msg.includes('LLM API')
        ? 'AI 엔진에 연결할 수 없습니다. 관리자에게 LLM(BizRouter) 설정을 확인해 주세요.'
        : msg
    return NextResponse.json({ error: friendly }, { status: 500 })
  }
}
