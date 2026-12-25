import { describe, expect, it } from 'vitest';
import { citation, conversation, message, user } from '@/test-support/builders';
import {
  FakeAuthService,
  FakeChatGateway,
  FakeConversationRepository,
  FakeLegalTextRepository,
  FixedClock,
} from '@/test-support/fakes';
import type { AppError } from '../errors';
import { err, mapResult, ok } from '../result';
import { GetArticle, SubmitFeedback } from './articles-and-feedback';
import {
  AddPhone,
  CheckResetCode,
  ConfirmPhone,
  ConfirmSignUp,
  GetCurrentUser,
  GetSignupMethod,
  RequestPasswordReset,
  ResendVerification,
  ResetPassword,
  SignIn,
  SignOut,
  SignUp,
  VerifyAccount,
  type SignUpInput,
} from './auth';
import {
  DeleteConversation,
  ExportConversation,
  GetConversation,
  ListConversations,
  RenameConversation,
  SearchConversations,
} from './conversations';

const clock = new FixedClock(new Date('2026-10-15T10:00:00Z'));

describe('Result helpers', () => {
  it('maps ok values and leaves errors alone', () => {
    expect(mapResult(ok(2), (n) => n * 2)).toEqual({ ok: true, value: 4 });
    const failure = err({ kind: 'network' } as const);
    expect(mapResult(failure, () => 1)).toBe(failure);
  });
});

describe('conversation use cases', () => {
  const today = conversation({
    id: 'c1',
    title: 'فسخ عقد شقة',
    updatedAt: new Date('2026-10-15T08:00:00Z'),
    messages: [message({ id: 'q', content: 'ما الخيارات؟' })],
  });
  const older = conversation({
    id: 'c2',
    title: 'نفقة الصغار',
    updatedAt: new Date('2026-10-01T08:00:00Z'),
  });
  const repo = () => new FakeConversationRepository([older, today]);

  it('lists grouped by recency', async () => {
    const result = await new ListConversations(repo(), clock).execute();
    expect(result).toMatchObject({
      ok: true,
      value: [
        { bucket: 'today', items: [{ id: 'c1', title: 'فسخ عقد شقة' }] },
        { bucket: 'older', items: [{ id: 'c2' }] },
      ],
    });
  });

  it('passes list failures through', async () => {
    const r = repo();
    r.failWith = { kind: 'network' };
    expect(await new ListConversations(r, clock).execute()).toEqual({
      ok: false,
      error: { kind: 'network' },
    });
    expect(await new SearchConversations(r, clock).execute('x')).toEqual({
      ok: false,
      error: { kind: 'network' },
    });
  });

  it('searches with a trimmed query and falls back to the list when blank', async () => {
    const r = repo();
    const search = new SearchConversations(r, clock);
    const hit = await search.execute('  نفقة ');
    expect(r.searched).toEqual(['نفقة']);
    expect(hit).toMatchObject({ ok: true, value: [{ bucket: 'older' }] });

    const all = await search.execute('   ');
    expect(r.searched).toEqual(['نفقة']);
    expect(all.ok && all.value.flatMap((g) => g.items)).toHaveLength(2);
  });

  it('honours the configured time zone', async () => {
    const edge = conversation({ id: 'e', updatedAt: new Date('2026-10-14T22:30:00Z') });
    const r = new FakeConversationRepository([edge]);
    const utc = await new ListConversations(r, clock, 'UTC').execute();
    const cairo = await new ListConversations(r, clock).execute();
    expect(utc.ok && utc.value[0]?.bucket).toBe('yesterday');
    expect(cairo.ok && cairo.value[0]?.bucket).toBe('today');
  });

  it('gets one conversation as a DTO', async () => {
    const result = await new GetConversation(repo()).execute('c1');
    expect(result).toMatchObject({
      ok: true,
      value: { id: 'c1', messages: [{ id: 'q', createdAt: '2026-10-15T10:00:00.000Z' }] },
    });
    expect(await new GetConversation(repo()).execute('missing')).toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
    expect(await new GetConversation(repo()).execute('  ')).toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
  });

  it('says whether the last answer is still being written, and null when the backend does not', async () => {
    const writing = conversation({ id: 'w', answering: true });
    const done = conversation({ id: 'd', answering: false });
    const r = new FakeConversationRepository([writing, done]);
    const read = async (id: string) => {
      const result = await new GetConversation(r).execute(id);
      return result.ok ? result.value.answering : 'failed';
    };
    expect(await read('w')).toBe(true);
    expect(await read('d')).toBe(false);
    // `today` comes from a backend that does not say: unknown, not "no".
    expect(await new GetConversation(repo()).execute('c1')).toMatchObject({
      ok: true,
      value: { answering: null },
    });
  });

  it('renames with validation', async () => {
    const r = repo();
    const useCase = new RenameConversation(r);
    expect(await useCase.execute({ id: 'c1', title: '  عنوان   جديد ' })).toEqual({
      ok: true,
      value: { title: 'عنوان جديد' },
    });
    expect(r.renamed).toEqual([{ id: 'c1', title: 'عنوان جديد' }]);

    expect(await useCase.execute({ id: 'c1', title: '  ' })).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { title: 'invalid_conversation_title' } },
    });
    expect(await useCase.execute({ id: '', title: 'x' })).toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
    expect(r.renamed).toHaveLength(1);

    r.failWith = { kind: 'forbidden' };
    expect(await useCase.execute({ id: 'c1', title: 'x' })).toEqual({
      ok: false,
      error: { kind: 'forbidden' },
    });
  });

  it('deletes', async () => {
    const r = repo();
    expect(await new DeleteConversation(r).execute('c1')).toEqual({ ok: true, value: undefined });
    expect(r.removed).toEqual(['c1']);
    expect(await new DeleteConversation(r).execute(' ')).toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
  });

  it('exports text with a safe filename', async () => {
    const withCitation = conversation({
      id: 'c3',
      title: 'عقد: بيع/إيجار?',
      messages: [
        message({ id: 'a', role: 'assistant', content: 'نعم', citations: [citation('147')] }),
      ],
    });
    const useCase = new ExportConversation(new FakeConversationRepository([withCitation]));
    const result = await useCase.execute({ id: 'c3', locale: 'ar' });
    expect(result).toMatchObject({ ok: true, value: { filename: 'عقد بيعإيجار.txt' } });
    expect(result.ok && result.value.text).toContain('م. 147');

    expect(await useCase.execute({ id: 'nope', locale: 'ar' })).toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
    expect(await useCase.execute({ id: '', locale: 'ar' })).toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
  });

  it('falls back to a generic filename', async () => {
    const odd = conversation({ id: 'c4', title: '???' });
    const result = await new ExportConversation(new FakeConversationRepository([odd])).execute({
      id: 'c4',
      locale: 'en',
    });
    expect(result).toMatchObject({ ok: true, value: { filename: 'conversation.txt' } });
  });
});

describe('articles and feedback', () => {
  const article = {
    reference: citation('157').reference,
    text: 'في العقود الملزمة للجانبين',
    status: 'in_force' as const,
    bookLabel: 'الكتاب الأول',
  };

  it('loads an article by reference', async () => {
    const useCase = new GetArticle(new FakeLegalTextRepository([article]));
    expect(
      await useCase.execute({
        lawName: 'القانون المدني',
        lawNumber: 131,
        lawYear: 1948,
        article: '١٥٧',
      }),
    ).toEqual({
      ok: true,
      value: {
        lawName: 'القانون المدني',
        lawNumber: 131,
        lawYear: 1948,
        article: '157',
        status: 'in_force',
        text: 'في العقود الملزمة للجانبين',
        bookLabel: 'الكتاب الأول',
      },
    });
  });

  it('validates the reference and reports unknown articles', async () => {
    const useCase = new GetArticle(new FakeLegalTextRepository([article]));
    expect(
      await useCase.execute({ lawName: '', lawNumber: null, lawYear: null, article: '1' }),
    ).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { article: 'invalid_article_reference' } },
    });
    expect(
      await useCase.execute({
        lawName: 'القانون المدني',
        lawNumber: 131,
        lawYear: 1948,
        article: '999',
      }),
    ).toEqual({ ok: false, error: { kind: 'not_found' } });
  });

  it('forwards feedback to the gateway', async () => {
    const gateway = new FakeChatGateway();
    const result = await new SubmitFeedback(gateway).execute({
      conversationId: 'c1',
      messageId: 'm1',
      feedback: 'up',
    });
    expect(result).toEqual({ ok: true, value: undefined });
    expect(gateway.feedback).toEqual([{ conversationId: 'c1', messageId: 'm1', feedback: 'up' }]);
  });
});

describe('sign-in use case', () => {
  it('signs in by mobile number, however it is written', async () => {
    for (const raw of ['01012345678', ' +20 10 1234 5678 ', '٠١٠١٢٣٤٥٦٧٨', '00201012345678']) {
      const auth = new FakeAuthService(ok(user()));
      const result = await new SignIn(auth).execute({ identifier: raw, password: 'x' });
      expect(result.ok).toBe(true);
      expect(auth.signInCalls).toEqual([
        { identifier: '+201012345678', kind: 'phone', password: 'x' },
      ]);
    }
  });

  it('signs an older account in by email when the identifier has an @', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new SignIn(auth).execute({
      identifier: ' Mona@Example.com ',
      password: 'x',
    });
    expect(auth.signInCalls).toEqual([
      { identifier: 'mona@example.com', kind: 'email', password: 'x' },
    ]);
    expect(result).toMatchObject({
      ok: true,
      value: { id: 'u1', firstName: 'منى', initial: 'م', professionalTitle: 'محامية بالنقض' },
    });
  });

  it('carries phone_required through to the screens', async () => {
    const auth = new FakeAuthService(ok(user({ phone: null, phoneRequired: true })));
    const result = await new SignIn(auth).execute({ identifier: 'a@b.co', password: 'x' });
    expect(result).toMatchObject({ ok: true, value: { phone: null, phoneRequired: true } });
  });

  it('does not apply sign-up password rules at sign-in', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new SignIn(auth).execute({ identifier: '01012345678', password: 'old' });
    expect(result.ok).toBe(true);
  });

  it('reports the field by the kind of identifier typed, before calling the backend', async () => {
    const auth = new FakeAuthService(err({ kind: 'unauthenticated' }));
    const code = async (identifier: string) => {
      const r = await new SignIn(auth).execute({ identifier, password: '' });
      return !r.ok && r.error.kind === 'validation' ? r.error.fields : null;
    };
    expect(await code('')).toEqual({
      identifier: 'identifier_required',
      password: 'password_required',
    });
    expect(await code('0101')).toEqual({
      identifier: 'invalid_phone',
      password: 'password_required',
    });
    expect(await code('mona@')).toEqual({
      identifier: 'invalid_email',
      password: 'password_required',
    });
    expect(auth.signInCalls).toHaveLength(0);

    const rejected = await new SignIn(auth).execute({ identifier: '01012345678', password: 'x' });
    expect(rejected).toEqual({ ok: false, error: { kind: 'unauthenticated' } });
  });
});

describe('sign-up use cases', () => {
  const validSignUp: SignUpInput = {
    firstName: '  منى ',
    lastName: ' محمد   الشربيني ',
    method: 'phone',
    contact: '010 1234 5678',
    password: 'Sanadak2026!',
    passwordConfirm: 'Sanadak2026!',
    acceptedTerms: true,
  };

  it('registers by phone with cleaned names and returns the number the code went to', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new SignUp(auth).execute(validSignUp);
    expect(result).toEqual({ ok: true, value: { contact: '+201012345678' } });
    const call = auth.signUpCalls[0];
    expect(call?.firstName).toBe('منى');
    expect(call?.lastName).toBe('محمد الشربيني');
    expect(call?.contact).toMatchObject({ kind: 'phone' });
    expect(call?.contact.kind === 'phone' && call.contact.phone.e164).toBe('+201012345678');
    expect(call?.password.value).toBe('Sanadak2026!');
    expect(call).toMatchObject({ accountKind: null, barRegistrationNumber: null });
    // Phone only: there is no email in what is sent.
    expect(call).not.toHaveProperty('email');
  });

  it('returns the number as the backend stored it', async () => {
    const auth = new FakeAuthService(ok(user()));
    auth.signUpResult = ok({ contact: '+201112345678' });
    const result = await new SignUp(auth).execute({ ...validSignUp, contact: '01112345678' });
    expect(result).toEqual({ ok: true, value: { contact: '+201112345678' } });
  });

  it('still validates and passes the optional fields when they are given', async () => {
    const auth = new FakeAuthService(ok(user()));
    await new SignUp(auth).execute({
      ...validSignUp,
      accountKind: 'lawyer',
      barRegistrationNumber: '12345',
    });
    const call = auth.signUpCalls[0];
    expect(call?.accountKind).toBe('lawyer');
    expect(call?.barRegistrationNumber?.value).toBe('12345');
  });

  it('treats a blank bar number as absent', async () => {
    const auth = new FakeAuthService(ok(user()));
    await new SignUp(auth).execute({ ...validSignUp, barRegistrationNumber: '   ' });
    expect(auth.signUpCalls[0]).toMatchObject({ barRegistrationNumber: null });
  });

  it('reports every invalid field at once', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new SignUp(auth).execute({
      firstName: '  ',
      lastName: '',
      accountKind: 'individual',
      method: 'phone',
      contact: '123',
      barRegistrationNumber: 'abc',
      password: 'short',
      passwordConfirm: 'short',
      acceptedTerms: false,
    });
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'validation',
        fields: {
          firstName: 'first_name_required',
          lastName: 'last_name_required',
          phone: 'invalid_phone',
          password: 'password_too_short',
          barRegistrationNumber: 'invalid_bar_number',
          acceptedTerms: 'terms_required',
        },
      },
    });
    expect(auth.signUpCalls).toHaveLength(0);
  });

  it('requires a phone and a matching confirmation', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new SignUp(auth).execute({
      ...validSignUp,
      contact: '',
      passwordConfirm: 'Sanadak2026?',
    });
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'validation',
        fields: { phone: 'invalid_phone', passwordConfirm: 'password_mismatch' },
      },
    });
    expect(auth.signUpCalls).toHaveLength(0);
  });

  it('registers by email when the backend signs up by email, and returns the address', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new SignUp(auth).execute({
      ...validSignUp,
      method: 'email',
      contact: ' Mona@Example.com ',
    });
    expect(result).toEqual({ ok: true, value: { contact: 'mona@example.com' } });
    expect(auth.signUpCalls[0]?.contact).toMatchObject({ kind: 'email' });
  });

  it('reports a bad email on the email field, and a number is not an email', async () => {
    const auth = new FakeAuthService(ok(user()));
    for (const contact of ['', 'mona@', '01012345678']) {
      const result = await new SignUp(auth).execute({ ...validSignUp, method: 'email', contact });
      expect(result).toEqual({
        ok: false,
        error: { kind: 'validation', fields: { email: 'invalid_email' } },
      });
    }
    expect(auth.signUpCalls).toHaveLength(0);
  });

  it('asks the backend how it signs people up', async () => {
    const auth = new FakeAuthService(ok(user()));
    auth.method = ok('email');
    expect(await new GetSignupMethod(auth).execute()).toEqual({ ok: true, value: 'email' });
  });

  it('surfaces an already-registered number from the backend', async () => {
    const conflict: AppError = { kind: 'conflict', code: 'phone_registered' };
    const auth = new FakeAuthService(ok(user()));
    auth.signUpResult = err(conflict);
    expect(await new SignUp(auth).execute(validSignUp)).toEqual({ ok: false, error: conflict });
  });

  it('reports each password rule that fails, one at a time', async () => {
    const auth = new FakeAuthService(ok(user()));
    const code = async (password: string) => {
      const result = await new SignUp(auth).execute({
        ...validSignUp,
        password,
        passwordConfirm: password,
      });
      return !result.ok && result.error.kind === 'validation' ? result.error.fields.password : null;
    };
    expect(await code('Ab1!')).toBe('password_too_short');
    expect(await code('sanadak2026!')).toBe('password_needs_uppercase');
    expect(await code('Sanadak2026')).toBe('password_needs_special');
    expect(await code('Sanadak2026!')).toBeNull();
  });

  it('confirms the number, then signs in with it and the password just chosen', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new ConfirmSignUp(auth).execute({
      contact: '+201012345678',
      code: ' ١٢٣ ٤٥٦ ',
      password: 'Sanadak2026!',
    });
    expect(auth.verifyPhoneCalls).toEqual([{ phone: '+201012345678', code: '123456' }]);
    expect(auth.signInCalls).toEqual([
      { identifier: '+201012345678', kind: 'phone', password: 'Sanadak2026!' },
    ]);
    expect(result).toMatchObject({ ok: true, value: { signedIn: true, user: { id: 'u1' } } });
  });

  it('confirms an email by its emailed code, then signs in with the email', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new ConfirmSignUp(auth).execute({
      contact: 'mona@example.com',
      code: '654321',
      password: 'Sanadak2026!',
    });
    expect(auth.verifyEmailCalls).toEqual([{ email: 'mona@example.com', code: '654321' }]);
    expect(auth.verifyPhoneCalls).toHaveLength(0);
    expect(auth.signInCalls).toEqual([
      { identifier: 'mona@example.com', kind: 'email', password: 'Sanadak2026!' },
    ]);
    expect(result).toMatchObject({ ok: true, value: { signedIn: true } });
  });

  it('does not sign in when the code is refused', async () => {
    const auth = new FakeAuthService(ok(user()));
    auth.verifyResult = err({ kind: 'validation', fields: { code: 'code_rejected' } });
    const result = await new ConfirmSignUp(auth).execute({
      contact: '+201012345678',
      code: '000000',
      password: 'Sanadak2026!',
    });
    expect(result).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { code: 'code_rejected' } },
    });
    expect(auth.signInCalls).toHaveLength(0);
  });

  it('reports a confirmed account whose automatic sign-in failed, so the screen can hand over', async () => {
    const auth = new FakeAuthService(err({ kind: 'rate_limited' }));
    const result = await new ConfirmSignUp(auth).execute({
      contact: '+201012345678',
      code: '123456',
      password: 'Sanadak2026!',
    });
    expect(result).toEqual({
      ok: true,
      value: { signedIn: false, reason: { kind: 'rate_limited' } },
    });
  });

  it('rejects a malformed code before calling the backend', async () => {
    const auth = new FakeAuthService(ok(user()));
    for (const code of ['', '12345', '1234567', 'abcdef']) {
      const result = await new ConfirmSignUp(auth).execute({
        contact: '01012345678',
        code,
        password: 'x',
      });
      expect(result).toEqual({
        ok: false,
        error: { kind: 'validation', fields: { code: 'invalid_verification_code' } },
      });
    }
    expect(auth.verifyPhoneCalls).toHaveLength(0);
  });
});

describe('account verification use cases', () => {
  it('verifies a number with its code, and an older account by email', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(
      await new VerifyAccount(auth).execute({ identifier: '01012345678', code: '123 456' }),
    ).toEqual({ ok: true, value: undefined });
    expect(
      await new VerifyAccount(auth).execute({ identifier: 'Mona@Example.com', code: '654321' }),
    ).toEqual({ ok: true, value: undefined });
    expect(auth.verifyPhoneCalls).toEqual([{ phone: '+201012345678', code: '123456' }]);
    expect(auth.verifyEmailCalls).toEqual([{ email: 'mona@example.com', code: '654321' }]);
  });

  it('validates both fields before calling the backend', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new VerifyAccount(auth).execute({ identifier: '', code: '12' });
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'validation',
        fields: { identifier: 'identifier_required', code: 'invalid_verification_code' },
      },
    });
    expect(auth.verifyPhoneCalls).toHaveLength(0);
    expect(auth.verifyEmailCalls).toHaveLength(0);
  });

  it('passes a rejected code through', async () => {
    const auth = new FakeAuthService(ok(user()));
    auth.verifyResult = err({ kind: 'validation', fields: { code: 'code_rejected' } });
    const result = await new VerifyAccount(auth).execute({
      identifier: '01012345678',
      code: '123456',
    });
    expect(result).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { code: 'code_rejected' } },
    });
  });

  it('resends a code to a number or an address, and validates it', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(await new ResendVerification(auth).execute({ identifier: '+20 10 1234 5678' })).toEqual({
      ok: true,
      value: undefined,
    });
    await new ResendVerification(auth).execute({ identifier: ' A@B.co ' });
    expect(auth.resendCalls).toEqual(['+201012345678', 'a@b.co']);
    expect(await new ResendVerification(auth).execute({ identifier: '0101' })).toMatchObject({
      ok: false,
      error: { kind: 'validation', fields: { identifier: 'invalid_phone' } },
    });
  });
});

describe('password reset use cases', () => {
  it('requests a reset for a normalised number or address', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(await new RequestPasswordReset(auth).execute({ identifier: '01012345678' })).toEqual({
      ok: true,
      value: { identifier: '+201012345678' },
    });
    expect(
      await new RequestPasswordReset(auth).execute({ identifier: ' Mona@Example.com ' }),
    ).toEqual({ ok: true, value: { identifier: 'mona@example.com' } });
    expect(auth.resetRequests).toEqual(['+201012345678', 'mona@example.com']);
    expect(await new RequestPasswordReset(auth).execute({ identifier: 'nope' })).toMatchObject({
      ok: false,
      error: { kind: 'validation', fields: { identifier: 'invalid_phone' } },
    });
  });

  it('checks the code before the new password is asked for', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(
      await new CheckResetCode(auth).execute({ identifier: '+201012345678', code: '123 456' }),
    ).toEqual({ ok: true, value: undefined });
    expect(auth.resetChecks).toEqual([{ identifier: '+201012345678', code: '123456' }]);

    auth.resetCheckResult = err({ kind: 'validation', fields: { code: 'code_rejected' } });
    expect(
      await new CheckResetCode(auth).execute({ identifier: '+201012345678', code: '000000' }),
    ).toEqual({ ok: false, error: { kind: 'validation', fields: { code: 'code_rejected' } } });

    expect(await new CheckResetCode(auth).execute({ identifier: '', code: '1' })).toEqual({
      ok: false,
      error: {
        kind: 'validation',
        fields: { identifier: 'identifier_required', code: 'invalid_verification_code' },
      },
    });
    expect(auth.resetChecks).toHaveLength(2);
  });

  it('resets a password with a code and a confirmed password that meets the rules', async () => {
    const auth = new FakeAuthService(ok(user()));
    const result = await new ResetPassword(auth).execute({
      identifier: '01012345678',
      code: '123 456',
      password: 'Sanadak2026!',
      passwordConfirm: 'Sanadak2026!',
    });
    expect(result).toEqual({ ok: true, value: undefined });
    expect(auth.resetCalls).toEqual([
      { identifier: '+201012345678', code: '123456', password: 'Sanadak2026!' },
    ]);
  });

  it('reports every invalid reset field and does not call the backend', async () => {
    const auth = new FakeAuthService(ok(user()));
    const weak = await new ResetPassword(auth).execute({
      identifier: 'bad@',
      code: '12',
      password: 'weak',
      passwordConfirm: 'weak',
    });
    expect(weak).toEqual({
      ok: false,
      error: {
        kind: 'validation',
        fields: {
          identifier: 'invalid_email',
          code: 'invalid_verification_code',
          password: 'password_too_short',
        },
      },
    });
    const mismatch = await new ResetPassword(auth).execute({
      identifier: '01012345678',
      code: '123456',
      password: 'Sanadak2026!',
      passwordConfirm: 'Sanadak2025!',
    });
    expect(mismatch).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { passwordConfirm: 'password_mismatch' } },
    });
    expect(auth.resetCalls).toHaveLength(0);
  });
});

describe('adding a required phone number', () => {
  it('texts a code to a normalised number', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(await new AddPhone(auth).execute({ phone: '٠١١٤٥٥٢٧٦٥٠' })).toEqual({
      ok: true,
      value: { phone: '+201145527650' },
    });
    expect(auth.addPhoneCalls).toEqual(['+201145527650']);
  });

  it('refuses a number that is not an Egyptian mobile without calling the backend', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(await new AddPhone(auth).execute({ phone: '0223456789' })).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { phone: 'invalid_phone' } },
    });
    expect(auth.addPhoneCalls).toHaveLength(0);
  });

  it('passes a number taken by another account through', async () => {
    const auth = new FakeAuthService(ok(user()));
    auth.addPhoneResult = err({ kind: 'conflict', code: 'phone_registered' });
    expect(await new AddPhone(auth).execute({ phone: '01012345678' })).toEqual({
      ok: false,
      error: { kind: 'conflict', code: 'phone_registered' },
    });
  });

  it('confirms the code and returns the account, no longer needing a phone', async () => {
    const auth = new FakeAuthService(ok(user()));
    auth.confirmPhoneResult = ok(user({ phone: '+201145527650', phoneRequired: false }));
    const result = await new ConfirmPhone(auth).execute({ code: '١٢٣٤٥٦' });
    expect(auth.confirmPhoneCalls).toEqual(['123456']);
    expect(result).toMatchObject({
      ok: true,
      value: { phone: '+201145527650', phoneRequired: false },
    });
  });

  it('validates the code and passes a rejected one through', async () => {
    const auth = new FakeAuthService(ok(user()));
    expect(await new ConfirmPhone(auth).execute({ code: '12' })).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { code: 'invalid_verification_code' } },
    });
    expect(auth.confirmPhoneCalls).toHaveLength(0);
    auth.confirmPhoneResult = err({ kind: 'validation', fields: { code: 'code_rejected' } });
    expect(await new ConfirmPhone(auth).execute({ code: '123456' })).toEqual({
      ok: false,
      error: { kind: 'validation', fields: { code: 'code_rejected' } },
    });
  });
});

describe('session use cases', () => {
  it('signs out', async () => {
    const auth = new FakeAuthService(ok(user()));
    await new SignOut(auth).execute();
    expect(auth.signedOut).toBe(1);
  });

  it('returns the current user, null, or an error', async () => {
    const withUser = new FakeAuthService(ok(user()), ok(user()));
    expect(await new GetCurrentUser(withUser).execute()).toMatchObject({
      ok: true,
      value: { id: 'u1', phoneRequired: false },
    });
    expect(await new GetCurrentUser(new FakeAuthService(ok(user()))).execute()).toEqual({
      ok: true,
      value: null,
    });
    const failing = new FakeAuthService(ok(user()), err({ kind: 'network' }));
    expect(await new GetCurrentUser(failing).execute()).toEqual({
      ok: false,
      error: { kind: 'network' },
    });
  });

  it('returns a saved session from before phones as a user who must add one', async () => {
    const older = new FakeAuthService(
      ok(user()),
      ok(user({ phone: null, pendingPhone: null, phoneRequired: true })),
    );
    expect(await new GetCurrentUser(older).execute()).toMatchObject({
      ok: true,
      value: { phone: null, phoneRequired: true },
    });
  });
});
