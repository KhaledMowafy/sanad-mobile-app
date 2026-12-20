/**
 * Where unexpected failures are reported so they can be fixed. Reports carry no personal data:
 * never put a message, a name, a phone number or a document in `context`.
 */
export interface ErrorReporter {
  /** A failure the app recovered from or showed an error for. */
  recordError(error: unknown, context?: string): void;
  /** A breadcrumb that appears with the next report. */
  log(message: string): void;
}
