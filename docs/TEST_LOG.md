# Test and Verification Log

## Recorded project evaluation

- **Deterministic commerce evaluation:** 40 / 40 scenarios passed (100.0%).
- **Constraint violations:** 0.
- **Recorded report:** [`eval-report.json`](eval-report.json).
- **Report timestamp:** 2026-12-27 10:33:53 UTC (16:03:53 IST).
- This evaluation checks deterministic catalog/commerce guardrails; it does not call the live Groq agent.

## Automated checks

The GitHub Actions workflow `.github/workflows/ci.yml` runs:

1. `npm test` — security, commerce, and MCP integration tests.
2. `npm run lint` — TypeScript typecheck.
3. `npm run build` — production frontend build.

The authoritative current result is the latest successful or failed run in the repository's **Actions** tab. Do not interpret an unexecuted local command as a passed test.

## Manual pre-submission checks still required

- Open [https://twiggy1.ai.studio](https://twiggy1.ai.studio) in a private/incognito browser window and confirm the unauthenticated landing page loads. This manual check has not been independently verified from the repository audit.
- Create a fresh evaluator account and test sign-in.
- Verify the configured Groq key is present in the hosting provider's secret store without exposing it in the browser or repository.
- Exercise one MCP `tools/list` request using a fresh `POST /api/eval/token` bearer token.
