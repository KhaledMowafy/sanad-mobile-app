import { toWesternDigits } from '@/domain/value-objects/digits';

/** The six digits the backend texts. */
export const CODE_LENGTH = 6;

/**
 * What the code field keeps of what was typed, pasted or autofilled from the text message: its
 * digits (Arabic-Indic ones made Western), at most six. "Your code is 123 456" becomes 123456.
 */
export function cleanCode(raw: string): string {
  return toWesternDigits(raw).replace(/\D/g, '').slice(0, CODE_LENGTH);
}
