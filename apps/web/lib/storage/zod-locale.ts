/**
 * The stores validate with `zod/mini`: full zod does not tree-shake and was part of every page's
 * first load. Mini ships no error text, so English is set here. Import this before any parse.
 */
import { config } from 'zod/mini';
import { en } from 'zod/locales';

config(en());
