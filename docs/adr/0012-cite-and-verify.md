# ADR 0012: The chat cites its figures and the server checks them

Status: accepted (2026-12-25). Replaces ADR 0006 for Scout Desk answers only.

## Context
With placeholder grounding the model could not type a figure or a name. On the free models this
produced garbled sentences (18 of 31 AI answers in the trial) and many rejected ones (13 of 44),
so users mostly saw canned text. The same models write well when they may state figures.

## Decision
The model writes plain prose and copies `[fN]` after each figure. Pure functions in
`apps/api/src/ai/grounding/` then check it:

- every number matches the citation that follows it, to the digits written;
- a signed figure (a result driver, goals minus xG) is not read the wrong way round;
- every player or team named came from the tools or the question;
- a judgement word matches the band of a figure cited in the same bullet (an adjective that does not,
  in a sentence that is right without it, is taken out instead);
- causal wording has a driver the data computed in the same bullet;
- no betting, fee or certainty wording;
- a position rating is worded as a score out of 100 and a percentile as a percentile, never the other way round;
- a percentile taken among the 6s or the 8s names that group in the same line;
- a pool size ("4th of 36") matches the cited rank;
- a rating rank of 1 backs "highest rated", not "best";
- nothing claims that the ratings pick better players or that ScoutLens found someone.

Two notes are added by code, whatever the model wrote: the limits of the ratings under an answer that
cites one, and that a 6 and an 8 do different jobs when the turn looked up both.

The first line and the follow-up question are treated differently: the first line sums up, so it
may lean on a figure cited anywhere in the answer, and a question claims nothing, so its words are
not judged. A failing bullet is dropped; a failing first line rejects the answer. Passing text is
turned into the same `{fN}` template shape as before, so hover evidence is unchanged.

## Consequences
- Card summaries and Ask why still use ADR 0006.
- A right figure attached to the wrong player passes if both players' values match.
- Figures spelled as words are not checked.
- A surname that is also a word (Young, Field) is missed when it opens a sentence on its own.
- Team league ranks of quality (xG, chance quality, set pieces, points) carry a band. Ranks of style
  (pressing, directness, field tilt) do not, so an answer cannot call those strong or weak.
