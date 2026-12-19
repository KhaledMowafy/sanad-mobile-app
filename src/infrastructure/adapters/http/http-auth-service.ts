import type { AppError } from '@/application/errors';
import type {
  AuthService,
  SessionStore,
  SignUpData,
  SignupMethod,
} from '@/application/ports/auth';
import { err, ok, type Result } from '@/application/result';
import type { User } from '@/domain/entities/user';
import type { EgyptianPhoneNumber } from '@/domain/value-objects/egyptian-phone-number';
import type { Email } from '@/domain/value-objects/email';
import type { Password } from '@/domain/value-objects/password';
import {
  identifierValue,
  type SignInIdentifier,
} from '@/domain/value-objects/sign-in-identifier';
import type { ApiClient } from '@/infrastructure/http/api-client';
import {
  anySchema,
  apiUserSchema,
  authOptionsSchema,
  loginDataSchema,
} from '@/infrastructure/http/api-schemas';
import { toUser } from './mappers';

/** Backend field names to the names the forms use. */
const FORM_FIELD_MAP: Record<string, string> = {
  first_name: 'firstName',
  last_name: 'lastName',
  phone: 'phone',
  email: 'email',
  password: 'password',
  password2: 'passwordConfirm',
  new_password: 'password',
  new_password2: 'passwordConfirm',
};

/**
 * The backend's password validators report English sentences (the client asks for English).
 * Anything unrecognised becomes the generic "invalid".
 */
const PASSWORD_REASONS: readonly (readonly [RegExp, string])[] = [
  [/too common/i, 'password_too_common'],
  [/at least \d+ characters|too short/i, 'password_too_short'],
  [/uppercase/i, 'password_needs_uppercase'],
  [/special character/i, 'password_needs_special'],
];

export function passwordReasonCode(message: string): string {
  return PASSWORD_REASONS.find(([pattern]) => pattern.test(message))?.[1] ?? 'invalid';
}

/** "A user with this phone number already exists." versus "Enter an Egyptian mobile number…". */
export function phoneReasonCode(message: string): string {
  if (/already exists|already (registered|in use|taken)/i.test(message)) return 'phone_registered';
  if (/egyptian mobile|valid|blank|required/i.test(message)) return 'invalid_phone';
  return 'invalid';
}

/** "A user with this email address already exists." versus "Enter a valid email address." */
export function emailReasonCode(message: string): string {
  if (/already exists|already (registered|in use|taken)/i.test(message)) return 'email_registered';
  if (/valid|blank|required/i.test(message)) return 'invalid_email';
  return 'invalid';
}

/** The fields that mean a password mismatch, whichever form sent them. */
const isConfirmField = (field: string) => field === 'passwordConfirm';

export function remapPasswordFormErrors(error: AppError): AppError {
  if (error.kind !== 'validation') return error;
  const fields: Record<string, string> = {};
  for (const [key, code] of Object.entries(error.fields)) {
    fields[FORM_FIELD_MAP[key] ?? key] = code;
  }

  const details: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(error.details ?? {})) {
    const field = FORM_FIELD_MAP[key] ?? key;
    const codes =
      field === 'password'
        ? messages.map(passwordReasonCode)
        : field === 'phone'
          ? messages.map(phoneReasonCode)
          : field === 'email'
            ? messages.map(emailReasonCode)
            : isConfirmField(field)
            ? ['password_mismatch']
            : ['invalid'];
    details[field] = [...new Set([...(details[field] ?? []), ...codes])];
  }
  const firstPasswordCode = details.password?.find((code) => code !== 'invalid');
  if (firstPasswordCode) fields.password = firstPasswordCode;
  const phoneCode = details.phone?.find((code) => code !== 'invalid');
  if (phoneCode) fields.phone = phoneCode;
  const emailCode = details.email?.find((code) => code !== 'invalid');
  if (emailCode) fields.email = emailCode;
  if (details.passwordConfirm) fields.passwordConfirm = 'password_mismatch';

  return {
    kind: 'validation',
    fields,
    ...(Object.keys(details).length > 0 ? { details } : {}),
  };
}

/**
 * A number the backend says belongs to another account becomes a conflict the forms can link
 * from ("sign in instead"); any other phone error stays a field error.
 */
function phoneConflict(error: AppError): AppError {
  const mapped = remapPasswordFormErrors(error);
  if (mapped.kind === 'validation' && mapped.fields.phone === 'phone_registered') {
    return { kind: 'conflict', code: 'phone_registered' };
  }
  return mapped;
}

/** As phoneConflict, for sign-up by email: a taken address links to signing in. */
function contactConflict(error: AppError): AppError {
  const mapped = phoneConflict(error);
  if (mapped.kind === 'validation' && mapped.fields.email === 'email_registered') {
    return { kind: 'conflict', code: 'email_registered' };
  }
  return mapped;
}

/** A wrong, expired or spent code: the backend reports it on `code`, one message for all. */
function codeRejected(error: AppError): AppError | null {
  return error.kind === 'validation' && 'code' in error.fields
    ? { kind: 'validation', fields: { code: 'code_rejected' } }
    : null;
}

/** The body key a number or an email goes under on the routes that accept either. */
function identifierBody(identifier: SignInIdentifier): Record<string, string> {
  return identifier.kind === 'phone'
    ? { phone: identifier.phone.e164 }
    : { email: identifier.email.value };
}

export class HttpAuthService implements AuthService {
  constructor(
    private readonly client: ApiClient,
    private readonly session: SessionStore,
  ) {}

  async signIn(identifier: SignInIdentifier, password: string): Promise<Result<User, AppError>> {
    const login = await this.client.request({
      method: 'POST',
      path: '/auth/login',
      body: { ...identifierBody(identifier), password },
      schema: loginDataSchema,
      auth: false,
    });
    if (!login.ok) return login;

    await this.session.write({
      accessToken: login.value.access,
      refreshToken: login.value.refresh,
    });
    const me = await this.fetchMe();
    if (!me.ok) return me;
    // Either answer saying a number is needed is enough: neither may be skipped past.
    return ok(
      login.value.phone_required === true ? { ...me.value, phoneRequired: true } : me.value,
    );
  }

  async signupMethod(): Promise<Result<SignupMethod, AppError>> {
    const options = await this.client.request({
      path: '/auth/options',
      schema: authOptionsSchema,
      auth: false,
    });
    if (options.ok) return ok(options.value.phone_signup ? 'phone' : 'email');
    // A backend from before the switch has no such route, and signs up by phone only.
    if (options.error.kind === 'not_found') return ok('phone');
    return options;
  }

  async signUp(data: SignUpData): Promise<Result<{ readonly contact: string }, AppError>> {
    // Account kind and bar number are not stored by the backend yet, so they are not sent. One
    // of the number or the email, whichever the backend signs up by: it refuses the other.
    const registered = await this.client.request({
      method: 'POST',
      path: '/auth/register',
      body: {
        first_name: data.firstName,
        last_name: data.lastName,
        ...identifierBody(data.contact),
        password: data.password.value,
        password2: data.password.value,
      },
      schema: apiUserSchema,
      auth: false,
    });
    if (!registered.ok) return err(contactConflict(registered.error));

    // The account cannot sign in until its code is verified, so no session is started.
    const sent = identifierValue(data.contact);
    const stored =
      data.contact.kind === 'phone' ? registered.value.phone : registered.value.email;
    return ok({ contact: stored?.trim() || sent });
  }

  async verifyPhone(phone: EgyptianPhoneNumber, code: string): Promise<Result<void, AppError>> {
    const result = await this.client.request({
      method: 'POST',
      path: '/auth/verify-phone',
      body: { phone: phone.e164, code },
      schema: anySchema,
      auth: false,
    });
    if (result.ok) return ok(undefined);
    return err(codeRejected(result.error) ?? result.error);
  }

  async verifyEmail(email: Email, code: string): Promise<Result<void, AppError>> {
    const result = await this.client.request({
      method: 'POST',
      path: '/auth/verify-email',
      body: { email: email.value, code },
      schema: anySchema,
      auth: false,
    });
    if (result.ok) return ok(undefined);
    return err(codeRejected(result.error) ?? result.error);
  }

  async resendVerification(identifier: SignInIdentifier): Promise<Result<void, AppError>> {
    // The same answer whether or not the account exists. At most one code a minute is sent, and
    // the route is throttled, which arrives as rate_limited.
    const result = await this.client.request({
      method: 'POST',
      path: '/auth/verify-email/resend',
      body: identifierBody(identifier),
      schema: anySchema,
      auth: false,
    });
    return result.ok ? ok(undefined) : result;
  }

  async requestPasswordReset(identifier: SignInIdentifier): Promise<Result<void, AppError>> {
    const result = await this.client.request({
      method: 'POST',
      path: '/auth/password/reset',
      body: identifierBody(identifier),
      schema: anySchema,
      auth: false,
    });
    return result.ok ? ok(undefined) : result;
  }

  async checkResetCode(
    identifier: SignInIdentifier,
    code: string,
  ): Promise<Result<void, AppError>> {
    const result = await this.client.request({
      method: 'POST',
      path: '/auth/password/reset/verify',
      body: { ...identifierBody(identifier), code },
      schema: anySchema,
      auth: false,
    });
    if (result.ok) return ok(undefined);
    return err(codeRejected(result.error) ?? result.error);
  }

  async resetPassword(
    identifier: SignInIdentifier,
    code: string,
    password: Password,
  ): Promise<Result<void, AppError>> {
    // The code was checked by checkResetCode; this spends it.
    const confirmed = await this.client.request({
      method: 'POST',
      path: '/auth/password/reset/confirm',
      body: {
        ...identifierBody(identifier),
        code,
        new_password: password.value,
        new_password2: password.value,
      },
      schema: anySchema,
      auth: false,
    });
    if (confirmed.ok) return ok(undefined);
    // The code can lapse between the two steps; that is the code's error, not the password's.
    return err(codeRejected(confirmed.error) ?? remapPasswordFormErrors(confirmed.error));
  }

  async addPhone(phone: EgyptianPhoneNumber): Promise<Result<void, AppError>> {
    const result = await this.client.request({
      method: 'POST',
      path: '/users/me/phone',
      body: { phone: phone.e164 },
      schema: anySchema,
    });
    return result.ok ? ok(undefined) : err(phoneConflict(result.error));
  }

  async confirmPhone(code: string): Promise<Result<User, AppError>> {
    const result = await this.client.request({
      method: 'POST',
      path: '/users/me/phone/verify',
      body: { code },
      schema: apiUserSchema,
    });
    if (result.ok) return ok(toUser(result.value));
    // Another account can confirm the same number while this code is on its way.
    return err(codeRejected(result.error) ?? phoneConflict(result.error));
  }

  async signOut(): Promise<Result<void, AppError>> {
    const session = await this.session.read();
    if (session?.refreshToken) {
      // Best effort: the local session is cleared whatever the server says.
      await this.client.request({
        method: 'POST',
        path: '/auth/logout',
        body: { refresh: session.refreshToken },
        schema: anySchema,
      });
    }
    await this.session.clear();
    return ok(undefined);
  }

  async deleteAccount(): Promise<Result<void, AppError>> {
    const result = await this.client.request({
      method: 'DELETE',
      path: '/users/me',
      schema: anySchema,
    });
    if (!result.ok) return result;
    await this.session.clear();
    return ok(undefined);
  }

  async currentUser(): Promise<Result<User | null, AppError>> {
    if (!(await this.session.read())) return ok(null);
    // /users/me answers an account that still needs a phone (it says so in phone_required), so
    // a session saved before phones arrives here, not at an error.
    const me = await this.fetchMe();
    if (me.ok) return me;
    // An expired or revoked token is "signed out", not a failure.
    if (me.error.kind === 'unauthenticated') return ok(null);
    return me;
  }

  private async fetchMe(): Promise<Result<User, AppError>> {
    const me = await this.client.request({ path: '/users/me', schema: apiUserSchema });
    return me.ok ? ok(toUser(me.value)) : me;
  }
}
