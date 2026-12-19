import type { AccountKind } from '@/domain/entities/user';
import { BarRegistrationNumber } from '@/domain/value-objects/bar-registration-number';
import { EgyptianPhoneNumber } from '@/domain/value-objects/egyptian-phone-number';
import { Email } from '@/domain/value-objects/email';
import { Password } from '@/domain/value-objects/password';
import {
  identifierValue,
  parseSignInIdentifier,
  type SignInIdentifier,
} from '@/domain/value-objects/sign-in-identifier';
import { VerificationCode } from '@/domain/value-objects/verification-code';
import { FieldValidator, type AppError } from '../errors';
import type { UserDto } from '../dto/dto';
import { toUserDto } from '../dto/mappers';
import type { AuthService, SignupMethod } from '../ports/auth';
import { err, ok, type Result } from '../result';

/** A name as the backend will keep it: runs of spaces collapsed, ends trimmed. */
const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim();

export class SignIn {
  constructor(private readonly auth: AuthService) {}

  /**
   * `identifier` is the one sign-in field: a mobile number, or an email (anything with an @) for
   * an account from before phones.
   */
  async execute(input: { identifier: string; password: string }): Promise<Result<UserDto, AppError>> {
    const validator = new FieldValidator();
    const identifier = validator.run('identifier', () => parseSignInIdentifier(input.identifier));
    // Existing passwords are not re-validated against the sign-up rules.
    if (input.password.length === 0) validator.fail('password', 'password_required');
    if (!identifier || validator.hasErrors) return err(validator.toError());

    const result = await this.auth.signIn(identifier, input.password);
    return result.ok ? ok(toUserDto(result.value)) : result;
  }
}

/** Asks the backend whether sign-up is by phone or by email. */
export class GetSignupMethod {
  constructor(private readonly auth: AuthService) {}

  execute(): Promise<Result<SignupMethod, AppError>> {
    return this.auth.signupMethod();
  }
}

export interface SignUpInput {
  readonly firstName: string;
  readonly lastName: string;
  /** Which `contact` is: the backend's answer from GetSignupMethod. */
  readonly method: SignupMethod;
  /** A mobile number or an email, by `method`; reported on the field of that name. */
  readonly contact: string;
  readonly password: string;
  readonly passwordConfirm: string;
  readonly acceptedTerms: boolean;
  /** Not stored by the backend yet. Validated only when provided. */
  readonly accountKind?: AccountKind | undefined;
  readonly barRegistrationNumber?: string | null | undefined;
}

export interface RegistrationDto {
  /**
   * Where the code went, as the backend stored it: +201XXXXXXXXX, or the lowercased address.
   * ConfirmSignUp takes it back.
   */
  readonly contact: string;
}

export class SignUp {
  constructor(private readonly auth: AuthService) {}

  async execute(input: SignUpInput): Promise<Result<RegistrationDto, AppError>> {
    const validator = new FieldValidator();

    const firstName = cleanName(input.firstName);
    if (firstName.length === 0) validator.fail('firstName', 'first_name_required');
    const lastName = cleanName(input.lastName);
    if (lastName.length === 0) validator.fail('lastName', 'last_name_required');

    const contact: SignInIdentifier | undefined =
      input.method === 'phone'
        ? validator.run('phone', () => ({
            kind: 'phone' as const,
            phone: EgyptianPhoneNumber.create(input.contact),
          }))
        : validator.run('email', () => ({
            kind: 'email' as const,
            email: Email.create(input.contact),
          }));
    const password = validator.run('password', () => Password.create(input.password));
    if (password && input.passwordConfirm !== input.password) {
      validator.fail('passwordConfirm', 'password_mismatch');
    }

    const barRaw = input.barRegistrationNumber?.trim() ?? '';
    const bar =
      barRaw.length === 0
        ? null
        : (validator.run('barRegistrationNumber', () => BarRegistrationNumber.create(barRaw)) ??
          null);

    if (!input.acceptedTerms) validator.fail('acceptedTerms', 'terms_required');
    if (validator.hasErrors || !contact || !password) return err(validator.toError());

    const result = await this.auth.signUp({
      firstName,
      lastName,
      contact,
      password,
      accountKind: input.accountKind ?? null,
      barRegistrationNumber: bar,
    });
    return result.ok ? ok({ contact: result.value.contact }) : result;
  }
}

/**
 * How finishing a sign-up went once the code was accepted. The account is confirmed either way;
 * `signedIn: false` means the automatic sign-in did not go through (a throttle, a dropped
 * connection), so the person signs in by hand.
 */
export type SignUpConfirmationDto =
  | { readonly signedIn: true; readonly user: UserDto }
  | { readonly signedIn: false; readonly reason: AppError };

/**
 * The last step of sign-up: the code confirms the number or the email it was sent to, then the
 * account signs in with it and the password just chosen. The password is held by the caller
 * only for this.
 */
export class ConfirmSignUp {
  constructor(private readonly auth: AuthService) {}

  async execute(input: {
    /** RegistrationDto.contact: the number or the address the code went to. */
    contact: string;
    code: string;
    password: string;
  }): Promise<Result<SignUpConfirmationDto, AppError>> {
    const validator = new FieldValidator();
    const contact = validator.run('identifier', () => parseSignInIdentifier(input.contact));
    const code = validator.run('code', () => VerificationCode.create(input.code));
    if (!contact || !code) return err(validator.toError());

    const verified =
      contact.kind === 'phone'
        ? await this.auth.verifyPhone(contact.phone, code.value)
        : await this.auth.verifyEmail(contact.email, code.value);
    if (!verified.ok) return verified;

    const signedIn = await this.auth.signIn(contact, input.password);
    return ok(
      signedIn.ok
        ? { signedIn: true, user: toUserDto(signedIn.value) }
        : { signedIn: false, reason: signedIn.error },
    );
  }
}

/**
 * Confirms an account that never finished sign-up, found again at sign-in: by its number, or by
 * its email for one registered before phones.
 */
export class VerifyAccount {
  constructor(private readonly auth: AuthService) {}

  async execute(input: { identifier: string; code: string }): Promise<Result<void, AppError>> {
    const validator = new FieldValidator();
    const identifier = validator.run('identifier', () => parseSignInIdentifier(input.identifier));
    const code = validator.run('code', () => VerificationCode.create(input.code));
    if (!identifier || !code) return err(validator.toError());
    return identifier.kind === 'phone'
      ? this.auth.verifyPhone(identifier.phone, code.value)
      : this.auth.verifyEmail(identifier.email, code.value);
  }
}

export class ResendVerification {
  constructor(private readonly auth: AuthService) {}

  async execute(input: { identifier: string }): Promise<Result<void, AppError>> {
    const validator = new FieldValidator();
    const identifier = validator.run('identifier', () => parseSignInIdentifier(input.identifier));
    if (!identifier) return err(validator.toError());
    return this.auth.resendVerification(identifier);
  }
}

export interface ResetRequestDto {
  /** The normalised number or address the code went to, for the next step. */
  readonly identifier: string;
}

export class RequestPasswordReset {
  constructor(private readonly auth: AuthService) {}

  async execute(input: { identifier: string }): Promise<Result<ResetRequestDto, AppError>> {
    const validator = new FieldValidator();
    const identifier = validator.run('identifier', () => parseSignInIdentifier(input.identifier));
    if (!identifier) return err(validator.toError());

    const result = await this.auth.requestPasswordReset(identifier);
    return result.ok ? ok({ identifier: identifierValue(identifier) }) : result;
  }
}

function resetFields(input: { identifier: string; code: string }): {
  validator: FieldValidator;
  identifier: SignInIdentifier | undefined;
  code: VerificationCode | undefined;
} {
  const validator = new FieldValidator();
  const identifier = validator.run('identifier', () => parseSignInIdentifier(input.identifier));
  const code = validator.run('code', () => VerificationCode.create(input.code));
  return { validator, identifier, code };
}

/** Step two of a reset: the code is checked, not spent, before the new password is asked for. */
export class CheckResetCode {
  constructor(private readonly auth: AuthService) {}

  async execute(input: { identifier: string; code: string }): Promise<Result<void, AppError>> {
    const { validator, identifier, code } = resetFields(input);
    if (!identifier || !code) return err(validator.toError());
    return this.auth.checkResetCode(identifier, code.value);
  }
}

/** Step three of a reset: the new password, with the code that was checked. */
export class ResetPassword {
  constructor(private readonly auth: AuthService) {}

  async execute(input: {
    identifier: string;
    code: string;
    password: string;
    passwordConfirm: string;
  }): Promise<Result<void, AppError>> {
    const { validator, identifier, code } = resetFields(input);
    const password = validator.run('password', () => Password.create(input.password));
    if (password && input.passwordConfirm !== input.password) {
      validator.fail('passwordConfirm', 'password_mismatch');
    }
    if (validator.hasErrors || !identifier || !code || !password) return err(validator.toError());

    return this.auth.resetPassword(identifier, code.value, password);
  }
}

export interface AddedPhoneDto {
  /** The number the code was texted to, +201XXXXXXXXX. */
  readonly phone: string;
}

/**
 * For an account without a confirmed number: texts a code to the number given. Nothing else in
 * the app works for such an account until `ConfirmPhone` succeeds.
 */
export class AddPhone {
  constructor(private readonly auth: AuthService) {}

  async execute(input: { phone: string }): Promise<Result<AddedPhoneDto, AppError>> {
    const validator = new FieldValidator();
    const phone = validator.run('phone', () => EgyptianPhoneNumber.create(input.phone));
    if (!phone) return err(validator.toError());

    const result = await this.auth.addPhone(phone);
    return result.ok ? ok({ phone: phone.e164 }) : result;
  }
}

export class ConfirmPhone {
  constructor(private readonly auth: AuthService) {}

  async execute(input: { code: string }): Promise<Result<UserDto, AppError>> {
    const validator = new FieldValidator();
    const code = validator.run('code', () => VerificationCode.create(input.code));
    if (!code) return err(validator.toError());

    const result = await this.auth.confirmPhone(code.value);
    return result.ok ? ok(toUserDto(result.value)) : result;
  }
}

export class SignOut {
  constructor(private readonly auth: AuthService) {}

  execute(): Promise<Result<void, AppError>> {
    return this.auth.signOut();
  }
}

export class DeleteAccount {
  constructor(private readonly auth: AuthService) {}

  execute(): Promise<Result<void, AppError>> {
    return this.auth.deleteAccount();
  }
}

export class GetCurrentUser {
  constructor(private readonly auth: AuthService) {}

  async execute(): Promise<Result<UserDto | null, AppError>> {
    const result = await this.auth.currentUser();
    if (!result.ok) return result;
    return ok(result.value ? toUserDto(result.value) : null);
  }
}
