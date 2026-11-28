/**
 * 데이터 수집(Collection) 모듈 — 외부 API/파일 자동 수집 워크플로우
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { inferSchema } from './submission'
import { randomHex } from './utils'
import { runAll } from './quality'
import { safeFetch } from './net-guard'
import {
  isPublicDataPortalUrl,
  normalizePublicDataPortalResponse,
  parseXmlOrJson,
} from './collector/adapters/public-data-portal'

// ─── auth_value 암호화/복호화 ──────────────────────────────────────────────
// 빌드 시 모듈 로드 오류 방지: 함수 호출 시점에 검증 (lazy init)
function requireCollectionSecret(): string {
  const raw = process.env.COLLECTION_SECRET
  if (!raw) throw new Error('COLLECTION_SECRET 환경변수가 설정되지 않았습니다. 32바이트 이상의 AES-256 키를 설정해 주세요.')
  return raw
}

// 레거시(v1) 형식 전용 키 파생 — 과거 데이터 복호화 하위 호환을 위해서만 유지한다.
// 고정 문자 패딩이라 키 스트레칭 효과가 없어 신규 암호화에는 사용하지 않는다.
function legacyCbcKey(secret: string): Buffer {
  return Buffer.from(secret.padEnd(32, '!').slice(0, 32))
}

const GCM_PREFIX = 'gcm1:'

/**
 * AES-256-GCM + scrypt 키 파생(랜덤 salt) 방식. 이전 CBC 방식은 무결성 태그가 없어
 * 암호문 변조를 탐지하지 못하고, 키 파생도 단순 패딩이라 스트레칭 효과가 없었다.
 * 형식: `gcm1:<salt>:<iv>:<authTag>:<ciphertext>` (hex).
 */
export function encryptAuthValue(plain: string): string {
  const secret = requireCollectionSecret()
  const salt = randomBytes(16)
  const key = scryptSync(secret, salt, 32)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return GCM_PREFIX + [salt, iv, tag, enc].map(b => b.toString('hex')).join(':')
}

export function decryptAuthValue(encrypted: string): string {
  if (encrypted.startsWith(GCM_PREFIX)) {
    const parts = encrypted.slice(GCM_PREFIX.length).split(':')
    if (parts.length !== 4) return encrypted
    const [saltHex, ivHex, tagHex, encHex] = parts
    try {
      const secret = requireCollectionSecret()
      const key = scryptSync(secret, Buffer.from(saltHex, 'hex'), 32)
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'))
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
      return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8')
    } catch {
      return encrypted  // 복호화·무결성 검증 실패 시 원본 반환 (하위 호환)
    }
  }

  // 레거시(v1) AES-256-CBC 형식(iv:enc) — 과거 저장된 값 하위 호환
  const [ivHex, encHex] = encrypted.split(':')
  if (!ivHex || !encHex) return encrypted  // 평문이면 그대로 반환 (하위 호환)
  try {
    const secret = requireCollectionSecret()
    const decipher = createDecipheriv('aes-256-cbc', legacyCbcKey(secret), Buffer.from(ivHex, 'hex'))
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8')
  } catch {
    return encrypted  // 복호화 실패 시 원본 반환 (하위 호환)
  }
}

// connector_config(JSONB)에 담기는 postgres/sftp/api 커넥터 자격증명 필드.
// auth_value와 달리 이 값들은 그동안 평문으로 저장·조회되었다 (보안 진단 결과 반영).
const CONNECTOR_SECRET_KEYS = ['password', 'privateKey', 'authValue'] as const

/** connector_config 저장 전, 자격증명 필드를 auth_value와 동일한 AES-256-CBC 방식으로 암호화한다. */
export function encryptConnectorConfig<T extends Record<string, unknown> | null | undefined>(config: T): T {
  if (!config || typeof config !== 'object') return config
  const result: Record<string, unknown> = { ...config }
  for (const key of CONNECTOR_SECRET_KEYS) {
    const value = result[key]
    if (typeof value === 'string' && value.length > 0) {
      result[key] = encryptAuthValue(value)
    }
  }
  return result as T
}

/** connector_config를 클라이언트로 반환하기 전, 자격증명 필드를 제거한다 (auth_value와 동일하게 응답에서 제외). */
export function redactConnectorConfig<T extends Record<string, unknown> | null | undefined>(config: T): T {
  if (!config || typeof config !== 'object') return config
  const result: Record<string, unknown> = { ...config }
  for (const key of CONNECTOR_SECRET_KEYS) {
    if (key in result) delete result[key]
  }
  return result as T
}

export type AuthType      = 'none' | 'api_key' | 'bearer'
export type RespFormat    = 'json' | 'csv' | 'xml'
export type ScheduleType  = 'manual' | 'daily' | 'weekly' | 'monthly'
export type JobStatus     = 'idle' | 'running' | 'success' | 'failed'
export type PaginationType = 'none' | 'page' | 'offset' | 'cursor'

export interface CollectionSource {
  source_id:    string
  tenant_id:    string
  title:        string
  description:  string | null
  url:          string
  method:       string
  auth_type:    AuthType
  auth_key:     string | null
  auth_value:   string | null
  query_params: Record<string, string>
  request_body: Record<string, unknown> | null
  resp_format:  RespFormat
  json_path:    string | null
  theme:        string | null
  keywords:     string | null
  license:      string | null
  // 페이지네이션 설정 (공공데이터포털 기본값)
  pagination_type:       PaginationType
  pagination_page_param: string | null  // 기본: 'pageNo'
  pagination_size_param: string | null  // 기본: 'numOfRows'
  pagination_size:       number | null  // 기본: 1000
  pagination_total_path: string | null  // JSON path to total count, 기본: '$.totalCount'
  created_at:   string
  updated_at:   string
}

export interface CollectionJob {
  job_id:        string
  source_id:     string
  tenant_id:     string
  schedule_type: ScheduleType
  status:        JobStatus
  enabled:       boolean
  last_run_at:   string | null
  next_run_at:   string | null
  last_log_id:   string | null
  created_at:    string
}

export const newCollectId      = () => 'csrc_' + randomHex(4)
export const newJobId          = () => 'cjob_' + randomHex(4)
export const newLogId          = () => 'clog_' + randomHex(4)
export const newCollectTableName = (tenantId: string) =>
  'col_' + tenantId.slice(0, 8) + '_' + randomHex(4)

/** $.a.b.c 경로로 중첩 객체 탐색, 배열이면 그대로, 객체면 래핑, null이면 [] */
export function extractByJsonPath(
  payload: unknown,
  path: string,
): Record<string, unknown>[] {
  if (!path || path === '$') {
    if (Array.isArray(payload)) return payload as Record<string, unknown>[]
    if (payload && typeof payload === 'object') return [payload as Record<string, unknown>]
    return []
  }

  // $.a.b.c → ['a','b','c']
  const parts = path.replace(/^\$\.?/, '').split('.')
  let cur: unknown = payload
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return []
    cur = (cur as Record<string, unknown>)[part]
  }

  if (Array.isArray(cur)) return cur as Record<string, unknown>[]
  if (cur && typeof cur === 'object') return [cur as Record<string, unknown>]
  return []
}

/** 첫 줄 헤더, 큰따옴표 필드 처리 포함 CSV 파싱 */
export function parseCsv(text: string): Record<string, unknown>[] {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return []

  function splitLine(line: string): string[] {
    const result: string[] = []
    let current = ''
    let inQuote = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        // 이중 따옴표 escape 처리
        if (inQuote && line[i + 1] === '"') { current += '"'; i++ }
        else inQuote = !inQuote
      } else if (ch === ',' && !inQuote) {
        result.push(current); current = ''
      } else {
        current += ch
      }
    }
    result.push(current)
    return result
  }

  const headers = splitLine(lines[0])
  return lines.slice(1).filter(l => l.trim()).map(line => {
    const vals = splitLine(line)
    return Object.fromEntries(headers.map((h, i) => {
      const v = vals[i] ?? ''
      const n = Number(v)
      return [h, v === '' ? null : isNaN(n) ? v : n]
    }))
  })
}

/** 스케줄 유형에 따라 다음 실행 시각 계산 */
export function calcNextRunAt(scheduleType: ScheduleType): string | null {
  if (scheduleType === 'manual') return null
  const now = new Date()

  if (scheduleType === 'daily') {
    const next = new Date(now)
    next.setDate(next.getDate() + 1)
    next.setHours(0, 0, 0, 0)
    return next.toISOString()
  }

  if (scheduleType === 'weekly') {
    const next = new Date(now)
    // 다음 월요일 자정
    const daysUntilMonday = (8 - next.getDay()) % 7 || 7
    next.setDate(next.getDate() + daysUntilMonday)
    next.setHours(0, 0, 0, 0)
    return next.toISOString()
  }

  // monthly: 다음달 1일
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0)
  return next.toISOString()
}

interface FetchResult {
  rows:     Record<string, unknown>[]
  rawCount: number
  pagesFetched?: number
}

type PageProgressCallback = (fetched: number, total: number | null, page: number) => void

const MAX_ROWS         = 100_000
const FETCH_TIMEOUT_MS = 30_000  // 공공데이터 API는 느릴 수 있음
const MAX_RETRIES      = 3
const RETRY_DELAYS_MS  = [1_000, 2_000, 4_000]

function buildHeaders(src: CollectionSource): Record<string, string> {
  const headers: Record<string, string> = {}
  if (src.auth_type === 'api_key' && src.auth_key && src.auth_value) {
    headers[src.auth_key] = decryptAuthValue(src.auth_value)
  } else if (src.auth_type === 'bearer' && src.auth_value) {
    headers['Authorization'] = `Bearer ${decryptAuthValue(src.auth_value)}`
  }
  if (src.method === 'POST' && src.request_body) {
    headers['Content-Type'] = 'application/json'
  }
  return headers
}

async function fetchOnce(
  urlStr: string,
  src: CollectionSource,
  extraParams: Record<string, string> = {},
): Promise<Response> {
  const url = new URL(urlStr)
  if (src.query_params) {
    Object.entries(src.query_params).forEach(([k, v]) => url.searchParams.set(k, v))
  }
  Object.entries(extraParams).forEach(([k, v]) => url.searchParams.set(k, v))

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await safeFetch(url.toString(), {
      method:  src.method,
      headers: buildHeaders(src),
      body:    src.method === 'POST' && src.request_body
                 ? JSON.stringify(src.request_body)
                 : undefined,
      signal:  controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().then(t => t.slice(0, 200))}`)
    return res
  } finally {
    clearTimeout(timer)
  }
}

async function fetchWithRetry(
  urlStr: string,
  src: CollectionSource,
  extraParams: Record<string, string> = {},
): Promise<Response> {
  let lastErr: Error = new Error('알 수 없는 오류')
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fetchOnce(urlStr, src, extraParams)
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e))
      const isAbort = lastErr.name === 'AbortError'
      // AbortError(타임아웃)나 HTTP 4xx는 재시도 불필요
      if (isAbort || lastErr.message.startsWith('HTTP 4')) throw lastErr
      if (attempt < MAX_RETRIES) {
        await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]))
      }
    }
  }
  throw lastErr
}

function parsePayload(text: string, src: CollectionSource): unknown {
  if (src.resp_format === 'xml') {
    return parseXmlOrJson(text)
  }
  return JSON.parse(text)
}

function extractRows(payload: unknown, src: CollectionSource): Record<string, unknown>[] {
  if (src.json_path) {
    return extractByJsonPath(payload, src.json_path)
  }
  if (isPublicDataPortalUrl(src.url)) {
    return normalizePublicDataPortalResponse(payload)
  }
  return Array.isArray(payload) ? payload as Record<string, unknown>[] : [payload as Record<string, unknown>]
}

async function parseResponse(res: Response, src: CollectionSource): Promise<Record<string, unknown>[]> {
  const text = await res.text()
  if (src.resp_format === 'csv') {
    return parseCsv(text)
  }
  const payload = parsePayload(text, src)
  return extractRows(payload, src)
}

/** auth_type별 헤더 구성, resp_format별 파싱, 페이지네이션 자동 처리 */
export async function fetchSource(
  src: CollectionSource,
  onPageProgress?: PageProgressCallback,
): Promise<FetchResult> {
  const paginationType = src.pagination_type ?? 'none'

  // 페이지네이션 없음 또는 CSV
  if (paginationType === 'none' || src.resp_format === 'csv') {
    const res = await fetchWithRetry(src.url, src)
    const rows = await parseResponse(res, src)
    const rawCount = rows.length
    onPageProgress?.(rawCount, rawCount, 1)
    return { rows: rows.slice(0, MAX_ROWS), rawCount }
  }

  // page 방식 (공공데이터포털 기본: pageNo + numOfRows + totalCount)
  if (paginationType === 'page') {
    const pageParam  = src.pagination_page_param  ?? 'pageNo'
    const sizeParam  = src.pagination_size_param  ?? 'numOfRows'
    const pageSize   = src.pagination_size        ?? 1000
    const totalPath  = src.pagination_total_path  ?? '$.totalCount'

    let allRows: Record<string, unknown>[] = []
    let pageNo    = 1
    let totalCount: number | null = null
    let pagesFetched = 0

    while (true) {
      const extraParams: Record<string, string> = {
        [pageParam]: String(pageNo),
        [sizeParam]: String(pageSize),
      }
      const res     = await fetchWithRetry(src.url, src, extraParams)
      const text    = await res.text()
      const payload = parsePayload(text, src)

      // totalCount 최초 1회 추출
      if (totalCount === null) {
        const totalParts = totalPath.replace(/^\$\.?/, '').split('.')
        let cur: unknown = payload
        for (const p of totalParts) {
          cur = (cur as Record<string, unknown>)?.[p]
        }
        totalCount = typeof cur === 'number' ? cur : parseInt(String(cur), 10)
        if (isNaN(totalCount)) totalCount = null
      }

      const pageRows = extractRows(payload, src)

      allRows.push(...pageRows)
      pagesFetched++
      onPageProgress?.(allRows.length, totalCount, pagesFetched)

      // 종료 조건
      const done =
        pageRows.length === 0 ||
        allRows.length >= MAX_ROWS ||
        (totalCount !== null && allRows.length >= totalCount) ||
        pageRows.length < pageSize

      if (done) break
      pageNo++
    }

    const rawCount = totalCount ?? allRows.length
    return { rows: allRows.slice(0, MAX_ROWS), rawCount, pagesFetched }
  }

  // offset 방식
  if (paginationType === 'offset') {
    const offsetParam = src.pagination_page_param ?? 'offset'
    const limitParam  = src.pagination_size_param ?? 'limit'
    const pageSize    = src.pagination_size       ?? 1000

    let allRows: Record<string, unknown>[] = []
    let offset = 0
    let pagesFetched = 0

    while (allRows.length < MAX_ROWS) {
      const extraParams: Record<string, string> = {
        [offsetParam]: String(offset),
        [limitParam]:  String(pageSize),
      }
      const res      = await fetchWithRetry(src.url, src, extraParams)
      const pageRows = await parseResponse(res, src)
      allRows.push(...pageRows)
      pagesFetched++
      onPageProgress?.(allRows.length, null, pagesFetched)
      if (pageRows.length < pageSize) break
      offset += pageSize
    }
    return { rows: allRows.slice(0, MAX_ROWS), rawCount: allRows.length, pagesFetched }
  }

  // cursor 방식
  if (paginationType === 'cursor') {
    const cursorParam    = src.pagination_page_param ?? 'cursor'
    const limitParam     = src.pagination_size_param ?? 'limit'
    const pageSize       = src.pagination_size       ?? 1000
    const nextCursorPath = src.pagination_total_path ?? null

    let allRows: Record<string, unknown>[] = []
    let cursor: string | null = ''
    let pagesFetched = 0

    while (allRows.length < MAX_ROWS) {
      const extraParams: Record<string, string> = { [limitParam]: String(pageSize) }
      if (cursor) extraParams[cursorParam] = cursor

      const res     = await fetchWithRetry(src.url, src, extraParams)
      const text    = await res.text()
      const payload = parsePayload(text, src)
      const pageRows = extractRows(payload, src)

      allRows.push(...pageRows)
      pagesFetched++
      onPageProgress?.(allRows.length, null, pagesFetched)

      if (pageRows.length < pageSize) break

      if (nextCursorPath) {
        const parts = nextCursorPath.replace(/^\$\.?/, '').split('.')
        let cur: unknown = payload
        for (const p of parts) {
          cur = (cur as Record<string, unknown>)?.[p]
        }
        cursor = cur ? String(cur) : null
        if (!cursor) break
      } else {
        break
      }
    }

    return { rows: allRows.slice(0, MAX_ROWS), rawCount: allRows.length, pagesFetched }
  }

  // 기타: 단순 fetch
  const res = await fetchWithRetry(src.url, src)
  const rows = await parseResponse(res, src)
  onPageProgress?.(rows.length, rows.length, 1)
  return { rows: rows.slice(0, MAX_ROWS), rawCount: rows.length }
}

interface DiffResult {
  rows_new:     number
  rows_changed: number
  rows_deleted: number
}

/** JSON.stringify 해시 기반 행 집합 비교 */
export function diffRows(
  prev: Record<string, unknown>[],
  next: Record<string, unknown>[],
): DiffResult {
  const prevSet = new Set(prev.map(r => JSON.stringify(r)))
  const nextSet = new Set(next.map(r => JSON.stringify(r)))

  let rows_new = 0
  let rows_deleted = 0

  Array.from(nextSet).forEach(s => { if (!prevSet.has(s)) rows_new++ })
  Array.from(prevSet).forEach(s => { if (!nextSet.has(s)) rows_deleted++ })

  // 키 컬럼 식별 불가이므로 changed는 0 (추가/삭제로만 판별)
  return { rows_new, rows_changed: 0, rows_deleted }
}

export type ProgressEvent =
  | { type: 'start' }
  | { type: 'progress'; fetched: number; total: number | null; page: number }
  | { type: 'fetched'; rows: number; total: number }
  | { type: 'saved' }

/** 수집 실행: 로그 시작 → fetch → 저장 → diff → catalog upsert → 로그 종료 */
export async function runCollection(
  supabase: SupabaseClient,
  job: CollectionJob,
  onProgress?: (data: ProgressEvent) => void,
): Promise<string> {
  const logId    = newLogId()
  const srcId    = job.source_id
  const tenantId = job.tenant_id
  const tableName = newCollectTableName(tenantId)
  const startedAt = new Date().toISOString()

  // 로그 레코드 먼저 생성 (status=running)
  await supabase.from('collection_logs').insert({
    log_id:    logId,
    job_id:    job.job_id,
    source_id: srcId,
    tenant_id: tenantId,
    started_at: startedAt,
    status:    'running',
    table_name: tableName,
  })

  // job을 running 상태로 전환
  await supabase.from('collection_jobs').update({ status: 'running' }).eq('job_id', job.job_id)

  try {
    // 소스 메타데이터 조회
    const { data: srcData, error: srcErr } = await supabase
      .from('collection_sources')
      .select('*')
      .eq('source_id', srcId)
      .maybeSingle()
    if (srcErr || !srcData) throw new Error(srcErr?.message ?? '소스를 찾을 수 없습니다')

    const src = srcData as CollectionSource

    // 외부 API 호출
    onProgress?.({ type: 'start' })
    const { rows, rawCount } = await fetchSource(src, (fetched, total, page) => {
      onProgress?.({ type: 'progress', fetched, total, page })
    })
    onProgress?.({ type: 'fetched', rows: rawCount, total: rawCount })

    // 이전 수집 행 조회 (diff용) — 마지막 성공 로그의 테이블명 기반
    let prevRows: Record<string, unknown>[] = []
    const { data: prevLog } = await supabase
      .from('collection_logs')
      .select('table_name')
      .eq('source_id', srcId)
      .eq('status', 'success')
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (prevLog?.table_name) {
      const { data: prevUpload } = await supabase
        .from('submission_uploads')
        .select('preview')
        .eq('table_name', prevLog.table_name)
        .maybeSingle()
      if (prevUpload?.preview) prevRows = prevUpload.preview as Record<string, unknown>[]
    }

    const diff = diffRows(prevRows, rows)
    const schema = inferSchema(rows)

    // submission_uploads에 수집 결과 저장 (재사용 가능한 저장소)
    const uploadId = randomHex(8)

    await supabase.from('submission_uploads').insert({
      upload_id:   uploadId,
      table_name:  tableName,
      schema_info: schema,
      preview:     rows.slice(0, 100),
      row_count:   rows.length,
      created_at:  new Date().toISOString(),
    })
    onProgress?.({ type: 'saved' })

    // catalog upsert — 수집 데이터셋을 개방 목록에 노출
    await supabase.from('catalog').upsert({
      dataset_id:  srcId,
      tenant_id:   tenantId,
      title:       src.title,
      description: src.description ?? '',
      theme:       src.theme ?? '',
      keywords:    src.keywords ?? '',
      license:     src.license ?? '공공누리 1유형',
      format:      src.resp_format.toUpperCase(),
      table_name:  tableName,
      rows:        rows.length,
      updated_at:  new Date().toISOString(),
    }, { onConflict: 'dataset_id' })

    const finishedAt  = new Date().toISOString()
    const durationMs  = Date.now() - new Date(startedAt).getTime()

    // 로그 성공 처리
    await supabase.from('collection_logs').update({
      finished_at:  finishedAt,
      duration_ms:  durationMs,
      status:       'success',
      rows_fetched: rawCount,
      rows_new:     diff.rows_new,
      rows_changed: diff.rows_changed,
      rows_deleted: diff.rows_deleted,
    }).eq('log_id', logId)

    // job 상태 갱신
    await supabase.from('collection_jobs').update({
      status:      'success',
      last_run_at: finishedAt,
      last_log_id: logId,
      next_run_at: calcNextRunAt(job.schedule_type),
    }).eq('job_id', job.job_id)

    // 품질 진단 자동 연계 (직접 호출 — self-fetch 제거)
    try {
      await runAll(supabase)
    } catch {
      // 품질 진단 실패는 수집 성공 결과에 영향을 주지 않음
    }

    return logId
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)

    await supabase.from('collection_logs').update({
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - new Date(startedAt).getTime(),
      status:      'failed',
      error_msg:   msg,
    }).eq('log_id', logId)

    await supabase.from('collection_jobs').update({
      status:      'failed',
      last_run_at: new Date().toISOString(),
      last_log_id: logId,
    }).eq('job_id', job.job_id)

    throw err
  }
}
