import { EmptyMessageError } from '../errors/domain-error';
import type { Feedback } from '../value-objects/feedback';
import type { Attachment } from './attachment';
import type { Citation } from './citation';
import type { LibraryReference } from './library-reference';
import type { TokenCount } from './usage';

export type MessageRole = 'user' | 'assistant';
export type MessageStatus = 'streaming' | 'complete' | 'stopped' | 'error';

/**
 * One step of an answer being prepared: what it is doing, what it found, and when. Times are
 * whole seconds from the ask, as the backend measured them, so a slow network does not stretch
 * a step.
 */
export interface ProgressStep {
  /** The backend's key for the step (`plan`, `search`, `part`…); several steps may share one. */
  readonly key: string;
  /** What it is doing, in Arabic, as the backend words it. */
  readonly text: string;
  readonly startedS: number;
  /** When the next step began, or the answer was sent. Null while it runs, or if it never ended. */
  readonly endedS: number | null;
  /** What it found, sent as it ended: a line, and short items under it. */
  readonly found: { readonly text: string; readonly items: readonly string[] } | null;
}

/**
 * Steps whose next stage only renames them. A heading being written (`section`) is the same
 * step going on; every other repeated key is a new step (a part's `write`, then the summary's).
 */
const CONTINUED_STEPS: ReadonlySet<string> = new Set(['section']);

/**
 * Anything prepared step by step: an answer as it streams, or a document built in the background
 * and polled. The step functions below work on either.
 */
export interface Progressing {
  readonly steps?: readonly ProgressStep[];
  readonly elapsedS?: number | null;
}

export interface Message {
  readonly id: string;
  readonly role: MessageRole;
  readonly content: string;
  readonly citations: readonly Citation[];
  /** Rulings and books beside the statute articles. */
  readonly references: readonly LibraryReference[];
  readonly attachments: readonly Attachment[];
  readonly status: MessageStatus;
  /** Machine code when status is "error". */
  readonly errorCode: string | null;
  readonly createdAt: Date;
  readonly feedback: Feedback | null;
  /** Caveat the backend attached to an answer, shown beneath it. */
  readonly warning: string | null;
  /** What this answer cost. Null on a question, or on a reply from before usage was recorded. */
  readonly usage: TokenCount | null;
  /**
   * While an answer is prepared and before its first word: the step it is at, in Arabic
   * («جارٍ تحليل وقائع القضية…»). Gone once text arrives or the answer ends.
   */
  readonly stage?: string | null;
  /** Sentences corrected against the articles' text before the answer was sent. */
  readonly corrected?: number;
  /** Every step the answer went through, kept once it is sent. Only on an answer streamed here. */
  readonly steps?: readonly ProgressStep[];
  /** Seconds from the ask to the latest step event; once sent, how long the answer took. */
  readonly elapsedS?: number | null;
}

export function createUserMessage(input: {
  id: string;
  content: string;
  attachments: readonly Attachment[];
  createdAt: Date;
}): Message {
  const content = input.content.trim();
  if (content.length === 0) throw new EmptyMessageError('Message is empty');
  return {
    id: input.id,
    role: 'user',
    content,
    citations: [],
    references: [],
    attachments: input.attachments,
    status: 'complete',
    errorCode: null,
    createdAt: input.createdAt,
    feedback: null,
    warning: null,
    usage: null,
  };
}

export function startAssistantMessage(input: { id: string; createdAt: Date }): Message {
  return {
    id: input.id,
    role: 'assistant',
    content: '',
    citations: [],
    references: [],
    attachments: [],
    status: 'streaming',
    errorCode: null,
    createdAt: input.createdAt,
    feedback: null,
    warning: null,
    usage: null,
  };
}

export function appendToken(message: Message, text: string): Message {
  return { ...message, content: message.content + text, stage: null };
}

/** The step the answer is at, shown until its first word arrives. */
export function withStage(message: Message, stage: string): Message {
  return { ...message, stage };
}

function later(message: Progressing, atS: number): number {
  return Math.max(message.elapsedS ?? 0, atS);
}

/** A step begins at `atS`, and the one running ends there; a renamed one goes on. */
export function withStep<T extends Progressing>(
  message: T,
  step: { key: string; text: string; atS: number },
): T {
  const steps = message.steps ?? [];
  const last = steps.at(-1);
  if (last && last.endedS === null && last.key === step.key && CONTINUED_STEPS.has(step.key)) {
    return {
      ...message,
      steps: [...steps.slice(0, -1), { ...last, text: step.text }],
      elapsedS: later(message, step.atS),
    };
  }
  const closed =
    last && last.endedS === null
      ? [...steps.slice(0, -1), { ...last, endedS: Math.max(last.startedS, step.atS) }]
      : steps;
  return {
    ...message,
    steps: [
      ...closed,
      { key: step.key, text: step.text, startedS: step.atS, endedS: null, found: null },
    ],
    elapsedS: later(message, step.atS),
  };
}

/** What a step found, put under the latest step of that key. One with no such step is dropped. */
export function withFound<T extends Progressing>(
  message: T,
  found: { key: string; text: string; items: readonly string[]; atS: number },
): T {
  const steps = message.steps ?? [];
  let index = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]!.key === found.key) {
      index = i;
      break;
    }
  }
  if (index < 0) return message;
  const step = { ...steps[index]!, found: { text: found.text, items: [...found.items] } };
  return {
    ...message,
    steps: steps.map((s, i) => (i === index ? step : s)),
    elapsedS: later(message, found.atS),
  };
}

/** The answer was sent `seconds` after the ask: the step still running ends there. */
export function withElapsed<T extends Progressing>(message: T, seconds: number): T {
  const steps = message.steps ?? [];
  const last = steps.at(-1);
  return {
    ...message,
    ...(last && last.endedS === null
      ? { steps: [...steps.slice(0, -1), { ...last, endedS: Math.max(last.startedS, seconds) }] }
      : {}),
    elapsedS: seconds,
  };
}

export function withCorrected(message: Message, corrected: number): Message {
  return { ...message, corrected };
}

/** Same article cited twice in one answer collapses to one chip. */
export function addCitation(message: Message, citation: Citation): Message {
  if (message.citations.some((c) => c.reference.equals(citation.reference))) return message;
  return { ...message, citations: [...message.citations, citation] };
}

/** The same ruling or book twice in one answer collapses to one card; a used one wins. */
export function addReference(message: Message, reference: LibraryReference): Message {
  const existing = message.references.find((r) => r.id === reference.id);
  if (!existing) return { ...message, references: [...message.references, reference] };
  if (existing.used || !reference.used) return message;
  return {
    ...message,
    references: message.references.map((r) => (r.id === reference.id ? reference : r)),
  };
}

export function withUsage(message: Message, usage: TokenCount | null): Message {
  return { ...message, usage };
}

export function withWarning(message: Message, warning: string | null): Message {
  return { ...message, warning };
}

/** Swaps the local id for the persisted one once the backend confirms it. */
export function withId(message: Message, id: string): Message {
  return { ...message, id };
}

export function completeMessage(message: Message): Message {
  return { ...message, status: 'complete', errorCode: null, stage: null };
}

export function stopMessage(message: Message): Message {
  return { ...message, status: 'stopped', stage: null };
}

export function failMessage(message: Message, errorCode: string): Message {
  return { ...message, status: 'error', errorCode, stage: null };
}

export function withFeedback(message: Message, feedback: Feedback | null): Message {
  return { ...message, feedback };
}

export function isInFlight(message: Message): boolean {
  return message.status === 'streaming';
}
