import { describe, expect, it } from 'vitest';
import type { UserDto } from '@/application/dto/dto';
import { cleanCode } from './code';
import { RESEND_SECONDS, resendAt, resendAtFromParam, secondsLeft } from './countdown';
import { failureOf } from './failure';
import { editableIdentifier } from './identifier';
import {
  afterPhoneRefusal,
  homeFor,
  redirectFor,
  statusFor,
  type AuthStatus,
} from './session-status';
import { isSameRegistration, pendingRegistration } from './signup-flow';

const dto = (overrides: Partial<UserDto> = {}): UserDto => ({
  id: 'u1',
  name: 'منى الشربيني',
  firstName: 'منى',
  initial: 'م',
  email: null,
  phone: '+201012345678',
  pendingPhone: null,
  phoneRequired: false,
  accountKind: 'lawyer',
  barRegistrationNumber: null,
  professionalTitle: null,
  usage: null,
  ...overrides,
});

describe('the phone gate', () => {
  it('puts an account without a confirmed number behind the gate', () => {
    expect(statusFor(dto())).toBe('signedIn');
    expect(statusFor(dto({ phone: null, phoneRequired: true }))).toBe('phoneRequired');
    expect(statusFor(null)).toBe('signedOut');
  });

  it('sends such an account to the gate from every other area', () => {
    expect(redirectFor('app', 'phoneRequired')).toBe('/add-phone');
    expect(redirectFor('public', 'phoneRequired')).toBe('/add-phone');
    expect(homeFor('phoneRequired')).toBe('/add-phone');
    expect(redirectFor('addPhone', 'phoneRequired')).toBeNull();
  });

  it('lets nobody else stay on the gate', () => {
    expect(redirectFor('addPhone', 'signedIn')).toBe('/chat');
    expect(redirectFor('addPhone', 'signedOut')).toBe('/welcome');
    expect(redirectFor('addPhone', 'unavailable')).toBe('/welcome');
    // Still reading the saved session: wait rather than bounce.
    expect(redirectFor('addPhone', 'loading')).toBeNull();
  });

  it('keeps the routing the app had for everyone else', () => {
    const cases: [AuthStatus, string | null, string | null, string][] = [
      ['signedIn', null, '/chat', '/chat'],
      ['signedOut', '/welcome', null, '/welcome'],
      // The app area shows its own retry for these; the public pages stay open.
      ['unavailable', null, null, '/welcome'],
      ['loading', null, null, '/welcome'],
    ];
    for (const [status, app, pub, home] of cases) {
      expect(redirectFor('app', status)).toBe(app);
      expect(redirectFor('public', status)).toBe(pub);
      expect(homeFor(status)).toBe(home);
    }
  });

  it('closes a signed-in session behind the gate when the backend refuses it for want of a phone', () => {
    const next = afterPhoneRefusal({ status: 'signedIn' as AuthStatus, user: dto() });
    expect(next).toEqual({ status: 'phoneRequired', user: dto({ phoneRequired: true }) });
  });

  it('leaves any other session alone when such a refusal arrives', () => {
    for (const status of ['loading', 'signedOut', 'unavailable', 'phoneRequired'] as const) {
      expect(afterPhoneRefusal({ status, user: null })).toBeNull();
    }
  });
});

describe('the resend countdown', () => {
  it('waits out the backend minute between codes', () => {
    expect(RESEND_SECONDS).toBe(60);
    const sent = 1_000_000;
    expect(secondsLeft(resendAt(sent), sent)).toBe(60);
    expect(secondsLeft(resendAt(sent), sent + 15_200)).toBe(45);
    expect(secondsLeft(resendAt(sent), sent + 59_001)).toBe(1);
    expect(secondsLeft(resendAt(sent), sent + 60_000)).toBe(0);
    expect(secondsLeft(resendAt(sent), sent + 90_000)).toBe(0);
  });

  it('has nothing to wait for without a deadline', () => {
    expect(secondsLeft(null, 5)).toBe(0);
    expect(secondsLeft(Number.NaN, 5)).toBe(0);
  });

  it('reads when a code was sent from a route parameter, ignoring nonsense', () => {
    expect(resendAtFromParam('1000000')).toBe(1_060_000);
    expect(resendAtFromParam(undefined)).toBeNull();
    expect(resendAtFromParam('')).toBeNull();
    expect(resendAtFromParam('soon')).toBeNull();
    expect(resendAtFromParam('-5')).toBeNull();
  });
});

describe('the code field', () => {
  it('keeps six Western digits of whatever arrives', () => {
    expect(cleanCode('123456')).toBe('123456');
    expect(cleanCode('١٢٣ ٤٥٦')).toBe('123456');
    expect(cleanCode('123-4567')).toBe('123456');
    expect(cleanCode('code: 98a7')).toBe('987');
  });
});

describe('a number handed between screens', () => {
  it('shows the stored number as it is written in Egypt, and an address as typed', () => {
    expect(editableIdentifier('+201012345678')).toBe('01012345678');
    expect(editableIdentifier(' mona@example.com ')).toBe('mona@example.com');
    expect(editableIdentifier('0101')).toBe('0101');
    expect(editableIdentifier(undefined)).toBe('');
  });
});

describe('sign-up between the form and the code', () => {
  const form = {
    firstName: ' منى ',
    lastName: 'الشربيني',
    contact: '010 1234 5678',
    password: 'Sanadak2026!',
  };
  const registered = pendingRegistration(form, '+201012345678');

  it('remembers the account it registered, with cleaned names', () => {
    expect(registered).toEqual({
      contact: '+201012345678',
      password: 'Sanadak2026!',
      firstName: 'منى',
      lastName: 'الشربيني',
    });
  });

  it('opens the code again for the same details, however the number is spelled', () => {
    expect(isSameRegistration(registered, form)).toBe(true);
    expect(isSameRegistration(registered, { ...form, contact: '+201012345678' })).toBe(true);
  });

  it('registers again when anything changed, or nothing was registered', () => {
    expect(isSameRegistration(null, form)).toBe(false);
    expect(isSameRegistration(registered, { ...form, contact: '01112345678' })).toBe(false);
    expect(isSameRegistration(registered, { ...form, password: 'Other2026!' })).toBe(false);
    expect(isSameRegistration(registered, { ...form, lastName: 'محمد' })).toBe(false);
    expect(isSameRegistration(registered, { ...form, contact: 'nonsense' })).toBe(false);
  });
});

describe('sign-up by email between the form and the code', () => {
  const form = {
    firstName: 'منى',
    lastName: 'الشربيني',
    contact: ' Mona@Example.com ',
    password: 'Sanadak2026!',
  };
  const registered = pendingRegistration(form, 'mona@example.com');

  it('opens the code again for the same address, however it is cased', () => {
    expect(isSameRegistration(registered, form)).toBe(true);
    expect(isSameRegistration(registered, { ...form, contact: 'MONA@example.com' })).toBe(true);
  });

  it('registers again for another address', () => {
    expect(isSameRegistration(registered, { ...form, contact: 'other@example.com' })).toBe(false);
  });
});

describe('form failures', () => {
  it('puts an already-registered number on the phone field', () => {
    expect(failureOf({ kind: 'conflict', code: 'phone_registered' }).fieldErrors).toEqual({
      phone: 'phone_registered',
    });
    expect(failureOf({ kind: 'conflict', code: 'email_registered' }).fieldErrors).toEqual({
      email: 'email_registered',
    });
  });

  it('names wrong credentials by what was signed in with', () => {
    expect(failureOf({ kind: 'unauthenticated' }).formError).toBe('invalid_credentials');
    expect(
      failureOf({ kind: 'unauthenticated' }, 'invalid_credentials_email').formError,
    ).toBe('invalid_credentials_email');
  });
});
