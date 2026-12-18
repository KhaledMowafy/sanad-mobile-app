import { displayPhone } from '@/domain/value-objects/egyptian-phone-number';
import { looksLikeEmail } from '@/domain/value-objects/sign-in-identifier';

/**
 * A number or an address handed from one screen to the next (as the backend spells it,
 * +201XXXXXXXXX), as the next screen's field shows it: 01012345678.
 */
export function editableIdentifier(raw: string | undefined): string {
  if (!raw) return '';
  return looksLikeEmail(raw) ? raw.trim() : (displayPhone(raw.trim()) ?? raw);
}
