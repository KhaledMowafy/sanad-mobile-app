import { EgyptianPhoneNumber } from '@/domain/value-objects/egyptian-phone-number';

/**
 * What the sign-up screen keeps in memory between the form and the code: the account it just
 * registered, with the password, so the confirmed account can be signed in without asking for it
 * again. Never stored, never put in a route.
 */
export interface PendingRegistration {
  /** As the backend stored it, +201XXXXXXXXX. */
  readonly phone: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
}

export interface SignUpForm {
  readonly phone: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
}

const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim();

function e164(raw: string): string | null {
  try {
    return EgyptianPhoneNumber.create(raw).e164;
  } catch {
    return null;
  }
}

/**
 * Whether the form, sent again after going back from the code, describes the account already
 * registered. Then the code step opens again instead of registering anew: the backend keeps an
 * unconfirmed number for the life of its code, so a second registration would be refused as
 * "already registered".
 */
export function isSameRegistration(
  registered: PendingRegistration | null,
  form: SignUpForm,
): boolean {
  if (!registered) return false;
  return (
    e164(form.phone) === registered.phone &&
    form.password === registered.password &&
    cleanName(form.firstName) === registered.firstName &&
    cleanName(form.lastName) === registered.lastName
  );
}

/** The registration to remember once the backend accepted the form. */
export function pendingRegistration(form: SignUpForm, storedPhone: string): PendingRegistration {
  return {
    phone: storedPhone,
    password: form.password,
    firstName: cleanName(form.firstName),
    lastName: cleanName(form.lastName),
  };
}
