import type { DraftDto, MessageDto } from '@/application/dto/dto';
import { STREAM_CLOSED_ERROR, STREAM_FAILED_ERROR } from '@/application/use-cases/stream-answer';

/**
 * How long a question without a stored answer may still be getting one, from a backend that does
 * not say whether it is. The longest case answer is a few minutes; past this, none is coming.
 */
export const ANSWER_WAIT_MS = 15 * 60 * 1000;
/** How often the conversation is read again while the server says it is writing the answer. */
export const ANSWERING_POLL_MS = 5000;
/** How often it is read again from a backend that does not say, on the guess that it is. */
export const GUESSED_POLL_MS = 8000;

/** In place of the reply to the last question: one on its way, or none coming. */
export type PendingAnswer = 'preparing' | 'lost' | null;

/**
 * The last question, when it is stored and nothing on screen answers it: no reply after it, and
 * no document asked after it.
 */
export function unansweredQuestion(
  messages: readonly MessageDto[],
  drafts: readonly DraftDto[],
): MessageDto | null {
  const last = messages.at(-1);
  return last?.role === 'user' &&
    /^\d+$/.test(last.id) &&
    !drafts.some((draft) => draft.createdAt > last.createdAt)
    ? last
    : null;
}

/**
 * When a reply to `question` stops being expected (ms), for a backend that does not say whether it
 * is writing one. Null when there is nothing to time: no question waits, or the backend says.
 */
export function answerDeadline(
  question: MessageDto | null,
  answering: boolean | null,
): number | null {
  return question && answering === null ? Date.parse(question.createdAt) + ANSWER_WAIT_MS : null;
}

/**
 * What stands in for the reply to the last question while nothing streams here. The server's
 * word decides when it gives it: it is writing an answer (asked from a screen since left, over a
 * stream that broke, from an app since closed), or it is not and no reply was stored. Without it,
 * a stored question with no reply is guessed to be getting one until `past` its deadline.
 */
export function pendingAnswer(input: {
  readonly streaming: boolean;
  readonly question: MessageDto | null;
  readonly answering: boolean | null;
  readonly past: boolean | null;
}): PendingAnswer {
  if (input.streaming) return null;
  if (input.answering === true) return 'preparing';
  if (!input.question) return null;
  if (input.answering === false) return 'lost';
  return input.past === null ? null : input.past ? 'lost' : 'preparing';
}

/** How often to read the conversation again while its reply is awaited; null when it is not. */
export function answerPollDelay(
  pending: PendingAnswer,
  answering: boolean | null,
): number | null {
  if (pending !== 'preparing') return null;
  return answering === true ? ANSWERING_POLL_MS : GUESSED_POLL_MS;
}

/**
 * Whether an answer streamed here lost its connection rather than ending. The server may have
 * more of it than this phone, or still be writing it; a refusal or a failure it reported is its
 * own last word.
 */
export function lostConnection(message: MessageDto | undefined): boolean {
  return (
    message?.role === 'assistant' &&
    message.status === 'error' &&
    (message.errorCode === STREAM_CLOSED_ERROR ||
      message.errorCode === STREAM_FAILED_ERROR ||
      message.errorCode === 'network')
  );
}
