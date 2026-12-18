import { InvalidPhoneNumberError } from '../errors/domain-error';
import { toWesternDigits } from './digits';

/** Egyptian mobile numbers: operator prefix 10, 11, 12 or 15, then 8 digits. */
const NATIONAL_PATTERN = /^1[0125]\d{8}$/;

/** Spaces, dashes, brackets, dots and the invisible direction marks a paste from Arabic text carries. */
const SEPARATORS = /[\s\-().\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/**
 * An Egyptian mobile number, however it was written: 01012345678, +20 10 1234 5678,
 * 00201012345678 or the same in Arabic-Indic digits are one number. The backend normalises the
 * same spellings to the same `+201XXXXXXXXX`, so what is sent always names the account it found.
 */
export class EgyptianPhoneNumber {
  private constructor(
    /** 10 digits without the leading 0 or country code, e.g. 1012345678 */
    readonly national: string,
  ) {}

  static create(raw: string): EgyptianPhoneNumber {
    let digits = toWesternDigits(raw).replace(SEPARATORS, '');
    if (digits.startsWith('+')) digits = digits.slice(1);
    if (digits.startsWith('0020')) digits = digits.slice(4);
    else if (digits.startsWith('20') && digits.length === 12) digits = digits.slice(2);
    else if (digits.startsWith('0')) digits = digits.slice(1);

    if (!NATIONAL_PATTERN.test(digits)) {
      throw new InvalidPhoneNumberError(`Invalid Egyptian mobile number: ${raw}`);
    }
    return new EgyptianPhoneNumber(digits);
  }

  /** What the backend stores and expects: +201012345678. */
  get e164(): string {
    return `+20${this.national}`;
  }

  /** How people in Egypt write it: 01012345678. */
  get local(): string {
    return `0${this.national}`;
  }
}

/**
 * A stored number (normally `+201XXXXXXXXX`) as people in Egypt write it, 01012345678. Anything
 * that is not an Egyptian mobile is shown exactly as it came.
 *
 * No spaces between the groups on purpose: inside an Arabic sentence, digit groups separated by
 * spaces are laid out right to left ("5678 1234 010"), while one unbroken run of digits always
 * reads left to right.
 */
export function displayPhone(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    return EgyptianPhoneNumber.create(stored).local;
  } catch {
    return stored;
  }
}
