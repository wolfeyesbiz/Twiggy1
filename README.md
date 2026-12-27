# Twiggy + Genie — AI-Powered Food Commerce Platform

Twiggy is a full-stack food delivery platform featuring **Genie**, a conversational AI ordering assistant, and an authenticated remote **Model Context Protocol (MCP)** server. Its visual system, typography (`DD Norms` / `DD-TTNorms`), and Prism color tokens (`#EB1700` brand red, `#FFFFFF` canvas, `#F7F7F7` subdued surfaces) are styled directly from the `wolfeyesbiz/Twiggy` repository.

## Features

- **Real Dataset**: Seeds all **120 restaurants** (`R001`–`R120`) across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) and **3,000 dishes** (`D0001`–`D3000`) verbatim into SQLite (`data/twiggy.db`). Includes a matching Supabase PostgreSQL + `pgvector` + RLS schema (`supabase/migrations/001_init.sql`).
- **Deterministic Commerce Core**: Hard backend enforcement of diet (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen exclusion, closed restaurant blocking, single-restaurant cart consistency, integer paise pricing, and Haversine ETA calculations.
- **Two-Phase Order Confirmation**: Single-use, expiring, SHA-256-hashed `confirmation_id` bound to user ownership and cart version, plus an explicit secondary confirmation gate above **₹2,000**.
- **Authenticated MCP Server (`/mcp`)**: Streamable HTTP endpoint powered by `@modelcontextprotocol/sdk` with Bearer authentication and all 8 exact tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.
- **Genie Conversational Assistant**: Server-side `@google/genai` Interactions API agent (`gemini-helium`) with SSE streaming, live tool execution traces, hybrid RAG discovery (`BM25` + optional `gemini-embedding-2` re-ranking), prompt-injection sanitization, and AES-256-GCM encrypted message history.
- **Live Order Lifecycle Simulator**: Automatic progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) streamed over SSE (`/api/orders/:id/stream`) with safe cancellation rules.

## Commands

```bash
npm run dev      # Start Express + Vite full-stack server on port 3000
npm test         # Run unit & security test suite
npm run eval     # Execute all 40 dataset intents and write docs/eval-report.json
npm run lint     # TypeScript typecheck
npm run build    # Production Vite build
```

## Evaluation Token Endpoint

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Returns `{ "token": "twg_..." }`. Pass `Authorization: Bearer <TOKEN>` to REST API endpoints and the `/mcp` Streamable HTTP endpoint.

## Actual Evaluation Results (`npm run eval`)

| Metric | Result |
| --- | --- |
| Intents evaluated | 40 / 40 |
| Task success rate | 100.0% (40 passed, 0 failed) |
| Constraint violations | 0 |
| Average tool calls per intent | 1.4 |
| Average latency | 73.35 ms |

Full structured report: [`docs/eval-report.json`](docs/eval-report.json).

## Documentation

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full architecture, confirmation security model, prompt-injection defense, and encryption design.
