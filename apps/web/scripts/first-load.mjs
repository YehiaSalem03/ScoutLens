/**
 * First-load JavaScript per route of the current `next build`, gzipped.
 *   node apps/web/scripts/first-load.mjs                      every route
 *   node apps/web/scripts/first-load.mjs --json <file>        and save the figures
 *   node apps/web/scripts/first-load.mjs --chunks /           that route's chunks and what they hold
 *                                                             (Git Bash: set MSYS_NO_PATHCONV=1)
 *
 * Design position: the method of docs/perf.md, so the figures line up across phases: the chunks
 * Next lists for a route in .next/diagnostics/route-bundle-stats.json, each gzipped at level 9 and
 * summed. It needs no server. Libraries are recognised by strings that survive minification, so a
 * missing name means "not found by its marker", not proof that nothing of it is there.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MARKERS = {
  'react-dom': /__reactContainer\$/,
  'next router': /next-router-state-tree/,
  zod: /ZodString/,
  'zod mini': /ZodMiniString/,
  motion: /data-framer/,
  'react-query': /queryHash/,
  nuqs: /nuqs/,
  radix: /DismissableLayer|dismissableLayer\./,
  'dnd-kit': /DndDescribedBy|DndLiveRegion/,
  sonner: /data-sonner-toaster/,
  lucide: /lucide/,
  'd3-scale': /name:"implicit"/,
  'html-to-image': /data:image\/svg\+xml;charset=utf-8,/,
  ChatPanel: /chat-follow-ups/,
  CommandPalette: /max-h-80 overflow-y-auto py-1/,
  ShortcutSheet: /max-h-\[70vh\] overflow-y-auto px-4 pb-4/,
};

const { values: flags } = parseArgs({
  options: { json: { type: 'string' }, chunks: { type: 'string' } },
});

const statsFile = join(webDir, '.next/diagnostics/route-bundle-stats.json');
if (!existsSync(statsFile))
  throw new Error('No build to read. Run: node scripts/heavy.mjs -- pnpm -C apps/web build');

const cache = new Map();
function chunk(path) {
  if (!cache.has(path)) {
    const bytes = readFileSync(join(webDir, path));
    const text = bytes.toString('utf8');
    cache.set(path, {
      file: basename(path),
      raw: bytes.length,
      gzip: gzipSync(bytes, { level: 9 }).length,
      holds: Object.keys(MARKERS).filter((name) => MARKERS[name].test(text)),
    });
  }
  return cache.get(path);
}

const kb = (bytes) => +(bytes / 1024).toFixed(1);
const routes = JSON.parse(readFileSync(statsFile, 'utf8'))
  .map(({ route, firstLoadChunkPaths }) => {
    const chunks = firstLoadChunkPaths.map(chunk).sort((a, b) => b.gzip - a.gzip);
    return {
      route,
      gzip_kb: kb(chunks.reduce((sum, c) => sum + c.gzip, 0)),
      raw_kb: kb(chunks.reduce((sum, c) => sum + c.raw, 0)),
      holds: [...new Set(chunks.flatMap((c) => c.holds))].sort(),
      chunks: chunks.map((c) => ({
        file: c.file,
        gzip_kb: kb(c.gzip),
        raw_kb: kb(c.raw),
        holds: c.holds,
      })),
    };
  })
  .sort((a, b) => a.route.localeCompare(b.route));

if (flags.chunks) {
  const found = routes.find((r) => r.route === flags.chunks);
  if (!found)
    throw new Error(`No route ${flags.chunks}. Routes: ${routes.map((r) => r.route).join(' ')}`);
  console.log(`${found.route}  ${found.gzip_kb} KB gzip, ${found.raw_kb} KB raw`);
  for (const c of found.chunks)
    console.log(`${String(c.gzip_kb).padStart(7)} KB  ${c.file.padEnd(24)} ${c.holds.join(', ')}`);
} else {
  for (const r of routes) console.log(`${String(r.gzip_kb).padStart(7)} KB  ${r.route}`);
}

if (flags.json)
  writeFileSync(
    resolve(flags.json),
    JSON.stringify({ at: new Date().toISOString(), routes }, null, 2),
  );
