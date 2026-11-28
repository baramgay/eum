import type { Client as PgClient } from 'pg'
import type { ConnectorResult } from './types'
import { assertPublicHost } from '../net-guard'

export interface PostgresCheckConfig {
  host: string
  port: number
  database: string
  username: string
  password: string
  ssl?: boolean
  /** 조회 대상 스키마 (미지정 시 public) */
  schemaName?: string
  tableName?: string
}

export interface PostgresSampleResult extends ConnectorResult {
  rows?: unknown[]
  columns?: string[]
}

export interface PostgresSchemaListResult extends ConnectorResult {
  schemas?: string[]
}

export interface PostgresTableInfo {
  schema: string
  name: string
}

export interface PostgresTableListResult extends ConnectorResult {
  tables?: PostgresTableInfo[]
}

const CONNECT_TIMEOUT_MS = 5000
const STATEMENT_TIMEOUT_MS = 10000
const MAX_SAMPLE_ROWS = 100

/** 식별자 화이트리스트 — 영문·숫자·언더스코어만 허용 */
const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/

/** 시스템 스키마 — 목록 조회에서 제외 */
const SYSTEM_SCHEMAS = ['pg_catalog', 'information_schema', 'pg_toast']

/**
 * 정규식 검증을 통과한 식별자만 쌍따옴표로 인용한다.
 * 통과하지 못하면 null을 반환하며, 호출부는 즉시 오류를 반환해야 한다.
 */
function quoteIdentifier(name: string): string | null {
  if (!IDENTIFIER_RE.test(name)) return null
  return `"${name}"`
}

/** 서버리스(Vercel) 환경 고려 — 요청당 Client 생성, finally에서 종료 */
async function createPgClient(config: PostgresCheckConfig): Promise<PgClient> {
  const { Client } = await import('pg')
  return new Client({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.username,
    password: config.password,
    ssl: config.ssl === true ? true : undefined,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: STATEMENT_TIMEOUT_MS,
  })
}

/** pg 오류 코드를 사용자 친화적 메시지로 변환 */
function normalizePgError(e: unknown, fallback: string): string {
  if (!(e instanceof Error)) return fallback
  const code = (e as { code?: string }).code
  switch (code) {
    case 'MODULE_NOT_FOUND':
    case 'ERR_MODULE_NOT_FOUND':
      return 'pg 패키지가 설치되지 않았습니다 (npm install pg)'
    case 'ECONNREFUSED':
      return '연결이 거부되었습니다 — 호스트·포트를 확인하세요'
    case 'ENOTFOUND':
      return '호스트를 찾을 수 없습니다 — 주소를 확인하세요'
    case 'ETIMEDOUT':
      return '연결 시간이 초과되었습니다 — 네트워크·방화벽을 확인하세요'
    case '28P01':
    case '28000':
      return '인증에 실패했습니다 — 사용자명·비밀번호를 확인하세요'
    case '3D000':
      return '데이터베이스가 존재하지 않습니다'
    case '42P01':
      return '테이블이 존재하지 않습니다'
    case '42501':
      return '권한이 없습니다 — 계정의 조회 권한을 확인하세요'
    case '57014':
      return `쿼리 시간이 초과되었습니다 (${STATEMENT_TIMEOUT_MS / 1000}초)`
  }
  if (e.message.includes('timeout')) {
    return `연결 시간이 초과되었습니다 (${CONNECT_TIMEOUT_MS / 1000}초)`
  }
  return e.message || fallback
}

/**
 * 커넥션을 열고 작업을 수행한 뒤 반드시 닫는다.
 * 서버리스 환경에서 커넥션 누수를 방지하기 위해 finally에서 end() 보장.
 */
async function withPgClient<T>(
  config: PostgresCheckConfig,
  fn: (client: PgClient) => Promise<T>,
): Promise<T> {
  await assertPublicHost(config.host)
  const client = await createPgClient(config)
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end().catch(() => undefined)
  }
}

/** 연결 테스트 — 접속 후 서버 버전 확인 */
export async function checkPostgres(config: PostgresCheckConfig): Promise<ConnectorResult> {
  try {
    const version = await withPgClient(config, async (client) => {
      const res = await client.query<{ server_version: string }>(
        "SELECT current_setting('server_version') AS server_version",
      )
      return res.rows[0]?.server_version ?? ''
    })
    return {
      ok: true,
      message: version ? `PostgreSQL 연결 성공 (server ${version})` : 'PostgreSQL 연결 성공',
    }
  } catch (e) {
    return { ok: false, message: normalizePgError(e, 'PostgreSQL 연결 실패') }
  }
}

/** 스키마 목록 조회 — 시스템 스키마 제외 */
export async function listPostgresSchemas(
  config: PostgresCheckConfig,
): Promise<PostgresSchemaListResult> {
  try {
    const schemas = await withPgClient(config, async (client) => {
      const res = await client.query<{ schema_name: string }>(
        `SELECT schema_name
           FROM information_schema.schemata
          WHERE schema_name <> ALL($1::text[])
            AND schema_name NOT LIKE 'pg\\_temp\\_%'
            AND schema_name NOT LIKE 'pg\\_toast\\_temp\\_%'
          ORDER BY schema_name`,
        [SYSTEM_SCHEMAS],
      )
      return res.rows.map((r) => r.schema_name)
    })
    return {
      ok: true,
      message: `스키마 ${schemas.length}개 조회 성공`,
      schemas,
    }
  } catch (e) {
    return { ok: false, message: normalizePgError(e, 'PostgreSQL 스키마 조회 실패') }
  }
}

/** 테이블 목록 조회 — schemaName 지정 시 해당 스키마만, 미지정 시 시스템 스키마 제외 전체 */
export async function listPostgresTables(
  config: PostgresCheckConfig,
): Promise<PostgresTableListResult> {
  if (config.schemaName && !IDENTIFIER_RE.test(config.schemaName)) {
    return { ok: false, message: '유효하지 않은 스키마 이름입니다' }
  }
  try {
    const tables = await withPgClient(config, async (client) => {
      const res = config.schemaName
        ? await client.query<{ table_schema: string; table_name: string }>(
            `SELECT table_schema, table_name
               FROM information_schema.tables
              WHERE table_type = 'BASE TABLE'
                AND table_schema = $1
              ORDER BY table_schema, table_name`,
            [config.schemaName],
          )
        : await client.query<{ table_schema: string; table_name: string }>(
            `SELECT table_schema, table_name
               FROM information_schema.tables
              WHERE table_type = 'BASE TABLE'
                AND table_schema <> ALL($1::text[])
                AND table_schema NOT LIKE 'pg\\_temp\\_%'
              ORDER BY table_schema, table_name`,
            [SYSTEM_SCHEMAS],
          )
      return res.rows.map((r) => ({ schema: r.table_schema, name: r.table_name }))
    })
    return {
      ok: true,
      message: `테이블 ${tables.length}개 조회 성공`,
      tables,
    }
  } catch (e) {
    return { ok: false, message: normalizePgError(e, 'PostgreSQL 테이블 조회 실패') }
  }
}

/**
 * Postgres 커넥터로부터 샘플 행을 조회한다.
 *
 * - config.tableName이 있으면 해당 테이블에서 LIMIT 조회 (schemaName 미지정 시 public)
 * - 없으면 연결 테스트만 수행
 * - 식별자는 정규식 화이트리스트 검증 후 쌍따옴표 인용, 값은 파라미터($1) 바인딩
 */
export async function fetchPostgresSamples(
  config: PostgresCheckConfig,
  limit = 5,
): Promise<PostgresSampleResult> {
  if (!config.tableName) {
    return checkPostgres(config)
  }

  const quotedTable = quoteIdentifier(config.tableName)
  if (!quotedTable) {
    return { ok: false, message: '유효하지 않은 테이블 이름입니다' }
  }
  const schemaName = config.schemaName ?? 'public'
  const quotedSchema = quoteIdentifier(schemaName)
  if (!quotedSchema) {
    return { ok: false, message: '유효하지 않은 스키마 이름입니다' }
  }

  const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 1), MAX_SAMPLE_ROWS)

  try {
    return await withPgClient(config, async (client) => {
      const res = await client.query(
        `SELECT * FROM ${quotedSchema}.${quotedTable} LIMIT $1`,
        [safeLimit],
      )
      return {
        ok: true,
        message: `PostgreSQL 샘플 조회 성공 (${res.rows.length}행)`,
        rows: res.rows,
        columns: res.fields.map((f) => f.name),
      }
    })
  } catch (e) {
    return { ok: false, message: normalizePgError(e, 'PostgreSQL 샘플 조회 실패') }
  }
}
