'use client';

import { useQueryStates } from 'nuqs';
import { homeParsers } from './home-params';

/** Home URL state (client side). Updates are shallow: the table refetches, the server shell does not re-render. */
export function useHomeParams() {
  return useQueryStates(homeParsers, { history: 'replace' });
}
