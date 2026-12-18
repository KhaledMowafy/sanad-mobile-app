import { IdentifierRequiredError } from '../errors/domain-error';
import { EgyptianPhoneNumber } from './egyptian-phone-number';
import { Email } from './email';

/**
 * Who is signing in: a mobile number, or an email for an account made before sign-in moved to
 * the phone. Those older accounts have nothing else to sign in with until they add a number.
 */
export type SignInIdentifier =
  | { readonly kind: 'phone'; readonly phone: EgyptianPhoneNumber }
  | { readonly kind: 'email'; readonly email: Email };

/** The rule the sign-in field follows: anything with an @ is an email, everything else a number. */
export function looksLikeEmail(raw: string): boolean {
  return raw.includes('@');
}

/**
 * Reads what was typed into the one sign-in field. Throws the error of the kind it looks like, so
 * "name@" reports an invalid email and "0101" an invalid number.
 */
export function parseSignInIdentifier(raw: string): SignInIdentifier {
  const value = raw.trim();
  if (value.length === 0) throw new IdentifierRequiredError('Enter a mobile number or an email');
  return looksLikeEmail(value)
    ? { kind: 'email', email: Email.create(value) }
    : { kind: 'phone', phone: EgyptianPhoneNumber.create(value) };
}

/** The normalised value: +201XXXXXXXXX for a number, the lowercased address for an email. */
export function identifierValue(identifier: SignInIdentifier): string {
  return identifier.kind === 'phone' ? identifier.phone.e164 : identifier.email.value;
}
