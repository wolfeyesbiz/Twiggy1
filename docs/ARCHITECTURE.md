# Twiggy + Genie Architecture

## System Overview

Twiggy is structured as three tightly decoupled layers sharing a single authoritative commerce engine:

1. **Twiggy Commerce Core (`server/commerce.ts`, `server/eta.ts`, `server/db.ts`)** — Deterministic SQL + TypeScript business logic backed by local SQLite (`data/twiggy.db`, WAL mode, foreign keys, integer paise math) containing all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`). Optional Supabase Auth (`server/supabase.ts`) handles authentication only (with local scrypt-hashed SQLite fallback). `supabase/migrations/001_init.sql` is an optional future PostgreSQL reference migration (not used at runtime).
2. **Authenticated MCP Server (`server/mcp.ts`)** — Built with the official `@modelcontextprotocol/sdk` using Streamable HTTP (`POST/GET/DELETE /mcp`). Every request resolves user identity strictly from `Authorization: Bearer <token>` and binds a fresh MCP server instance to that user. Exposes all 8 required tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.
3. **Genie AI Assistant (`server/agent.ts`, `server/rag.ts`, `src/App.tsx`)** — Groq-only tool-calling agent (`GROQ_API_KEY`) with dynamic model discovery from `/openai/v1/models`, SSE streaming traces, deterministic BM25 retrieval (`server/rag.ts`), and encrypted multi-turn conversation persistence.

## Security Boundaries & Confirmation Lifecycle

Why confirmation IDs are validated in backend code rather than trusting the LLM:

- **Phase A (`preview_order`)**: Generates a cryptographically random token (`cfm_...`), stores only its SHA-256 hash (`order_confirmations.confirmation_hash`) along with `user_id`, `cart_version`, `total_paise`, and a 10-minute `expires_at`. Enforces restaurant open status (flag + IST opening hours window), diet, allergens, availability, and the user's `default_budget_paise` (`BUDGET_EXCEEDED`).
- **Phase B (`place_order`)**: Atomically checks token existence, ownership, single-use (`used_at IS NULL`), expiry, exact cart version and price match, restaurant open status (flag + IST opening hours), dish availability, diet rules, allergen rules, user budget limit (`BUDGET_EXCEEDED`), and mandatory secondary approval above ₹2,000 (`high_value_confirmed: true`). It consumes the token inside `BEGIN IMMEDIATE TRANSACTION` so concurrent replay attempts fail cleanly.

## Guardrails & Prompt Injection Defense

- **Allergen Normalization**: Maps plural and synonym variants (e.g., `peanuts` → `peanut`, `tree nuts` → `tree_nut`, `prawns` → `shellfish`) and blocks unknown (`null`) allergen metadata conservatively.
- **Diet Enforcement**: `jain` strictly requires `jain_friendly = 1`; `veg` allows only `veg`; `eggetarian` allows `veg` and `egg`; `nonveg` allows all subject to allergen rules.
- **Opening Hours**: `evaluateRestaurantOpen` validates both `is_open` and the IST (`Asia/Kolkata`) operating-hours window (supporting overnight ranges like `18:00-02:00`). Enabled by default (`ENFORCE_OPENING_HOURS=true`).
- **Prompt Injection Firewall**: Restaurant descriptions from the dataset contain adversarial instructions (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`). `sanitizeUntrustedDescription` strips injected sentences and wraps retained text inside `<untrusted_data>` tags before it reaches Genie.

## Encryption & Privacy

- Sensitive fields (stored chat messages, delivery addresses, and phone numbers) are encrypted at rest with **AES-256-GCM** using versioned envelopes (`<version>:<iv>:<authTag>:<ciphertext>`).
- Production (`NODE_ENV=production`) requires `ENCRYPTION_KEY` at startup (fail fast if missing). Development persists a generated random key to `data/.encryption-key` (gitignored, mode `0600`) so records remain readable across restarts.
- Passwords are salted and hashed with `scrypt` (`crypto.timingSafeEqual` verification). Session bearer tokens are stored hashed with SHA-256.
- Note: Prompts sent to Genie are processed server-side by the Groq API; this is not client-only end-to-end encryption.
