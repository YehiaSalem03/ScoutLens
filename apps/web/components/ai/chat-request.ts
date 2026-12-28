/** One question to the API: the stream first, then the plain route if the stream never opened. */
import {
  postChat,
  streamChat,
  type ChatContext,
  type ChatFocus,
  type ChatMessage,
  type ChatPersona,
  type ChatResponse,
  type ChatStreamEvent,
} from '@/lib/api';
import { isLimit } from './api-message';

export async function requestAnswer(
  history: ChatMessage[],
  page: ChatContext | undefined,
  persona: ChatPersona,
  focus: ChatFocus | undefined,
  onProgress: (event: ChatStreamEvent) => void,
  signal: AbortSignal,
): Promise<ChatResponse> {
  const outcome: { response: ChatResponse | null; started: boolean; errored: boolean } = {
    response: null,
    started: false,
    errored: false,
  };
  try {
    await streamChat(
      history,
      page,
      persona,
      focus,
      (event) => {
        if (event.type === 'start') outcome.started = true;
        else if (event.type === 'step' || event.type === 'writing') onProgress(event);
        else if (event.type === 'answer') outcome.response = event.response;
        else outcome.errored = true;
      },
      signal,
    );
  } catch (e) {
    // A stream that failed after it started has already spent model calls: do not run it twice.
    // A limit was reached: the JSON route would only be refused too, or spend another question.
    if (signal.aborted || outcome.started || isLimit(e)) throw e;
  }
  if (outcome.errored) throw new Error('The stream reported an error.');
  // The stream never opened (an older API, a proxy that buffers): ask the JSON route.
  if (!outcome.response && !outcome.started)
    outcome.response = await postChat(history, page, persona, focus);
  if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
  if (!outcome.response) throw new Error('The stream ended without an answer.');
  return outcome.response;
}
