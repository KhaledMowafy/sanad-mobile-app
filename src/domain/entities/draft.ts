import type { Attachment } from './attachment';
import { withElapsed, withFound, withStep, type ProgressStep } from './message';

export type DraftStatus = 'queued' | 'reading' | 'generating' | 'done' | 'failed';

/** A defence memo built in the background from a conversation's facts and files. */
export interface Draft {
  readonly id: string;
  readonly conversationId: string | null;
  /** The template it was asked with, or null for a defence memo. */
  readonly templateCode: string | null;
  /** The template's Arabic name. */
  readonly templateName: string | null;
  /**
   * The paper's own name, «عقد مقاولة», for one the person described in words («عقد آخر»,
   * «صحيفة دعوى», «أخرى»). The card shows it rather than the template's name.
   */
  readonly title: string | null;
  /** While it is being written: the step it is at, in Arabic. */
  readonly stage: string | null;
  /** What the review found and the revision changed, as Markdown, on a described paper. */
  readonly review: string | null;
  /** Citations corrected against the articles' text before the document was produced. */
  readonly corrected: number;
  /** What the person typed. It is not a chat message, so the draft carries it. */
  readonly prompt: string;
  readonly status: DraftStatus;
  /** Why it failed, when it did. */
  readonly error: string | null;
  /** Unverified article numbers, or a note that part could not be written. */
  readonly warning: string | null;
  /** The memo text. Only the detail view has it. */
  readonly output: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
  /** Every step it went through, with what each found, kept once it ends. */
  readonly steps: readonly ProgressStep[];
  /** Seconds from the request to now, as the backend counts them; once ended, its whole time. */
  readonly elapsedS: number | null;
  /** While it runs: how long drafts like it took lately, or null when too few have finished. */
  readonly typicalS: number | null;
  /**
   * Queued by the contract wizard at its last answer. Its request is those answers, already in
   * the conversation as messages, so it is not shown again as the request.
   */
  readonly wizard: boolean;
  /** The conversation's files it was asked with: a long paste travels as one. */
  readonly files: readonly Attachment[];
  /**
   * Whether there is a text. A draft can end done with none, the reason in `warning`; the list
   * carries no `output`, so this is how a card tells the two apart.
   */
  readonly written: boolean;
}

export function isDraftSettled(draft: Pick<Draft, 'status'>): boolean {
  return draft.status === 'done' || draft.status === 'failed';
}

/**
 * Ended without a document: failed, or done with nothing written. The backend files a model that
 * failed, a window that filled or a refusal as done with an empty text and the reason as its
 * warning, so it reads as a failure, not as a document.
 */
export function isDraftUnwritten(draft: Pick<Draft, 'status' | 'written'>): boolean {
  return draft.status === 'failed' || (draft.status === 'done' && !draft.written);
}

/** One step event as the backend keeps it on the draft, in the chat stream's own shape. */
export interface DraftEvent {
  readonly type: 'stage' | 'result';
  readonly key: string;
  readonly text: string;
  readonly items: readonly string[];
  /** Seconds from the request. */
  readonly atS: number;
}

/**
 * The steps a draft's events describe, folded as an answer's stream is. Once the draft has ended,
 * the step still open ends with it, at `elapsedS`.
 */
export function draftSteps(
  events: readonly DraftEvent[],
  ended: boolean,
  elapsedS: number | null,
): { steps: readonly ProgressStep[]; elapsedS: number | null } {
  let progress: { steps?: readonly ProgressStep[]; elapsedS?: number | null } = {};
  for (const event of events) {
    progress =
      event.type === 'stage'
        ? withStep(progress, { key: event.key, text: event.text, atS: event.atS })
        : withFound(progress, {
            key: event.key,
            text: event.text,
            items: event.items,
            atS: event.atS,
          });
  }
  if (ended && elapsedS != null) progress = withElapsed(progress, elapsedS);
  return {
    steps: progress.steps ?? [],
    elapsedS: elapsedS ?? progress.elapsedS ?? null,
  };
}
