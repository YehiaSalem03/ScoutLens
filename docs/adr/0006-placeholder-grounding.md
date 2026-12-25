# ADR 0006: Placeholder grounding plus the numeric corpus check

Status: accepted (2026-12-07). Decision D9. Scout Desk answers moved to ADR 0012 (2026-12-25); card
summaries and Ask why still follow this one.

## Context
The skill checks that every number in model text appears in the figures it was given
(`Corpus.introduced()`). That check cannot see misattribution: a real number attached to the
wrong player, or an invented name.

## Decision
Keep both gates. The model writes **placeholders** (`{fact_id}`); each id binds value,
entity and evidence. A validator rejects typed or spelled numbers. After rendering, the
skill-style Corpus check runs on the rendered text as a second gate. `ALWAYS_ALLOWED` small
integers apply only in that second gate, where placeholder values legitimately contain
digits.

## Consequences
- Fails closed: any rejection falls back to deterministic text; AI-off is the normal path.
- One repair attempt per answer to protect the free-tier budget.
- The web renders placeholders as hoverable evidence links.
