# Twiggy + Genie — AI-Powered Food Commerce Platform

Twiggy is a full-stack food delivery platform featuring **Genie**, a conversational AI ordering assistant powered exclusively by **Groq**, and an authenticated remote **Model Context Protocol (MCP)** server. Its visual system, typography (`DD Norms` / `DD-TTNorms`), and Prism color tokens (`#EB1700` brand red, `#FFFFFF` canvas, `#F7F7F7` subdued surfaces) are styled directly from the `wolfeyesbiz/Twiggy` repository.

## Features

- **Active Database (SQLite)**: Seeds all **120 restaurants** (`R001`–`R120`) across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) and **3,000 dishes** (`D0001`–`D3000`) verbatim into local SQLite (`data/twiggy.db`, WAL mode, foreign keys). Optional Supabase Auth (`server/supabase.ts`) handles sign-in/sign-up only (falling back to local scrypt-hashed SQLite accounts if rate-limited). `supabase/migrations/001_init.sql` is provided only as an optional future PostgreSQL reference schema.
- **Deterministic Commerce Core**: Hard backend enforcement of diet (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen exclusion, user budget limits (`BUDGET_EXCEEDED` on `preview_order` / `place_order`), restaurant `is_open` flag **plus** real IST opening-hours window checking (`ENFORCE_OPENING_HOURS`, default `true`), single-restaurant cart consistency, integer paise pricing, and Haversine ETA calculations.
- **Two-Phase Order Confirmation**: Single-use, expiring, SHA-256-hashed `confirmation_id` bound to user ownership and cart version, plus an explicit secondary confirmation gate above **₹2,000**.
- **Authenticated MCP Server (`/mcp`)**: Streamable HTTP endpoint powered by `@modelcontextprotocol/sdk` with Bearer authentication and all 8 exact tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.
- **Genie Conversational Assistant (Groq-Only)**: Server-side tool-calling agent powered solely by `GROQ_API_KEY`, defaulting to **`openai/gpt-oss-120b`** (tuned with low reasoning effort for fast tool orchestration) with dynamic `/openai/v1/models` discovery and automatic failover to `llama-3.3-70b-versatile` and other active Groq chat models, SSE streaming, live tool execution traces, deterministic BM25 retrieval (`server/rag.ts`), prompt-injection sanitization, and AES-256-GCM encrypted message history.
- **Encryption at Rest**: AES-256-GCM encryption for stored addresses and chat messages. Production (`NODE_ENV=production`) requires `ENCRYPTION_KEY` at startup; development persists a generated key to `data/.encryption-key` (gitignored, mode `0600`) so data survives restarts.
- **Live Order Lifecycle Simulator**: Automatic progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) streamed over SSE (`/api/orders/:id/stream`) with safe cancellation rules.

## Commands

```bash
npm run dev            # Start Express + Vite full-stack server on port 3000
npm test               # Run unit, security, budget, encryption, hours & live MCP integration tests
npm run eval:commerce  # Deterministic commerce & guardrail checks -> docs/eval-report.json
npm run eval           # Live conversational Genie agent eval (requires GROQ_API_KEY) -> docs/eval-agent-report.json
npm run lint           # TypeScript typecheck
npm run build          # Production Vite build
```

## Evaluation Token Endpoint

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Returns `{ "token": "twg_..." }`. Pass `Authorization: Bearer <TOKEN>` to REST API endpoints and the `/mcp` Streamable HTTP endpoint.

## Evaluation Reports (Important Distinction)

- **`npm run eval:commerce` → `docs/eval-report.json`**: Runs deterministic commerce and guardrail checks across all 40 dataset scenarios (diet, allergen, closed restaurant, budget, high-value gate, prompt-injection stripping). It does **not** invoke the live Groq LLM.
- **`npm run eval` → `docs/eval-agent-report.json`**: Sends natural-language intents directly to Genie (requires `GROQ_API_KEY`) to evaluate live conversational tool calling and constraint adherence.

## Documentation

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full architecture, confirmation security model, prompt-injection defense, and encryption design.
