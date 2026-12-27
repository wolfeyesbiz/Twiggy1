# AI Usage Log

This log distinguishes model use at runtime from AI assistance used while developing the project.

## Runtime AI in Twiggy

| Component | Tool / model | Purpose | Boundary |
|---|---|---|---|
| Genie assistant | Groq API using the OpenAI-compatible chat-completions interface | Interpret food requests, ask clarifying questions, select backend tools, and draft conversational responses. | The preferred configured model is `openai/gpt-oss-120b`; fallback model options are declared in `server/agent.ts`. A valid `GROQ_API_KEY` is required. |
| Catalog retrieval | Deterministic BM25 retrieval in `server/rag.ts` plus SQLite queries | Improve dish relevance for natural-language searches. | No external embedding/vector database is used by this retrieval path. |
| Commerce decisions | No LLM decision authority | Enforce diet, allergens, restaurant hours, price, budget, cart ownership, order confirmation, and cancellation rules. | These checks run in TypeScript/SQL on the server and are repeated at order preview/placement. |

## Development assistance

- **Google AI Studio / Gemini:** used as the app-building and code-iteration environment for the Twiggy application.
- **ChatGPT:** used to review and refine project code, troubleshoot the image-asset integration, and prepare project documentation and submission checks.
- **Image assets:** the 3,000 dish and 120 restaurant SVG files are produced by the repository's deterministic script from the CSV records. The script uses item IDs, names, an illustration template, and food emoji; they are not photorealistic AI-generated food photographs.

AI-assisted output was reviewed and constrained by the application code and tests. This log should be updated if another runtime model, third-party AI service, or image-generation provider is added.
