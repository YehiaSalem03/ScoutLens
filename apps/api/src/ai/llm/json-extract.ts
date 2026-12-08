/**
 * Pulls a JSON value out of model text.
 *
 * Design position: models wrap JSON in ```json fences or a sentence of prose however firmly
 * the prompt forbids it. Strip fences first, then fall back to the outermost {...} or [...].
 * Failure prevented: a valid answer rejected over decoration. Never throws: returns
 * `{ ok: false }` so the caller decides between repair and fallback.
 */

export type ExtractResult = { ok: true; value: unknown } | { ok: false; error: string };

const FENCE = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```\s*$/;

function tryParse(text: string): ExtractResult {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Outermost balanced span starting at the first `open`, respecting strings and escapes. */
function outermost(text: string, open: '{' | '['): string | null {
  const close = open === '{' ? '}' : ']';
  const start = text.indexOf(open);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

export function extractJson(raw: string): ExtractResult {
  const text = raw.trim();
  if (text === '') return { ok: false, error: 'empty response' };
  const direct = tryParse(text);
  if (direct.ok) return direct;
  const fenced = FENCE.exec(text);
  if (fenced?.[1] !== undefined) {
    const inner = tryParse(fenced[1].trim());
    if (inner.ok) return inner;
  }
  // Earliest opener wins so an array of objects is not mistaken for its first object.
  const candidates = (['{', '['] as const)
    .map((o) => ({ o, at: text.indexOf(o) }))
    .filter((c) => c.at >= 0)
    .sort((a, b) => a.at - b.at);
  for (const c of candidates) {
    const span = outermost(text, c.o);
    if (span) {
      const parsed = tryParse(span);
      if (parsed.ok) return parsed;
    }
  }
  return { ok: false, error: direct.error };
}
