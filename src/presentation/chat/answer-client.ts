import type { MessageDto } from '@/application/dto/dto';
import { loadUseCases } from './backend';

/** A conversation as the server has it now. */
export interface ServerConversation {
  readonly messages: MessageDto[];
  /** Whether it is still writing the answer to the last question; null when it does not say. */
  readonly answering: boolean | null;
}

/** The answer the server writes for a conversation, apart from any stream that carries it. */
export interface AnswerApi {
  /** The conversation as the server has it now, or null when it could not be read. */
  read(conversationId: string): Promise<ServerConversation | null>;
  /**
   * Asks the server to stop the answer it is writing. Never fails: a stop that does not arrive
   * leaves the answer to finish and be stored, and an older backend, which has no such route,
   * stopped the answer when its stream closed.
   */
  stop(conversationId: string): Promise<void>;
}

export const answerApi: AnswerApi = {
  async read(conversationId) {
    try {
      const result = await (await loadUseCases()).getConversation.execute(conversationId);
      if (!result.ok) return null;
      return { messages: result.value.messages, answering: result.value.answering };
    } catch {
      // Callers poll and retry; a read that throws is one that could not be made.
      return null;
    }
  },

  async stop(conversationId) {
    try {
      await (await loadUseCases()).stopAnswer.execute(conversationId);
    } catch {
      // Ignored, as a refusal is.
    }
  },
};
