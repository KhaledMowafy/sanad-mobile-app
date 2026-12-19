import {
  identifierValue,
  parseSignInIdentifier,
} from '@/domain/value-objects/sign-in-identifier';

/**
 * What the sign-up screen keeps in memory between the form and the code: the account it just
 * registered, with the password, so the confirmed account can be signed in without asking for it
 * again. Never stored, never put in a route.
 */
export interface PendingRegistration {
  /** Where the code went, as the backend stored it: +201XXXXXXXXX, or the lowercased address. */
  readonly contact: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
}

export interface SignUpForm {
  /** The mobile number or the email typed into the form, whichever sign-up is by. */
  readonly contact: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
}

const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim();

/** The number or address as the backend keeps it, or null for something that is neither. */
function normalised(raw: string): string | null {
  try {
    return identifierValue(parseSignInIdentifier(raw));
  } catch {
    return null;
  }
}

/**
 * Whether the form, sent again after going back from the code, describes the account already
 * registered. Then the code step opens again instead of registering anew: the backend keeps an
 * unconfirmed number or address for the life of its code, so a second registration would be
 * refused as "already registered".
 */
export function isSameRegistration(
  registered: PendingRegistration | null,
  form: SignUpForm,
): boolean {
  if (!registered) return false;
  return (
    normalised(form.contact) === registered.contact &&
    form.password === registered.password &&
    cleanName(form.firstName) === registered.firstName &&
    cleanName(form.lastName) === registered.lastName
  );
}

/** The registration to remember once the backend accepted the form. */
export function pendingRegistration(form: SignUpForm, storedContact: string): PendingRegistration {
  return {
    contact: storedContact,
    password: form.password,
    firstName: cleanName(form.firstName),
    lastName: cleanName(form.lastName),
  };
}
