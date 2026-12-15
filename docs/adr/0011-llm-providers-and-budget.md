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

## Update 2026-12-15: Gemini first for the agent, leaner calls, paced evals
Why: live evals and chat answers kept hitting Groq's 429 "rate limit reached" even after the
retry loop. The cause is the 8K tokens-per-minute (TPM) cap on `openai/gpt-oss-120b`, not the
request count. A first agent call carried a median 3.4-4.2K input tokens (brief, tool schemas,
the first user turn), and one answer takes 2 to 5 calls, so two calls inside a minute already
reach 8K.

**Order per role (new).**
- `LLM_AGENT_PROVIDERS` (default `gemini,groq`): chat and investigate try Gemini Flash-Lite first
  and fall back to Groq `openai/gpt-oss-120b`.
- `LLM_NARRATE_PROVIDERS` (default `groq,gemini`): narration and Ask-why keep Groq
  `openai/gpt-oss-20b` first.
- Both are comma lists of `groq|gemini`. A provider with no key is skipped, and an unknown id
  fails env validation. `LLM_GEMINI_MODEL_AGENT` and `LLM_GEMINI_MODEL_NARRATE` pick the Gemini
  model per role and default to `LLM_FALLBACK_MODEL`. The circuit breaker and the per-provider
  daily budget gates are unchanged.

**Estimated input tokens of the first agent call** (char/4, system brief plus tool schemas plus
one sample question per view; pinned by `apps/api/src/ai/agent/request-size.test.ts`).

| View | Before | After | Cut |
|---|---|---|---|
| home | 3705 | 2457 | 34% |
| player | 3709 | 2078 | 44% |
| team | 3707 | 2563 | 31% |
| compare | 3706 | 2075 | 44% |
| match | 3706 | 1941 | 48% |
| none | 3642 | 2393 | 34% |

The cut comes from sending only the tools relevant to the view (`define_term`, `get_card` and
`search_players` always stay), a shorter brief with every rule kept, and terse tool text and
JSON schemas. The validator, grounding rules and refusal screen did not change. Eval questions
carry no context, so they use the "none" tool set (no `flag_series` or `query_matches`).

**Free-tier readings (not primary).**
- Gemini Flash-Lite free tier: about 15 requests per minute, 250K tokens per minute and 500
  requests per day, from third-party readings. Google's rate-limits page still does not state
  them, so treat the figures as unverified.
- Groq `openai/gpt-oss-120b`: 8K TPM, as in the table above (console.groq.com/docs/rate-limits).
- Groq Llama 4 Scout was shut down in July 2026, so it is not a fallback option.
- The limits page of each account is authoritative: Groq's console and Google AI Studio both show
  the values that apply to that account, and they can differ from the figures here.

**Eval pacing.** `pnpm --filter evals eval --live` takes `--rpm N`, `--tpm N` (waits until the
trailing 60 seconds of input plus output tokens leave room for another call as large as the
last), `--only <ids, categories or tags>`, `--label <name>` (writes
`results/latest-<name>.{json,md}`) and `--providers <list>`. `--only h2h` is a fixed 20-question
head-to-head set. Pacing applies to live runs only.
