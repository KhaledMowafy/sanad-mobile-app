import { describe, expect, it, vi } from 'vitest';
import type { DraftDto, MessageDto } from '@/application/dto/dto';
import type { DraftApi } from './draft-client';
import { createChatStore } from './chat-store';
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

const draft = (status: DraftDto['status']): DraftDto => ({
  id: '31',
  conversationId: '9',
  templateCode: null,
  templateName: null,
  title: null,
  stage: null,
  review: null,
  corrected: 0,
  prompt: 'وقائع',
  status,
  error: null,
  warning: null,
  output: null,
  createdAt: '2026-10-15T10:00:00.000Z',
  finishedAt: null,
  steps: [],
  elapsedS: 12,
  typicalS: 300,
  wizard: false,
  files: [],
  written: false,
});

const stored = (id: string, role: 'user' | 'assistant'): MessageDto => ({
  id,
  role,
  content: role === 'user' ? 'سؤال' : 'إجابة',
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

/** A promise and the function that settles it, for a step to wait on. */
function gate<T = void>() {
  let open!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (open = resolve));
  return { promise, open };
}

const make = (stream: ChatStreamFn, draftApi?: DraftApi, conversationId: string | null = null) => {
  const created = vi.fn();
  const settled = vi.fn();
  const store = createChatStore({
    conversationId,
    messages: [],
    locale: 'ar',
    stream,
    ...(draftApi ? { draftApi } : {}),
    onConversationCreated: created,
    onSettled: settled,
    draftPollMs: 5,
  });
  return { store, created, settled };
};

describe('chat store, a conversation reaching the sidebar', () => {
  it('lists a new conversation as soon as the backend has the question', async () => {
    const answer = gate();
    const { store, created, settled } = make(async function* () {
      yield { type: 'start', conversationId: null };
      yield { type: 'accepted', conversationId: '77' };
      await answer.promise;
      yield end('77');
    });

    const sending = store.getState().send('ما عقوبة التزوير؟');
    // Minutes before the answer ends, the conversation has its address and is in the list.
    await vi.waitFor(() => expect(created).toHaveBeenCalledWith('77'));
    expect(settled).toHaveBeenCalledTimes(1);
    expect(store.getState().conversationId).toBe('77');
    expect(store.getState().phase).toBe('streaming');

    answer.open();
    await sending;
    expect(created).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledTimes(2);
  });

  it('leaves the address of the page now open alone when an answer ends after leaving', async () => {
    const answer = gate();
    const { store, created, settled } = make(async function* () {
      yield { type: 'start', conversationId: null };
      await answer.promise;
      yield end('77');
    });

    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().phase).toBe('streaming'));
    // Another conversation was opened meanwhile: this view is gone.
    store.getState().dispose();
    answer.open();
    await sending;

    // Moving the address now would show the open conversation under this one's.
    expect(created).not.toHaveBeenCalled();
    // The sidebar still learns that this conversation was answered.
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('lists a document request taken after leaving the page', async () => {
    const reply = gate<{ ok: true; conversationId: string; draft: DraftDto }>();
    const api: DraftApi = {
      create: vi.fn(() => reply.promise),
      get: vi.fn(async () => draft('generating')),
      list: vi.fn(),
    };
    const stream = vi.fn((_r: unknown) => (async function* () {})());
    const { store, created, settled } = make(stream, api);

    const sending = store.getState().send('وقائع', { mode: { kind: 'memo' } });
    await vi.waitFor(() => expect(api.create).toHaveBeenCalled());
    store.getState().dispose();
    reply.open({ ok: true, conversationId: '9', draft: draft('queued') });
    await sending;

    expect(settled).toHaveBeenCalledTimes(1);
    expect(created).not.toHaveBeenCalled();
    expect(store.getState().drafts).toEqual([]);
  });
});

describe('chat store, draft times', () => {
  it('stamps each draft with when it arrived here, so its running step can be timed', async () => {
    const api: DraftApi = {
      create: vi.fn(async () => ({
        ok: true as const,
        conversationId: '9',
        draft: draft('queued'),
      })),
      get: vi.fn(async () => ({ ...draft('generating'), elapsedS: 20 })),
      list: vi.fn(),
    };
    const stream = vi.fn((_r: unknown) => (async function* () {})());
    const { store } = make(stream, api);
    const before = Date.now();

    await store.getState().send('وقائع', { mode: { kind: 'memo' } });
    expect(store.getState().drafts[0]?.elapsedAt).toBeGreaterThanOrEqual(before);

    await vi.waitFor(() => expect(store.getState().drafts[0]?.elapsedS).toBe(20));
    expect(store.getState().drafts[0]?.elapsedAt).toBeGreaterThanOrEqual(before);
    store.getState().dispose();
  });
});

describe('chat store, an answer finished elsewhere', () => {
  const idle = vi.fn((_r: unknown) => (async function* () {})());

  it('takes the stored answer when the server has more than is shown', () => {
    const { store } = make(idle, undefined, '9');
    store.getState().adoptMessages([stored('1', 'user')]);
    store.getState().adoptMessages([stored('1', 'user'), stored('2', 'assistant')]);
    expect(store.getState().messages.map((m) => m.id)).toEqual(['1', '2']);
  });

  it('never drops a message made here and not yet stored', async () => {
    const { store } = make(
      vi.fn((_r: unknown) =>
        (async function* (): AsyncGenerator<ChatStreamEvent> {
          yield end('9');
        })(),
      ),
      undefined,
      '9',
    );
    await store.getState().send('سؤال');
    const shown = store.getState().messages.map((m) => m.id);
    store
      .getState()
      .adoptMessages([stored('1', 'user'), stored('2', 'assistant'), stored('3', 'user')]);
    expect(store.getState().messages.map((m) => m.id)).toEqual(shown);
  });

  it('takes nothing while an answer is on its way here', async () => {
    const answer = gate();
    const { store } = make(
      async function* () {
        await answer.promise;
        yield end('9');
      },
      undefined,
      '9',
    );
    const sending = store.getState().send('سؤال');
    await vi.waitFor(() => expect(store.getState().phase).toBe('streaming'));
    store
      .getState()
      .adoptMessages([stored('1', 'user'), stored('2', 'assistant'), stored('3', 'user')]);
    expect(store.getState().messages).toHaveLength(2);
    answer.open();
    await sending;
  });
});
