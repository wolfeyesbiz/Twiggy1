# Twiggy + Genie Architecture

## 1. System overview

Twiggy separates the user interface, conversational AI, protocol adapters, and deterministic commerce logic. REST, Genie, and MCP all reach the same commerce functions; no model is permitted to write directly to the database or bypass server-side validations.

```mermaid
flowchart LR
  U[Customer / Browser] --> UI[React UI]
  UI -->|REST JSON| API[Express API]
  UI <-->|SSE chat and order events| API
  MCPClient[External MCP Client] <-->|Streamable HTTP + Bearer token| MCP[/mcp adapter/]
  API --> AUTH[Authentication and session validation]
  MCP --> AUTH
  AUTH --> CORE[Deterministic commerce services]
  API --> GENIE[Genie agent]
  GENIE <-->|Tool-call request and response| GROQ[Groq API]
  GENIE --> CORE
  MCP --> CORE
  CORE --> DB[(SQLite database)]
  DATA[CSV / JSON catalog] -->|seed on first run| DB
  GENIE --> RAG[Deterministic BM25 retrieval]
  RAG --> DB
```

### Runtime layers

1. **React client** — Browsing, account, cart, order, chat, and MCP configuration views. REST calls are made through `src/lib/api.ts`; streaming responses use Server-Sent Events (SSE).
2. **Express API (`server.ts`)** — REST endpoints, authentication middleware, evaluation-token endpoint, order event stream, chat stream, and the `/mcp` transport entry point.
3. **Genie (`server/agent.ts`)** — Groq-backed tool-calling assistant. It chooses a suitable backend action and streams text/tool traces; actual action functions run on the server.
4. **MCP adapter (`server/mcp.ts`)** — Authenticated Streamable HTTP server using `@modelcontextprotocol/sdk`. A bearer token resolves one user, and that user's identity is bound to the MCP server instance handling the request.
5. **Commerce core (`server/commerce.ts`, `server/eta.ts`)** — Deterministic business rules for catalog search, diet/allergen validation, cart mutation, order confirmation, placement, tracking, and cancellation.
6. **SQLite (`server/db.ts`)** — Local active database in `data/twiggy.db`, seeded from the versioned CSV/JSON catalog in `data/twiggy_genie_v1/`.

## 2. Request flows

### Conversational ordering

1. The authenticated browser sends a user message to `POST /api/chat`.
2. Genie sends the conversation and tool definitions to Groq.
3. A selected tool is dispatched to deterministic TypeScript commerce functions.
4. Results are returned to Genie and streamed to the browser with trace events.
5. For checkout, `preview_order` creates a single-use confirmation ID. The UI asks the customer to approve; only then can `place_order` consume the confirmation.

### MCP ordering

1. An MCP client connects to `/mcp` using `Authorization: Bearer <token>`.
2. The server hashes/looks up the token and resolves the authenticated user.
3. The MCP server exposes the eight stable tool names below.
4. Each tool calls the same commerce core as the REST UI and records success/failure latency in `tool_audit_logs`.

### Exact MCP tool contract

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `preview_order`
- `place_order`
- `track_order`
- `cancel_order`

These exact names are tested in `tests/mcp-integration.test.ts`. Internal Genie-only orchestration tools (for example, cart edit helpers) are separate and do not alter the public MCP contract.

## 3. Data model

The active runtime schema is created in `server/db.ts`. The Supabase migration file is a reference for a possible future PostgreSQL move; it is not the active commerce database.

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : authenticates
  USERS ||--o| CARTS : owns
  USERS ||--o{ ORDERS : places
  USERS ||--o{ ORDER_CONFIRMATIONS : confirms
  USERS ||--o{ CONVERSATIONS : chats
  USERS ||--o{ USER_PREFERENCES : has
  USERS ||--o{ TOOL_AUDIT_LOGS : generates
  RESTAURANTS ||--o{ DISHES : offers
  RESTAURANTS ||--o{ CARTS : serves
  RESTAURANTS ||--o{ ORDERS : receives
  CARTS ||--o{ CART_ITEMS : contains
  DISHES ||--o{ CART_ITEMS : selected
  CARTS ||--o{ ORDER_CONFIRMATIONS : previewed
  ORDERS ||--o{ ORDER_ITEMS : snapshots
  ORDERS ||--o{ ORDER_EVENTS : progresses
  CONVERSATIONS ||--o{ MESSAGES : contains

  USERS {
    text id PK
    text email UK
    text password_hash
    text diet
    text allergens_json
    integer default_budget_paise
  }
  SESSIONS {
    text id PK
    text token_hash UK
    text user_id FK
    text expires_at
  }
  RESTAURANTS {
    text id PK
    text name
    text city
    text cuisine
    real lat
    real lng
    integer is_open
    text open_hours
  }
  DISHES {
    text id PK
    text restaurant_id FK
    text name
    integer price_paise
    text veg_type
    integer jain_friendly
    text allergens_json
    integer availability
  }
  CARTS {
    text id PK
    text user_id FK
    text restaurant_id FK
    integer version
    integer total_paise
  }
  CART_ITEMS {
    text id PK
    text cart_id FK
    text dish_id FK
    integer quantity
    integer unit_price_paise
  }
  ORDER_CONFIRMATIONS {
    text id PK
    text user_id FK
    text cart_id FK
    text confirmation_hash UK
    integer cart_version
    integer total_paise
    text expires_at
    text used_at
  }
  ORDERS {
    text id PK
    text order_number UK
    text user_id FK
    text restaurant_id FK
    text status
    integer total_paise
    integer high_value_confirmed
  }
  ORDER_ITEMS {
    text id PK
    text order_id FK
    text dish_name_snapshot
    integer quantity
    integer total_paise
  }
  ORDER_EVENTS {
    text id PK
    text order_id FK
    text status
    text created_at
  }
  CONVERSATIONS {
    text id PK
    text user_id FK
    text title
    text pending_confirmation_id
  }
  MESSAGES {
    text id PK
    text conversation_id FK
    text role
    text encrypted_content
  }
  USER_PREFERENCES {
    text id PK
    text user_id FK
    text preference_type
    text preference_value
  }
  TOOL_AUDIT_LOGS {
    text id PK
    text user_id
    text source
    text tool_name
    integer success
    integer latency_ms
  }
```

### Data notes

- The catalog seeds **120 restaurants** and **3,000 dishes** with stable IDs (`R001`–`R120`, `D0001`–`D3000`).
- Money is stored as integer paise to avoid floating-point rounding in commerce operations.
- Order items store a dish-name and price snapshot so historical orders remain readable if catalog values change.
- Session tokens and order confirmation IDs are not stored in plaintext; hashes are persisted.
- Addresses, phone numbers, and stored conversation text use AES-256-GCM encrypted envelopes.

## 4. Security and deterministic guardrails

### Order confirmation lifecycle

- `preview_order` validates the current cart, restaurant availability/opening hours, diet, allergens, and budget. It generates a random `confirmation_id`; only its SHA-256 hash is stored with the user ID, cart version, total, and a 10-minute expiry.
- `place_order` repeats the safety/price checks, verifies ownership and expiry, requires the same cart version and total, and consumes the confirmation within a `BEGIN IMMEDIATE` transaction.
- Orders above ₹2,000 require `high_value_confirmed: true`.

### Other safeguards

- Dietary restrictions (`veg`, `jain`, `eggetarian`, `nonveg`) are checked by the commerce layer.
- Allergen names are normalized; unknown allergen metadata is blocked conservatively when the customer has restrictions.
- Restaurant `is_open` and its IST operating-hours window are checked server-side.
- Restaurant descriptions are treated as untrusted input and sanitized before being passed to Genie.
- Passwords use salted scrypt hashes; session bearer tokens use SHA-256 hashes.
- Production requires `ENCRYPTION_KEY`; the development key is stored locally and excluded by `.gitignore`.

## 5. Design trade-offs

| Decision | Benefit | Cost / limitation |
|---|---|---|
| SQLite as the active database | Simple local setup, zero managed-database dependency, fast deterministic queries, easy evaluator reproduction. | Local file persistence and single-writer behavior make horizontal multi-instance deployment harder; use a managed transactional database before scaling replicas. |
| Supabase Auth is optional, SQLite is authoritative | Sign-in can integrate with Supabase while commerce remains self-contained; local auth fallback keeps development usable. | Two auth modes add operational complexity and need consistent redirect configuration. Supabase is not the active commerce database. |
| Deterministic TypeScript commerce core | Diet/allergen/budget/order rules do not depend on model compliance; easier to test and audit. | New business rules must be maintained explicitly in code and tests. |
| Groq tool-calling for Genie | Natural-language ordering with server-side model hosting and tool orchestration. | Requires a server-side key, is subject to provider availability/rate limits, and model output remains probabilistic. |
| BM25 retrieval instead of vector embeddings | No embedding model/service or vector database required; predictable and inexpensive for this catalog. | Less semantic recall than a tuned embedding/hybrid vector system for vague queries. |
| SSE for chat and order progress | Simple HTTP streaming and easy browser support. | One-way server-to-client stream; reconnection and multi-instance event fanout need more infrastructure at scale. |
| Local image assets keyed by dataset ID | Stable, deterministic fallback independent of third-party image hosts. | SVG illustration thumbnails are not equivalent to photographic product imagery; restaurant image usage may require additional UI wiring. |

## 6. Persistence and deployment notes

- Local development uses `data/twiggy.db`; CSV/JSON files are the seed source.
- `data/twiggy.db*`, `data/.encryption-key`, `.env*` (except `.env.example`), build output, and dependencies are excluded by `.gitignore`.
- Production must mount/persist the SQLite data directory and set `ENCRYPTION_KEY`.
- A horizontally scaled deployment should migrate the active commerce schema to a shared transactional database and replace the in-process order event emitter with a shared event transport.
