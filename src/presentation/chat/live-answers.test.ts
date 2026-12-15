import { describe, expect, it, vi } from 'vitest';
import type { ProgressStepDto } from '@/application/dto/dto';
import { createChatStore } from './chat-store';
import { streamingFor, trackStreaming } from './live-answers';
import type { ChatStreamFn } from './stream-client';
import type { ChatStreamEvent } from './stream-events';

const end = (conversationId: string): ChatStreamEvent => ({
  type: 'end',
  status: 'complete',
  errorCode: null,
  warning: null,
  messageId: '501',
  conversationId,
  usage: null,
  snapshot: null,
  draftRequestId: null,
  corrected: 0,
});

const search: ProgressStepDto = {
  key: 'search',
  text: 'جارٍ البحث في التشريعات…',
  startedS: 4,
  endedS: null,
  found: null,
};

/** A promise and the function that settles it, for a step to wait on. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

const make = (stream: ChatStreamFn, conversationId: string | null = null) => {
  const created = vi.fn();
  const store = createChatStore({
    conversationId,
    messages: [],
    locale: 'ar',
    stream,
    onConversationCreated: created,
    onSettled: vi.fn(),
  });
  trackStreaming(store);
  return { store, created };
};

describe('an answer left while it streams', () => {
  it('is found again with what arrived meanwhile, and let go when it ends', async () => {
    const away = gate();
    const finish = gate();
    const { store } = make(async function* () {
      yield { type: 'start', conversationId: null };
      yield { type: 'accepted', conversationId: '81' };
      await away.promise;
      yield { type: 'steps', steps: [search], elapsedS: 4 };
      yield { type: 'delta', text: 'يعاقب القانون' };
      await finish.promise;
      yield end('81');
    });

    const sending = store.getState().send('ما عقوبة التزوير؟');
    await vi.waitFor(() => expect(store.getState().conversationId).toBe('81'));
    // Another conversation is opened: the view goes, the answer does not.
    store.getState().dispose();
    away.open();
    await vi.waitFor(() => expect(store.getState().messages.at(-1)?.content).toBe('يعاقب القانون'));

    // Coming back finds this store, steps and text included, not the server's bare question.
    expect(streamingFor('81')).toBe(store);
    expect(store.getState().messages.at(-1)?.steps).toEqual([search]);

    finish.open();
    await sending;
    // Ended: the server has the answer now, and a view built from it shows it.
    expect(streamingFor('81')).toBeNull();
  });

  it("is listed from the start in a conversation's own page", async () => {
    const finish = gate();
    const { store } = make(async function* () {
      yield { type: 'start', conversationId: '82' };
      await finish.promise;
      yield end('82');
    }, '82');

    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(streamingFor('82')).toBe(store));
    finish.open();
    await sending;
    expect(streamingFor('82')).toBeNull();
  });

  it('is not listed when nothing streams', () => {
    const { store } = make(async function* () {}, '83');
    expect(store.getState().phase).toBe('idle');
    expect(streamingFor('83')).toBeNull();
    expect(streamingFor(null)).toBeNull();
  });

  it('taken back on its own page, does not move the address when it ends', async () => {
    const accepted = gate();
    const finish = gate();
    const { store, created } = make(async function* () {
      yield { type: 'start', conversationId: null };
      await accepted.promise;
      yield { type: 'accepted', conversationId: '84' };
      await finish.promise;
      yield end('84');
    });

    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().phase).toBe('streaming'));
    // Left before the backend had the question, so the address was never moved...
    store.getState().dispose();
    accepted.open();
    await vi.waitFor(() => expect(streamingFor('84')).toBe(store));
    // ...and taken back by the view opened at /chat/84, which is already the right address.
    store.getState().resume();
    finish.open();
    await sending;
    expect(created).not.toHaveBeenCalled();
  });
});
