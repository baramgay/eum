# EUM 플랫폼 배포 가이드

## 개요

- **프론트엔드**: Vercel (`next build` → `next start`)
- **백엔드/데이터**: Supabase (Postgres + Auth)
- **CI**: GitHub Actions (`.github/workflows/ci.yml`)
- **배포**: Vercel Git 연동 — `master` 반영 시 운영, PR마다 미리보기
- **컨테이너**: Docker + docker-compose (로컬/온프레미스용)

## GitHub Actions Secrets

아래 Secret을 리포지토리에 등록해야 합니다.

| Secret | 설명 |
|--------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (서버/시드 전용) |
| `SUPABASE_PROJECT_ID` | Supabase project ref (선택: CI 마이그레이션 목록 확인) |
| `SUPABASE_ACCESS_TOKEN` | Supabase CLI access token (선택: 위와 같음) |
| `TEST_CENTER_EMAIL` | E2E 센터 테스트 계정 이메일 |
| `TEST_CENTER_PASSWORD` | E2E 센터 테스트 계정 비밀번호 |
| `TEST_AGENCY_EMAIL` | E2E 기관 테스트 계정 이메일 |
| `TEST_AGENCY_PASSWORD` | E2E 기관 테스트 계정 비밀번호 |

## Vercel 환경 변수

Vercel 프로젝트 설정에서도 다음 환경 변수를 등록합니다.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_URL` (예: `https://eum.example.com`)
- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `COLLECTION_SECRET`
- `DEEPSEEK_API_KEY` (AI 기능, 기본 모델 `deepseek-flash` — `DEEPSEEK_MODEL`로 변경)
- `QWEN_API_KEY` / `QWEN_BASE_URL` / `QWEN_MODEL` (선택, 예비 LLM)
- `RESEND_API_KEY` / `RESEND_FROM_EMAIL` / `CENTER_NOTIFICATION_EMAIL` (선택)

## Supabase 마이그레이션

로컬 개발 및 CI/CD는 Supabase CLI를 사용합니다.

```bash
# 프로젝트 연동
npx supabase link --project-ref <project-ref>

# 마이그레이션 상태 확인
npx supabase db push --include-all --dry-run

# 실제 적용 (운영 배포 전 반드시 dry-run 확인)
npx supabase db push
```

마이그레이션 파일은 `supabase/migrations/`에 저장되어 있으며, `supabase/config.toml`의 `project_id`를 실제 프로젝트 ref로 맞추세요.

## Docker 사용

### 이미지 빌드 및 실행

```bash
# 단일 컨테이너
docker build -t eum-platform .
docker run -p 3000:3000 --env-file .env.local eum-platform
```

### docker-compose

```bash
# 앱 + Python analyzer 함께 실행
docker-compose up --build
```

- `app`: Next.js 서비스 (`http://localhost:3000`)
- `analyzer`: `scripts/analyze.py`를 실행하는 Python 3.11 컨테이너

## 배포 워크플로우

배포 경로는 **Vercel Git 연동 하나**다. (GitHub Actions에서 `vercel --prod`를 다시 부르던 `deploy.yml`은 2026-11 중복 경로로 삭제)

1. PR을 열면 CI(린트·타입·단위 테스트·빌드·E2E)와 Vercel 미리보기 배포가 돈다.
2. `master`에 머지되는 순간 Vercel이 운영에 자동 배포한다.
3. **스키마 변경이 있는 PR은 머지 전에** 마이그레이션을 운영 DB에 먼저 적용한다(`npx supabase db push` 또는 Supabase MCP). 코드가 새 스키마를 기대하므로 순서가 바뀌면 배포 직후 오류가 난다.
4. 배포 후에는 운영 주소에서 브라우저로 확인한다.
