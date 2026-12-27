# Twiggy + Genie — AI-Powered Food Commerce Platform

Twiggy is a full-stack food-commerce demo with a conversational ordering assistant (Genie), a deterministic commerce backend, and an authenticated Model Context Protocol (MCP) server.

> **Configured live demo URL:** [https://twiggy.ai.studio](https://twiggy.ai.studio). This URL is taken from the uploaded final project's environment example. The incognito/browser availability check is still pending; verify it manually before submission.

## Quick start

### Requirements

- Node.js **22.13.0 or newer** (CI is pinned to Node 22.24.0) (the server uses `node:sqlite`; Vite 8 also requires a recent Node release).
- npm.
- A Groq API key to enable Genie. The catalog, REST API, and deterministic commerce tests can run without a Groq key.

### Install and run

```bash
npm install --legacy-peer-deps
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

Set at least `GROQ_API_KEY` in `.env` to enable Genie. In production, set `NODE_ENV=production` and provide a private `ENCRYPTION_KEY` (32-byte hex recommended). Never commit `.env` or real credentials.

```bash
npm run dev
```

The Express + Vite app listens on `http://localhost:3000` by default.

### Environment variables

See [`.env.example`](.env.example) for every supported variable.

| Variable | Required | Purpose |
|---|---|---|
| `GROQ_API_KEY` | Genie only | Server-side key for the Groq chat-completions API. |
| `GROQ_MODEL` | No | Preferred model; defaults to `openai/gpt-oss-120b`. |
| `ENCRYPTION_KEY` | Production | AES-256-GCM key for encrypted messages and personal data. |
| `ENCRYPTION_KEY_VERSION` | No | Version label stored with encrypted values. |
| `APP_URL` | Deployment-dependent | Public application origin used for auth redirects. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Optional | Supabase Auth; local SQLite/scrypt auth is used when unavailable. |
| `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` | No | Reserved for an optional future PostgreSQL migration; unused by the active SQLite runtime. |
| `MCP_SERVER_URL`, `API_BASE_URL` | No | Optional external URLs for MCP/client configuration. |
| `DELIVERY_SPEED_KMPH`, `ORDER_SIM_INTERVAL_MS`, `ENFORCE_OPENING_HOURS` | No | Delivery simulation and restaurant-hours configuration. |

Development generates and persists a local encryption key at `data/.encryption-key` when none is set. That file and the SQLite database are gitignored. Production fails fast if `ENCRYPTION_KEY` is missing.

## Test login and evaluator access

There is **no shared seeded demo email/password** in the repository. For a UI login, open the app, choose **Sign up**, and create an account with an email and password you control. Then use those same credentials through **Log in**.

For API/MCP evaluation, the app provides `POST /api/eval/token`. It creates an isolated synthetic evaluation profile and returns a bearer token; the token expires after seven days. Example:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Use the returned token as `Authorization: Bearer <TOKEN>` for protected REST routes or the `/mcp` endpoint. Treat the returned token as a credential; do not publish it in screenshots, logs, or commits.

## Feature status

| Feature | Status | Notes |
|---|---|---|
| Registration and login | Implemented | Local SQLite users with scrypt password hashes; optional Supabase Auth integration. |
| Restaurant and dish catalog | Implemented | Seeds 120 restaurants and 3,000 dishes from `data/twiggy_genie_v1/`. |
| Search and menu | Implemented | City, cuisine, price, rating, ETA, dietary and allergen filters. |
| Cart and checkout | Implemented | One-restaurant cart, deterministic totals, preview/confirmation/place flow. |
| Dietary and allergen guardrails | Implemented | Enforced by server-side commerce functions, not delegated to the LLM. |
| Genie assistant | Configuration required | Requires a valid server-side `GROQ_API_KEY`; model selection and fallback are in `server/agent.ts`. |
| MCP server | Implemented | Authenticated Streamable HTTP endpoint at `/mcp`; exact tool names are listed below. |
| Order tracking | Demo simulator | Server simulates order lifecycle transitions and streams events; it is not connected to a real delivery fleet. |
| Per-record menu images | Assets committed | 3,000 dish SVGs and 120 restaurant SVGs plus an ID manifest. Dish cards fall back to their local SVG if the primary image fails. These are illustrated thumbnails, not food photographs. |
| Public deployment | Configured; incognito check pending | Configured URL: [https://twiggy.ai.studio](https://twiggy.ai.studio). Confirm that it loads without authentication in a private/incognito window before submission. |

## REST API routes

The following route paths and methods are registered in `server.ts`. Keep these paths stable for the frontend and evaluator integrations.

| Method | Route |
|---|---|
| GET | `/api/health` |
| GET | `/api/meta` |
| POST | `/api/eval/token` |
| POST | `/api/auth/register` |
| POST | `/api/auth/supabase-confirm` |
| POST | `/api/auth/login` |
| POST | `/api/auth/logout` |
| GET | `/api/auth/me` |
| PATCH | `/api/profile` |
| GET | `/api/preferences` |
| GET | `/api/restaurants` |
| GET | `/api/restaurants/:id` |
| GET | `/api/restaurants/:id/menu` |
| GET | `/api/cart` |
| POST | `/api/cart/items` |
| PATCH | `/api/cart/items/:id` |
| DELETE | `/api/cart/items/:id` |
| DELETE | `/api/cart` |
| POST | `/api/orders/preview` |
| POST | `/api/orders` |
| GET | `/api/orders` |
| GET | `/api/orders/:id` |
| GET | `/api/orders/:id/events` |
| GET | `/api/orders/:id/stream` |
| POST | `/api/orders/:id/cancel` |
| GET | `/api/conversations` |
| POST | `/api/conversations` |
| GET | `/api/conversations/:id/messages` |
| DELETE | `/api/conversations/:id` |
| POST | `/api/chat` |
| ALL (MCP transport) | `/mcp` |

## MCP tools — exact public names

The authenticated Streamable HTTP endpoint is `/mcp`. It exposes these **eight exact tool names**:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

Do not rename these MCP tools. `tests/mcp-integration.test.ts` asserts the exact tool-name set returned by `tools/list`, checks the initialization handshake, and exercises authentication and guardrails. Genie also has internal orchestration helpers in `server/agent.ts`; those are distinct from the eight externally exposed MCP tools.

## Commands and test log

```bash
npm test               # Unit, security, commerce and MCP integration tests
npm run lint           # TypeScript typecheck
npm run build          # Production Vite build
npm run eval:commerce  # Deterministic commerce/guardrail evaluation
npm run eval           # Live Genie evaluation; requires GROQ_API_KEY
npm run mcp:setup      # Generate local MCP client configuration
```

Recorded deterministic evaluation: **40/40 scenarios passed (100.0%)**, zero constraint violations. See [`docs/eval-report.json`](docs/eval-report.json). This report is the deterministic commerce evaluation and does not call the live Groq agent. The separate live agent evaluation is produced by `npm run eval` and requires a valid Groq key.

GitHub Actions runs `npm test`, `npm run lint`, and `npm run build` on pushes and pull requests; see the **Actions** tab for the current run results. The exact latest test outcome must be checked there rather than inferred from the deterministic evaluation report.

## AI usage disclosure

Genie uses a hosted Groq model for natural-language understanding and tool selection. AI does not decide whether a transaction is allowed: authentication, dietary restrictions, allergen checks, availability, pricing, budget enforcement, confirmation expiry, and order placement are validated by deterministic server code. The complete runtime/development disclosure is in [`docs/AI_USAGE_LOG.md`](docs/AI_USAGE_LOG.md).

## Architecture

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for a system diagram, SQLite data model, request flows, security boundaries, and design trade-offs.
