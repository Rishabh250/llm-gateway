# llm-gateway

OpenAI-compatible HTTP gateway (NestJS) in front of Ollama. Clients call `/v1/*` with a gateway-issued API key; the gateway routes each request to a local Ollama or to Ollama Cloud based on a model-name prefix, enforces per-key rate limits and model allow-lists, and logs usage to PostgreSQL. A small admin API manages keys and reports usage.

## System architecture

Diagram: [docs/architecture.html](docs/architecture.html)

![Architecture](docs/img/architecture.png)

```
client --Bearer gw_key--> ApiKeyGuard (sha256 lookup, in-memory rate limit)
  --> GatewayController --> GatewayService
        --> ProviderRegistry (local/ | cloud/ prefix, allowed_models check)
        --> OllamaProvider --> Ollama local (:11434) | Ollama Cloud
        --> request_log insert (async, never fails the request) --> PostgreSQL
admin UI --Bearer ADMIN_TOKEN--> AdminGuard --> api-keys / usage / providers
```

- Model `cloud/gpt-oss:120b` goes to the `cloud` provider, `local/x` or an unprefixed name goes to `DEFAULT_PROVIDER`. `cloud` is only registered when `OLLAMA_CLOUD_API_KEY` is set.
- Streaming chat: the first upstream chunk is read before response headers are sent (so errors get a real HTTP status), Ollama NDJSON is converted to SSE `chat.completion.chunk` events ending in `data: [DONE]`; client disconnect aborts the upstream call.
- Rate limiting is an in-memory sliding window per instance (not shared across replicas).

## Tech stack

NestJS 12 (Express), TypeScript, Prisma 6 + PostgreSQL, class-validator / class-transformer, @nestjs/config, Vitest, oxlint, Prettier. ESM (`"type": "module"`).

## Folder structure

```
src/
  main.ts                    bootstrap (CORS, ValidationPipe, 20mb JSON body)
  app.module.ts              ConfigModule (env/<APP_ENV>/app.env) + modules
  common/all-exceptions.filter.ts
  prisma/                    PrismaService / PrismaModule
  modules/
    auth/                    ApiKeyGuard, AdminGuard, bearer parser
    gateway/                 controller, service, DTOs (/v1/*, /health, /admin/providers)
    providers/               ProviderRegistry, OllamaProvider, mapper, model-route
    api-keys/                admin key CRUD
    usage/                   admin usage summary
prisma/schema/               schema.prisma + migrations
test/routing.spec.ts         unit tests (routing, allow-list, Ollama mapping)
env/example.env              env var template
docs/architecture.html       architecture diagram
```

## Data model

Source: `prisma/schema/schema.prisma` (PostgreSQL; ids default to `uuidv7()` for `public_id`).

**api_key**
| column | type | notes |
|---|---|---|
| id | bigint PK | autoincrement, internal |
| public_id | uuid, unique | exposed as key `id` |
| name | text | |
| key_hash | text, unique | sha256 of plaintext key |
| prefix | text | first 8 chars of the key |
| is_active | boolean | default true |
| rate_limit_per_min | int | default 60 |
| allowed_models | text[] | empty = all; `provider/model` or `provider/*` |
| last_used_at | timestamptz? | |
| created_at, updated_at | timestamptz | |

**request_log**
| column | type | notes |
|---|---|---|
| id | bigint PK | |
| public_id | uuid, unique | |
| api_key_id | bigint? FK -> api_key.id | ON DELETE SET NULL |
| endpoint | text | `chat` or `embeddings` |
| provider, model | text | |
| stream | boolean | default false |
| status | text | `ok` / `error` |
| error | text? | truncated to 500 chars |
| prompt_tokens, completion_tokens | int | default 0 |
| latency_ms | int | |
| created_at, updated_at | timestamptz | |

Indexes: `(api_key_id, created_at)`, `(created_at)`.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | /health | none | liveness |
| POST | /v1/chat/completions | API key | chat, `stream: true` gives SSE |
| POST | /v1/embeddings | API key | embeddings |
| GET | /v1/models | API key | models as `provider/model` from all providers |
| GET | /admin/providers | admin token | provider reachability, latency, model count |
| POST | /admin/keys | admin token | create key (plaintext returned once) |
| GET | /admin/keys | admin token | list keys |
| DELETE | /admin/keys/:id | admin token | revoke (sets `is_active=false`), 204 |
| GET | /admin/usage?days=N | admin token | usage summary, N clamped 1..90 (default 7) |

Both auth types are `Authorization: Bearer <token>`. API keys look like `gw_...`.

## Environment variables

From `env/example.env` and code (names only). Loaded from `env/<APP_ENV>/app.env`; `APP_ENV` defaults to `local`.

`PORT`, `DATABASE_URL` (required), `ADMIN_TOKEN` (required), `FRONTEND_ORIGIN` (comma-separated CORS origins), `DEFAULT_PROVIDER`, `OLLAMA_LOCAL_URL`, `OLLAMA_CLOUD_URL`, `OLLAMA_CLOUD_API_KEY`, `REQUEST_TIMEOUT_MS`, `APP_ENV`.

## Run, test, build

```bash
npm install
cp env/example.env env/local/app.env   # then fill in values
npm run prisma:generate
npm run prisma:migrate                 # dev migrate using env/local/app.env
npm run start:dev                      # watch mode
npm run build && npm run start:prod
npm test                               # vitest unit tests
npm run test:e2e                       # uses vitest.config.e2e.ts
npm run lint
```

## Ports

- Gateway: 3100 (`PORT`)
- Ollama local default: 11434
- PostgreSQL default in the example URL: 5432
- Expected frontend origin: 5173
