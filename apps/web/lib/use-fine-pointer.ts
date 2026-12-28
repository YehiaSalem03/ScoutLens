import { useMediaQuery } from './use-media-query';

/** True on a device whose primary input can hover precisely (a mouse or trackpad); false on touch and on the server. */
export function useFinePointer(): boolean {
  return useMediaQuery('(hover: hover) and (pointer: fine)');
}
