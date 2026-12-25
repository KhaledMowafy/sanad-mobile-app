import { describe, expect, it } from 'vitest';
import type { DraftDto, MessageDto } from '@/application/dto/dto';
import {
  ANSWER_WAIT_MS,
  ANSWERING_POLL_MS,
  GUESSED_POLL_MS,
  answerDeadline,
  answerPollDelay,
  lostConnection,
  pendingAnswer,
  unansweredQuestion,
} from './answer-wait';

const at = '2026-10-15T10:00:00.000Z';

const message = (
  id: string,
  role: 'user' | 'assistant',
  over: Partial<MessageDto> = {},
): MessageDto => ({
  id,
  role,
  content: role === 'user' ? 'سؤال' : 'إجابة',
  citations: [],
  references: [],
  attachments: [],
  status: 'complete',
  errorCode: null,
  createdAt: at,
  feedback: null,
  warning: null,
  usage: null,
  ...over,
});

const memo = (createdAt: string): DraftDto => ({
  id: '31',
  conversationId: '9',
  templateCode: null,
  templateName: null,
  title: null,
  stage: null,
  review: null,
  corrected: 0,
  prompt: 'وقائع',
  status: 'queued',
  error: null,
  warning: null,
  output: null,
  createdAt,
  finishedAt: null,
  steps: [],
  elapsedS: null,
  typicalS: null,
  wizard: false,
  files: [],
  written: false,
});

describe('the question waiting for its reply', () => {
  it('is the last message when it is a stored question', () => {
    const question = message('12', 'user');
    const thread = [message('10', 'user'), message('11', 'assistant'), question];
    expect(unansweredQuestion(thread, [])).toBe(question);
  });

  it('is none once a reply follows it, or while it exists only on this phone', () => {
    expect(unansweredQuestion([message('12', 'user'), message('13', 'assistant')], [])).toBeNull();
    // A question the backend never stored will never be answered there.
    expect(unansweredQuestion([message('local-user-1', 'user')], [])).toBeNull();
    expect(unansweredQuestion([], [])).toBeNull();
  });

  it('is none when a document was asked after it', () => {
    const question = message('12', 'user');
    expect(unansweredQuestion([question], [memo('2026-10-15T10:05:00.000Z')])).toBeNull();
    expect(unansweredQuestion([question], [memo('2026-10-15T09:00:00.000Z')])).toBe(question);
  });
});

describe('what stands in for the missing reply', () => {
  const question = message('12', 'user');

  it('waits whenever the server says it is writing the answer', () => {
    expect(pendingAnswer({ streaming: false, question, answering: true, past: null })).toBe(
      'preparing',
    );
    // Its word stands past the deadline that a guess would keep.
    expect(pendingAnswer({ streaming: false, question, answering: true, past: true })).toBe(
      'preparing',
    );
  });

  it('says no reply was stored once the server is done and none followed', () => {
    const done = { streaming: false, answering: false, past: null };
    expect(pendingAnswer({ ...done, question })).toBe('lost');
    expect(pendingAnswer({ ...done, question: null })).toBeNull();
  });

  it('guesses as before from a backend that does not say', () => {
    expect(pendingAnswer({ streaming: false, question, answering: null, past: false })).toBe(
      'preparing',
    );
    expect(pendingAnswer({ streaming: false, question, answering: null, past: true })).toBe('lost');
    const none = { streaming: false, question: null, answering: null, past: null };
    expect(pendingAnswer(none)).toBeNull();
  });

  it('is nothing while an answer streams here: the stream shows it', () => {
    expect(pendingAnswer({ streaming: true, question, answering: true, past: null })).toBeNull();
    expect(pendingAnswer({ streaming: true, question, answering: null, past: false })).toBeNull();
  });
});

describe('how long a reply is waited for', () => {
  const question = message('12', 'user');

  it('is timed only when the backend does not say', () => {
    expect(answerDeadline(question, null)).toBe(Date.parse(at) + ANSWER_WAIT_MS);
    expect(answerDeadline(question, true)).toBeNull();
    expect(answerDeadline(question, false)).toBeNull();
    expect(answerDeadline(null, null)).toBeNull();
  });

  it('reads again every few seconds while waiting, faster on the server\'s word', () => {
    expect(answerPollDelay('preparing', true)).toBe(ANSWERING_POLL_MS);
    expect(answerPollDelay('preparing', null)).toBe(GUESSED_POLL_MS);
    expect(ANSWERING_POLL_MS).toBe(5000);
  });

  it('stops reading once nothing is awaited', () => {
    expect(answerPollDelay('lost', false)).toBeNull();
    expect(answerPollDelay('lost', null)).toBeNull();
    expect(answerPollDelay(null, null)).toBeNull();
  });
});

describe('an answer that lost its connection', () => {
  it.each(['stream_closed', 'stream_failed', 'network'])('is one that broke off with %s', (code) => {
    const answer = message('local-assistant-1', 'assistant', { status: 'error', errorCode: code });
    expect(lostConnection(answer)).toBe(true);
  });

  it('is not one the server refused or failed, stopped, or finished', () => {
    const answer = (over: Partial<MessageDto>) => message('local-assistant-1', 'assistant', over);
    expect(lostConnection(answer({ status: 'error', errorCode: 'generation_failed' }))).toBe(false);
    expect(lostConnection(answer({ status: 'error', errorCode: 'still_answering' }))).toBe(false);
    expect(lostConnection(answer({ status: 'stopped' }))).toBe(false);
    expect(lostConnection(answer({ status: 'complete' }))).toBe(false);
    expect(lostConnection(undefined)).toBe(false);
  });
});
