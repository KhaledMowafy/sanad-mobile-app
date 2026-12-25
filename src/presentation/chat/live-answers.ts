import type { ChatStore } from './chat-store';

/**
 * Answers still streaming for a conversation that no view is showing.
 *
 * Leaving a conversation does not stop its answer: `dispose` stops only the polling, so the store
 * goes on reading the stream, and the backend goes on answering. What stopped was the showing. Coming back built a new view from the server, which has the
 * question but neither the steps nor the text until the answer is stored at its end, so the
 * conversation sat on «ما زال سندك يُعدّ الإجابة…» for minutes with nothing to say what was
 * happening.
 *
 * So a store is listed here under its conversation for as long as it streams, and a view opened on
 * that conversation takes it back instead of starting from the server's copy: the steps and text
 * that arrived meanwhile, and the rest as it comes. The store leaves the list when its answer
 * ends; by then the server has the answer stored, and a view built from it shows it.
 *
 * While the app runs only. Closing it closes the stream; the backend goes on, stores the answer
 * and says meanwhile that it is writing one (`answering`), so a view opened later waits for it.
 * An older backend stopped the answer with the stream.
 */
const streaming = new Map<string, ChatStore>();
const tracked = new WeakSet<ChatStore>();

/** Lists `store` under its conversation whenever it is streaming an answer, for as long as it lives. */
export function trackStreaming(store: ChatStore): void {
  if (tracked.has(store)) return;
  tracked.add(store);
  let listedAs: string | null = null;
  const sync = () => {
    const { phase, conversationId } = store.getState();
    // Not before the backend has taken the question: until then there is no conversation to
    // open, and nothing a later view could show.
    const id = phase === 'streaming' ? conversationId : null;
    if (id === listedAs) return;
    if (listedAs !== null && streaming.get(listedAs) === store) streaming.delete(listedAs);
    if (id !== null) streaming.set(id, store);
    listedAs = id;
  };
  sync();
  store.subscribe(sync);
}

/** The store still streaming an answer for `conversationId` in this tab, if there is one. */
export function streamingFor(conversationId: string | null): ChatStore | null {
  return conversationId === null ? null : (streaming.get(conversationId) ?? null);
}
