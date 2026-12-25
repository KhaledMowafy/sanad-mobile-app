import { describe, expect, it, vi } from 'vitest';
import type { MessageDto } from '@/application/dto/dto';
import type { AnswerApi, ServerConversation } from './answer-client';
import { createChatStore } from './chat-store';
import type { ChatStreamFn } from './stream-client';
import type { ChatStreamEvent } from './stream-events';

const stored = (id: string, role: 'user' | 'assistant', content = 'نص'): MessageDto => ({
  id,
  role,
  content,
  citations: [],
  references: [],
  attachments: [],
  status: 'complete',
  errorCode: null,
  createdAt: '2026-10-15T10:00:00.000Z',
  feedback: null,
  warning: null,
  usage: null,
});

const end = (
  conversationId: string | null,
  over: Partial<Extract<ChatStreamEvent, { type: 'end' }>> = {},
): ChatStreamEvent => ({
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
  ...over,
});

/** As StreamAnswer reports a stream that broke before its end. */
const broke = (conversationId: string | null) =>
  end(conversationId, { status: 'error', errorCode: 'stream_failed', messageId: null });

/** The server's side: each read answers with the next copy, the last one again once they run out. */
function server(...copies: (ServerConversation | null)[]) {
  const reads: string[] = [];
  const stops: string[] = [];
  const api: AnswerApi = {
    async read(id) {
      reads.push(id);
      return (copies.length > 1 ? copies.shift() : copies[0]) ?? null;
    },
    async stop(id) {
      stops.push(id);
    },
  };
  return { api, reads, stops };
}

const make = (
  stream: ChatStreamFn,
  api: AnswerApi,
  over: { conversationId?: string | null; messages?: MessageDto[]; answering?: boolean | null } = {},
) =>
  createChatStore({
    conversationId: over.conversationId ?? null,
    messages: over.messages ?? [],
    answering: over.answering ?? null,
    locale: 'ar',
    stream,
    answerApi: api,
    recoverMs: 5,
    now: () => new Date('2026-10-15T10:00:00Z'),
  });

/** Streams until stopped, as the transport does: an abort ends it with an AbortError. */
const untilStopped = (before: ChatStreamEvent[]): ChatStreamFn =>
  async function* (_request, signal) {
    for (const event of before) yield event;
    await new Promise<void>((resolve) => {
      if (signal.aborted) resolve();
      else signal.addEventListener('abort', () => resolve(), { once: true });
    });
    throw new DOMException('aborted', 'AbortError');
  };

const nothing = (async function* () {}) as ChatStreamFn;

describe('Stop during a live answer', () => {
  it('closes the stream and asks the server to stop the answer, as closing no longer does', async () => {
    const { api, stops } = server();
    const store = make(
      untilStopped([
        { type: 'start', conversationId: '9' },
        { type: 'accepted', conversationId: '9' },
        { type: 'delta', text: 'بداية' },
      ]),
      api,
      { conversationId: '9' },
    );

    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().messages.at(-1)?.content).toBe('بداية'));
    store.getState().stop();
    await sending;

    expect(stops).toEqual(['9']);
    expect(store.getState().messages.at(-1)).toMatchObject({ status: 'stopped', content: 'بداية' });
    expect(store.getState().phase).toBe('idle');
  });

  it('names a new conversation by the id the stream reported', async () => {
    const { api, stops } = server();
    const store = make(
      untilStopped([
        { type: 'start', conversationId: null },
        { type: 'accepted', conversationId: '81' },
      ]),
      api,
    );

    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().conversationId).toBe('81'));
    store.getState().stop();
    await sending;

    expect(stops).toEqual(['81']);
  });

  it('closes only the stream of a new conversation stopped before the backend named it', async () => {
    // Pinned limitation: there is no id to send. If the backend had the question already, the
    // answer is written and stored in the new conversation, which the sidebar lists.
    const { api, stops } = server();
    const store = make(untilStopped([{ type: 'start', conversationId: null }]), api);

    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().phase).toBe('streaming'));
    store.getState().stop();
    await sending;

    expect(stops).toEqual([]);
    expect(store.getState().messages.at(-1)?.status).toBe('stopped');
  });

  it('reads nothing back after a stop: the answer shows as stopped, as before', async () => {
    const { api, reads } = server();
    const store = make(
      untilStopped([
        { type: 'start', conversationId: '9' },
        { type: 'accepted', conversationId: '9' },
      ]),
      api,
      { conversationId: '9' },
    );
    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().phase).toBe('streaming'));
    store.getState().stop();
    await sending;
    expect(reads).toEqual([]);
  });
});

describe('a conversation whose answer the server is still writing', () => {
  const question = stored('12', 'user');
  const reply = stored('13', 'assistant', 'الإجابة كاملة');

  it('takes the reply once the server is done writing it', async () => {
    const { api } = server(
      { messages: [question], answering: true },
      { messages: [question, reply], answering: false },
    );
    const store = make(nothing, api, { conversationId: '9', messages: [question], answering: true });

    await store.getState().refresh();
    expect(store.getState().answering).toBe(true);
    expect(store.getState().messages).toEqual([question]);

    await store.getState().refresh();
    expect(store.getState().answering).toBe(false);
    expect(store.getState().messages).toEqual([question, reply]);
  });

  it('is done with no reply when the server stored none', async () => {
    const { api } = server({ messages: [question], answering: false });
    const store = make(nothing, api, { conversationId: '9', messages: [question], answering: true });
    await store.getState().refresh();
    expect(store.getState().answering).toBe(false);
    expect(store.getState().messages).toEqual([question]);
  });

  it('keeps waiting through a read that fails', async () => {
    const { api } = server(null);
    const store = make(nothing, api, { conversationId: '9', messages: [question], answering: true });
    await store.getState().refresh();
    expect(store.getState().answering).toBe(true);
  });

  it('is stopped through the server, then read again for what it stored', async () => {
    const partial = stored('13', 'assistant', 'ما كُتب قبل الإيقاف');
    const { api, stops, reads } = server({ messages: [question, partial], answering: false });
    const store = make(nothing, api, { conversationId: '9', messages: [question], answering: true });

    store.getState().stop();
    await vi.waitFor(() => expect(store.getState().answering).toBe(false));

    expect(stops).toEqual(['9']);
    expect(reads).toEqual(['9']);
    expect(store.getState().messages).toEqual([question, partial]);
  });

  it('takes no new question meanwhile, which would have the server stop it', async () => {
    let asked = 0;
    const { api } = server();
    const store = make(
      async function* () {
        asked += 1;
      },
      api,
      { conversationId: '9', messages: [question], answering: true },
    );
    await store.getState().send('سؤال آخر');
    expect(asked).toBe(0);
    expect(store.getState().messages).toEqual([question]);
  });

  it('from a backend that does not say, takes a reply that arrives, as before', async () => {
    const { api } = server({ messages: [question, reply], answering: null });
    const store = make(nothing, api, { conversationId: '9', messages: [question] });
    await store.getState().refresh();
    expect(store.getState().answering).toBeNull();
    expect(store.getState().messages).toEqual([question, reply]);
  });

  it('is never stopped through the server when it did not say it was writing', async () => {
    const { api, stops } = server();
    const store = make(nothing, api, { conversationId: '9', messages: [question] });
    store.getState().stop();
    await Promise.resolve();
    expect(stops).toEqual([]);
  });
});

describe('a live answer whose stream broke before its end', () => {
  const earlier = [stored('10', 'user'), stored('11', 'assistant')];
  const question = stored('12', 'user');
  const reply = stored('13', 'assistant', 'الإجابة كاملة');

  const breaking = (conversationId: string | null, accepted = true): ChatStreamFn =>
    async function* () {
      yield { type: 'start', conversationId };
      if (accepted) yield { type: 'accepted', conversationId: conversationId ?? '81' };
      yield { type: 'delta', text: 'جزء' };
      yield broke(conversationId ?? '81');
    };

  it('waits for the answer the server is still writing, in place of the error', async () => {
    const { api, reads } = server({ messages: [...earlier, question], answering: true });
    const store = make(breaking('9'), api, { conversationId: '9', messages: earlier });

    await store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().answering).toBe(true));

    expect(reads).toEqual(['9']);
    // The server's copy, the stored question last, replaces this phone's.
    expect(store.getState().messages).toEqual([...earlier, question]);
  });

  it('shows what the server stored when it is already done', async () => {
    const { api } = server({ messages: [...earlier, question, reply], answering: false });
    const store = make(breaking('9'), api, { conversationId: '9', messages: earlier });

    await store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().answering).toBe(false));

    expect(store.getState().messages).toEqual([...earlier, question, reply]);
  });

  it('reads a new conversation by the id the stream reported', async () => {
    const { api, reads } = server({ messages: [question], answering: true });
    const store = make(breaking(null), api);
    await store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().answering).toBe(true));
    expect(reads).toEqual(['81']);
  });

  it('keeps the error from an older backend, which stopped the answer with the stream', async () => {
    const { api, reads } = server({ messages: [...earlier, question], answering: null });
    const store = make(breaking('9'), api, { conversationId: '9', messages: earlier });

    await store.getState().send('سؤال');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toEqual(['9']);

    expect(store.getState().answering).toBeNull();
    expect(store.getState().messages.at(-1)).toMatchObject({
      status: 'error',
      errorCode: 'stream_failed',
      content: 'جزء',
    });
  });

  it('reads nothing when it broke before the backend had the question', async () => {
    const { api, reads } = server({ messages: earlier, answering: false });
    const store = make(breaking('9', false), api, { conversationId: '9', messages: earlier });
    await store.getState().send('سؤال');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toEqual([]);
    expect(store.getState().messages.at(-1)?.errorCode).toBe('stream_failed');
  });

  it('reads nothing for a refusal or a failure the backend reported', async () => {
    const { api, reads } = server({ messages: earlier, answering: false });
    const store = make(
      async function* () {
        yield { type: 'start', conversationId: '9' } as ChatStreamEvent;
        yield { type: 'accepted', conversationId: '9' } as ChatStreamEvent;
        yield end('9', { status: 'error', errorCode: 'generation_failed', messageId: null });
      },
      api,
      { conversationId: '9', messages: earlier },
    );
    await store.getState().send('سؤال');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toEqual([]);
  });

  it('tries again while the connection that broke is still down', async () => {
    const { api, reads } = server(null, null, { messages: [...earlier, question], answering: true });
    const store = make(breaking('9'), api, { conversationId: '9', messages: earlier });

    await store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().answering).toBe(true));

    expect(reads).toEqual(['9', '9', '9']);
    expect(store.getState().messages).toEqual([...earlier, question]);
  });

  it('stops trying when the screen goes away', async () => {
    const { api, reads } = server(null);
    const store = make(breaking('9'), api, { conversationId: '9', messages: earlier });

    await store.getState().send('سؤال');
    store.getState().dispose();
    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(reads).toEqual(['9']);
    expect(store.getState().answering).toBeNull();
  });
});
