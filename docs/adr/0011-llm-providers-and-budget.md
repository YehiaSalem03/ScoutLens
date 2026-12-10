# ADR 0011: LLM providers, free-tier limits and the request/token budget

Status: accepted (2026-12-08). Decisions D12, D13. Limits re-verified on the day the AI phase started.

## Context
The AI layer runs on free tiers. PLAN D12 quoted third-party readings of the provider limits and
told us to re-read the primary pages when phase 6a starts. Free models cost $0, so the skill's
USD budget alone would never trip (D13).

## What the primary pages said on 8 Dec 2026
| Item | Finding | Source |
|---|---|---|
| Groq `openai/gpt-oss-20b` and `openai/gpt-oss-120b` limits | RPM 30, RPD 1K, TPM 8K, TPD 200K. The page labels this table the Developer-plan base limits and says an organisation's own limits page shows its actual free-plan values. | console.groq.com/docs/rate-limits |
| Groq strict structured output | `strict: true` is documented for `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `meta-models/muse-spark-open`. **Streaming and tool use are not supported with Structured Outputs.** | console.groq.com/docs/structured-outputs |
| Gemini Flash-Lite free-tier limits | **Not stated.** The rate-limits page (now at aistudio.google.com/docs/rate-limits) lists no Flash or Flash-Lite figures and says limits are viewed in AI Studio and are not guaranteed. The 500 RPD in PLAN D12 stays an unverified third-party reading. | aistudio.google.com/docs/rate-limits |
| Gemini OpenAI-compatible endpoint | Base URL `https://generativelanguage.googleapis.com/v1beta/openai/`; tools with `tool_choice: auto`; `reasoning_effort` minimal/low/medium/high (and `none` on 2.5 models only). The page does not name `json_schema`; it shows `response_format` via the SDK's parse helper. | aistudio.google.com/docs/openai |

## Decision
- Groq first (`openai/gpt-oss-20b` for narration and Ask-why, `openai/gpt-oss-120b` for chat and
  investigate), Gemini `gemini-3.5-flash-lite` as the fallback (was `gemini-3.1-flash-lite`, switched 10 Dec 2026 when it kept returning 503). All model ids and base URLs are env.
  The Flash-Lite id is a display name in the Gemini docs, not a confirmed model id: **check it
  against the Gemini model list before the live run**, and set `LLM_FALLBACK_MODEL` if it differs.
- Strict `json_schema` only on Groq gpt-oss. Gemini gets JSON mode plus zod validation, because
  schema enforcement there is not documented. Tool-calling requests never carry a response format
  (Groq forbids the combination), so the agent validates tool arguments with zod instead.
- Budget stops at **80%** of each provider's daily request and token limit (D13). Defaults live in
  `TUNABLES.ai` with provenance and are overridable per deployment (`LLM_GROQ_RPD` etc.), because
  the limits are per organisation. Gemini's daily token cap (500K) is our own, not Google's.
- The per-minute limits (30 RPM, 8K TPM) are handled by the retry loop (429 backoff, at most 8 s),
  not by the gate.

## Consequences
- A fresh Groq key on a free plan can exhaust 8K TPM with one large prompt: card payloads stay
  capped (6b) and a 413 is treated as non-retryable.
- If the Gemini free tier is smaller than assumed the chain simply degrades to the deterministic
  text sooner; nothing breaks.
