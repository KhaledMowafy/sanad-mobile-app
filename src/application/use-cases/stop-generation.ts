import type { AppError } from '../errors';
import type { ChatGateway } from '../ports/chat-gateway';
import type { Result } from '../result';

export interface Abortable {
  abort(): void;
}

/**
 * Closes the in-flight answer's stream. StreamAnswer then emits the message with status
 * "stopped". The backend goes on writing the answer all the same: StopAnswer stops that.
 */
export class StopGeneration {
  execute(controller: Abortable): void {
    controller.abort();
  }
}

/**
 * Stops the answer the backend is writing in a conversation; true when one was. It stops within
 * seconds and stores what it had written. An older backend has no such route and answers 404,
 * which callers ignore: it stopped the answer when the stream closed.
 */
export class StopAnswer {
  constructor(private readonly gateway: ChatGateway) {}

  execute(conversationId: string): Promise<Result<boolean, AppError>> {
    return this.gateway.stopAnswer(conversationId);
  }
}
