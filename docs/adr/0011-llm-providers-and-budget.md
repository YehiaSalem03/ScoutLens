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

## 2026-12-15 (later): Gemini key rotation and a request-based gate

**What changed.**
- Gemini keys are read from `GEMINI_API_KEY` and `GEMINI_API_KEY_1` to `_9`; blank ones are
  skipped. Each key is its own slot with a non-secret id (`gemini#0` for the base key, `gemini#N`
  for `_N`). Slot ids are what logs, the ledger and `/ai/status` show; a key value is never
  written anywhere.
- Within a role, the `gemini` entry round-robins over its keys per request. A key that returns 429
  is skipped until its retry-after (about a minute when none is given); a key past its daily gate
  is skipped until the next UTC day. The next key is tried at once, and only when every Gemini
  key is out does the chain fall to the next provider in the role order. The circuit breaker,
  budget gate and per-minute pacing are per key. Groq is unchanged.
- Gemini's daily gate counts requests per key against `LLM_GEMINI_RPD` (default 500) and stops at
  80%. Our own 500K daily token cap is dropped: tokens are still counted for the ledger, but gate
  only when `LLM_GEMINI_TPD` is set. `LLM_GEMINI_RPM` (default 15, per key) paces each key; a key
  inside its window is passed over, and if every key is, the request waits up to the usual
  rate-limit wait or is refused with `rate_limited`.
- Usage counters now come from the append-only `llm_usage.jsonl`. Before each check and after each
  write the ledger reads the lines it has not seen (its own and other processes'), so the API and
  an eval run can write at once without a lock: a short line appended with `O_APPEND` is atomic,
  and only complete lines are counted. `llm_usage_daily.json` is rewritten by temp file and
  rename, always from those counters. Rows carry a `slot` field; older rows without one count
  toward the provider's own name.

**Caveat.** Free-tier Gemini quotas are per Google Cloud project, not per key. Extra keys add
capacity only when they belong to different projects; keys from one project share one quota and
will all 429 together. The 500 RPD and 15 RPM defaults are third-party readings (see above);
the limits page of each project is authoritative.

## Update 2026-12-23: ready for a public launch

**Free Gemini keys are not for the public site.** Google's terms (aistudio.google.com/docs/terms, in
force since 23 March 2026) allow only paid services for apps offered to people in the EEA, the UK
and Switzerland. Text sent on free keys may be used to improve Google's products and read by people.
The owner keeps the free keys for local use and chooses at launch: a paid key with a cap, or AI off.
`deploy/compose.yml` makes that choice explicit, because `AI_ENABLED` has no default there. The chat
also tells visitors that questions go to an outside service.

**The dollar limit now works.** Every Gemini model was priced at 0, so `LLM_DAILY_BUDGET_USD` could
never stop a billed key. `LLM_GEMINI_PAID=true` uses the paid prices ($0.30 per million tokens in,
$0.03 cached, $2.50 out for `gemini-3.5-flash-lite`, read 23 December 2026). The API then refuses to
start without a dollar limit, or with a model that has no price. Thinking tokens are billed as
output, and Google does not say whether its OpenAI endpoint counts them in `completion_tokens`, so
the cost uses that figure or the total minus the input, whichever is larger.

**Each visitor gets 30 AI questions in 24 hours,** counted once over chat, Investigate, Ask why and
describe a player (`AI_QUESTIONS_PER_DAY_PER_IP`). Card summaries are not counted, because the visitor
does not ask for them. Nothing is counted while the AI is off.

**Groq's page now shows 100 requests a day** for both gpt-oss models, not 1,000. The default in
`tunables.ts` is unchanged, because editing that file changes the data version. Set `LLM_GROQ_RPD=100`,
as `deploy/.env.example` does.

## Update 2026-12-25: a model list per job, turns and limits per key and model

**Why.** One light model did both the data lookups and the writing, and limits were counted per key,
so one spent model blocked its key for every model.

**Model lists.** Three jobs, each a comma list of `provider:model` tried in order:

| Setting | Job | Default |
|---|---|---|
| `LLM_LOOKUP_MODELS` | gather data with tools | `gemini-3.5-flash-lite`, then Groq `qwen/qwen3.8-27b` |
| `LLM_WRITE_MODELS` | write the answer | `gemini-helium`, `gemini-4-hydrogen`, `gemini-3.8-flash`, Qwen, then `gemini-3.5-flash-lite` |
| `LLM_NARRATE_MODELS` | card text, Ask why, search | Groq `openai/gpt-oss-20b`, then `gemini-3.5-flash-lite` |

They replace `LLM_AGENT_PROVIDERS`, `LLM_NARRATE_PROVIDERS`, `LLM_MODEL_AGENT`,
`LLM_MODEL_NARRATE`, `LLM_FALLBACK_MODEL`, `LLM_GEMINI_MODEL_AGENT` and
`LLM_GEMINI_MODEL_NARRATE`. The API refuses to start with one of those set and names its
replacement.

**Easy, medium and hard questions.** The model that looks things up ends by saying which kind the
question was (`agent/difficulty.ts`):

| Kind | What it takes | Strong models asked |
|---|---|---|
| easy | reading figures out | the lookup models |
| medium | everything else: summing up, comparing, explaining, giving a reason, finding a kind of player | `gemini-3.8-flash` |
| hard | advice (whom to sign, how to replace someone, how to play a team) or an opinion no figure settles, such as who is underrated | helium, or hydrogen once helium's day is used up |

The wording of the question and the number of lookups can move an easy question up to medium, and
anything unclear is medium. Only the wording makes a question hard: when the light model could call it
hard, half of the real questions were, and helium's day ran out. An easy answer that fails the check moves up to medium. 3.8 Flash was third
in the write list and wrote none of about 300 live answers, so its 20 requests a day per key went
unused while helium's ran out.

**Slow models.** One strong model is asked, for up to 20 seconds; after that a backup model writes. After 8
seconds the panel says it is taking longer than expected. A model that hung or refused is passed over
for 30 seconds. An earlier version asked the next model beside a slow one, which was quicker but could
spend three strong requests on one question. A request that timed out still counts against the day, as
Google counts it.

**Turns.** Each model takes the keys in strict turn (1, 2, 3, 1). The turn is taken when a request
leaves and moves on from whichever key answered. A restart carries on from the ledger.

**Limits.** A lane is one key with one model. Its requests a minute and a day, its 429 rest, its
pacing and its circuit breaker are its own. Defaults are in `apps/api/src/ai/limits.ts`;
`LLM_MODEL_LIMITS` (`model=perMinute/perDay`) replaces them, and the older per-provider variables
can only lower them. A free lane uses its whole limit, because a refused request costs nothing. A
billed lane still stops at 80%.

**Days and rests.** Gemini counts its days from midnight Pacific, Groq from midnight UTC. A 429 for
a daily quota rests the lane until the time the provider gives. Google wraps its error body in an
array that the SDK drops, so the client unwraps it to read the delay.

**Thinking.** `low` for helium, hydrogen and 3.8 Flash (hydrogen rejects `minimal`), `minimal` for
Flash-Lite. Qwen: see the update of 28 December.

**Caveat.** Google's terms forbid working around its limits, and several keys could be read that
way. The owner chose rotation knowing this. With one key the client behaves the same, only with
less room.

## Update 2026-12-28: Qwen with thinking as the backup writer

**Why.** Google's three strong models went hours without answering in time, and the light model wrote
everything. Qwen on Groq was last in the write list with its thinking off. On the Artificial Analysis
index v5 it scores 10 that way and 17 to 18 with medium thinking, against 12 for Flash-Lite and 22 for
3.8 Flash at the low thinking used here (read 28 December 2026).

**Order.** A question is asked of the strong models of its kind only, so a medium one no longer spends
helium's or hydrogen's day. When none answers in time, the rest of the write list is asked: Qwen for up
to 10 seconds, then Flash-Lite. A hard question waits on one strong model only: when Google is
overloaded both hang, and asking hydrogen after helium only made the reader wait 35 seconds instead of
20. Hydrogen is asked once helium's day is used up, which takes no time to find out. A rewrite after a failed check goes back to the model that wrote the
draft. Preparing starter answers still goes through the whole list, as nobody is waiting.

**Thinking.** `low` when Qwen writes, none when it looks things up, which has to be quick. It started at
`medium`, but one live answer then took three requests, one of them cut off at the output limit. The
index puts low at 16, a little under medium. Groq puts
the thinking in the reply unless `reasoning_format` is `hidden`.

**Limits.** Groq's free plan allows Qwen 100 requests and 200,000 tokens a day, and 8,000 tokens a
minute, so one key writes about one answer a minute. After that the light model takes over.

**Several Groq keys.** `GROQ_API_KEY_1` to `_9` take turns as the Gemini keys do, each a slot
(`groq#1`) with its own limits; the plain `GROQ_API_KEY` still works and is `groq#0`. Groq counts its
limits per organisation, so extra keys add room only when they come from different ones. The caveat
above about rotating Google's keys applies to Groq's too.

**Other free providers looked at.** None had both a strong model and useful limits. OpenRouter allows
50 requests a day, but its best free model had not answered in a week. Cloudflare's daily allowance
covers about 15 answers. NVIDIA's free terms are for testing only and Cohere's for evaluation. GitHub
Models has closed, and Cerebras now needs a card.

## Update 2026-12-28 (later): an answer prepared for every suggested question

**Why.** The free models allow few answers a day, and the questions the app itself offers are the
ones pressed most.

**What is prepared.** Every question the app suggests has a saved answer: the starters of each
persona, the three questions on each team's and each player's page, the three of the Investigate tab,
the one on Home, and every "Ask next" button under a prepared answer. They were written by Claude
from the results of the app's own tools, and each went through the same answer check as a live one.
They live in `data/ai_answers/<data_version>.json`, outside the repository (ADR 0007).

**One question, one answer.** "How is this player doing this season?" on a player's page and "How is
<name> playing?" anywhere else share one answer (`standing-questions.ts`). Only the app's own
wordings with a full name are recognised. Any other wording goes to a model as before.

**The pace of a live answer.** A saved answer comes after 2 to 5 seconds. The lookups it rests on are
shown first, then "writing" (`pace.ts`). The response still carries `saved: true`.
`AI_SAVED_PAUSE=false` gives it at once.

**Limits.** A saved answer costs none of the visitor's daily questions, and 20 a minute are allowed.

**Caveat.** A new data version, or a change to the chat briefs, retires the prepared answers. The app
then asks a model again until new ones are written.
