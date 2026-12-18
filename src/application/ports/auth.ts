import type { User, AccountKind } from '@/domain/entities/user';
import type { BarRegistrationNumber } from '@/domain/value-objects/bar-registration-number';
import type { Email } from '@/domain/value-objects/email';
import type { EgyptianPhoneNumber } from '@/domain/value-objects/egyptian-phone-number';
import type { Password } from '@/domain/value-objects/password';
import type { SignInIdentifier } from '@/domain/value-objects/sign-in-identifier';
import type { AppError } from '../errors';
import type { Result } from '../result';

/** A new account. The mobile number is the account; no email is asked for. */
export interface SignUpData {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: EgyptianPhoneNumber;
  readonly password: Password;
  /** Collected by the product but not stored by the backend yet, so the form does not ask. */
  readonly accountKind: AccountKind | null;
  readonly barRegistrationNumber: BarRegistrationNumber | null;
}

export interface AuthService {
  /**
   * Signs in by mobile number, or by email for an account from before phones. The user that comes
   * back says, in `phoneRequired`, whether a number must be added before anything else works.
   */
  signIn(identifier: SignInIdentifier, password: string): Promise<Result<User, AppError>>;
  /**
   * Creates the account and has the backend text a code to the number. It cannot sign in until
   * the code comes back. Resolves to the number as the backend stored it.
   */
  signUp(data: SignUpData): Promise<Result<{ readonly phone: string }, AppError>>;
  /** Confirms a new account's number with the code texted to it. Does not sign in. */
  verifyPhone(phone: EgyptianPhoneNumber, code: string): Promise<Result<void, AppError>>;
  /** Confirms an older, email-registered account that was never verified. */
  verifyEmail(email: Email, code: string): Promise<Result<void, AppError>>;
  /** A new code by SMS (or email, for an older account). The backend answers alike either way. */
  resendVerification(identifier: SignInIdentifier): Promise<Result<void, AppError>>;
  /** Texts (or emails) a reset code. The backend answers 200 whether or not the account exists. */
  requestPasswordReset(identifier: SignInIdentifier): Promise<Result<void, AppError>>;
  /** Checks a reset code without spending it, before the new password is asked for. */
  checkResetCode(identifier: SignInIdentifier, code: string): Promise<Result<void, AppError>>;
  /** Spends the reset code and sets the new password. Every session is signed out. */
  resetPassword(
    identifier: SignInIdentifier,
    code: string,
    password: Password,
  ): Promise<Result<void, AppError>>;
  /**
   * For the signed-in account: texts a code to a number it is adding. The number waits as
   * `pendingPhone` until `confirmPhone`.
   */
  addPhone(phone: EgyptianPhoneNumber): Promise<Result<void, AppError>>;
  /** Confirms the pending number with its code. Resolves to the account as it now stands. */
  confirmPhone(code: string): Promise<Result<User, AppError>>;
  signOut(): Promise<Result<void, AppError>>;
  /** Deletes the signed-in account for good, then ends the local session. */
  deleteAccount(): Promise<Result<void, AppError>>;
  /** Null when there is no valid session. Not an error. */
  currentUser(): Promise<Result<User | null, AppError>>;
}

export interface Session {
  readonly accessToken: string;
  readonly refreshToken: string | null;
}

/** Server-side storage of the session between requests (httpOnly cookies in the web app). */
export interface SessionStore {
  read(): Promise<Session | null>;
  write(session: Session): Promise<void>;
  clear(): Promise<void>;
}
