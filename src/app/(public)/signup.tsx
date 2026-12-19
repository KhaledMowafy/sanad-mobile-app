import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AuthFrame } from '@/components/auth/auth-frame';
import { CodeField } from '@/components/auth/code-field';
import { PasswordRules } from '@/components/auth/password-rules';
import { PhoneField } from '@/components/auth/phone-field';
import { ResendCode } from '@/components/auth/resend-code';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { RichText } from '@/components/ui/rich-text';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { displayPhone } from '@/domain/value-objects/egyptian-phone-number';
import { looksLikeEmail } from '@/domain/value-objects/sign-in-identifier';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { resendAt } from '@/presentation/auth/countdown';
import { failureOf, type FormFailure } from '@/presentation/auth/failure';
import {
  isSameRegistration,
  pendingRegistration,
  type PendingRegistration,
} from '@/presentation/auth/signup-flow';
import { useAuth } from '@/stores/auth-store';
import { useSignupMethod } from '@/stores/signup-method-store';
import { useTheme } from '@/theme/theme';

/**
 * Sign-up in two steps on one screen: the form (names, mobile number or email, password), then
 * the code sent to it. Which of the two the form asks for is the backend's answer: by email
 * until SMS can be sent, by phone after. The account then signs in by itself with what it
 * signed up with and the password just chosen. The password stays in this screen's memory only,
 * between the two steps.
 */
export default function SignUp() {
  const t = useT('auth.signUp');
  const code_ = useT('auth.code');
  const errors = useT('auth.errors');
  const fields = useT('auth.fields');
  const router = useRouter();
  const setUser = useAuth((s) => s.setUser);
  const { colors } = useTheme();
  const { method, ready } = useSignupMethod();
  const byEmail = method === 'email';

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  // The number or the address, whichever sign-up is by.
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [accepted, setAccepted] = useState(false);

  const [registered, setRegistered] = useState<PendingRegistration | null>(null);
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState('');
  const [nextCodeAt, setNextCodeAt] = useState<number | null>(null);
  const [resent, setResent] = useState(false);
  const [sending, setSending] = useState(false);

  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FormFailure | null>(null);

  const message = (key: string | undefined) =>
    key ? (errors.has(key) ? errors(key) : errors('invalid')) : undefined;

  /** The first password problem the backend named, else the generic one. */
  const passwordError = (): string | undefined => {
    if (!failure) return undefined;
    const specific = failure.details.password?.find((reason) => reason !== 'invalid');
    return message(specific ?? failure.fieldErrors.password);
  };

  const submitForm = async () => {
    if (busy) return;
    setFailure(null);
    const form = { firstName, lastName, contact, password };
    // Back from the code with nothing changed: the account exists, so ask for its code again.
    if (isSameRegistration(registered, form)) {
      setStep('code');
      return;
    }

    setBusy(true);
    const result = await getContainer().useCases.signUp.execute({
      ...form,
      method,
      passwordConfirm,
      acceptedTerms: accepted,
    });
    setBusy(false);
    if (!result.ok) return setFailure(failureOf(result.error));

    setRegistered(pendingRegistration(form, result.value.contact));
    setNextCodeAt(resendAt(Date.now()));
    setCode('');
    setResent(false);
    setStep('code');
  };

  const submitCode = async () => {
    if (busy || !registered) return;
    setBusy(true);
    setFailure(null);
    setResent(false);
    const result = await getContainer().useCases.confirmSignUp.execute({
      contact: registered.contact,
      code,
      password: registered.password,
    });
    setBusy(false);
    if (!result.ok) return setFailure(failureOf(result.error));

    const confirmed = registered.contact;
    // The password is no longer needed by anything.
    setRegistered(null);
    setPassword('');
    setPasswordConfirm('');
    if (result.value.signedIn) {
      // Signed in: the public layout moves on to the conversations.
      setUser(result.value.user);
      return;
    }
    // Confirmed, but the automatic sign-in did not go through: sign in by hand.
    router.replace({ pathname: '/signin', params: { verified: '1', identifier: confirmed } });
  };

  const resend = async () => {
    if (sending || !registered) return;
    setSending(true);
    setFailure(null);
    setResent(false);
    const result = await getContainer().useCases.resendVerification.execute({
      identifier: registered.contact,
    });
    setSending(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    setResent(true);
    setNextCodeAt(resendAt(Date.now()));
  };

  if (step === 'code' && registered) {
    const emailed = looksLikeEmail(registered.contact);
    return (
      <AuthFrame
        title={emailed ? t('codeTitleEmail') : t('codeTitle')}
        subtitle={
          emailed
            ? code_('sentToEmail', { email: registered.contact })
            : code_('sentTo', { phone: displayPhone(registered.contact) ?? registered.contact })
        }
      >
        {resent ? <Banner tone="success">{code_('resent')}</Banner> : null}
        {failure?.formError ? (
          <Banner tone="error">{message(failure.formError) ?? errors('unavailable')}</Banner>
        ) : null}

        <CodeField
          label={fields('code')}
          value={code}
          onChangeCode={setCode}
          autoFocus
          onSubmitEditing={() => void submitCode()}
          error={message(failure?.fieldErrors.code)}
        />

        <Button
          large
          label={busy ? t('codeSubmitting') : emailed ? t('codeSubmitEmail') : t('codeSubmit')}
          loading={busy}
          onPress={() => void submitCode()}
        />
        <ResendCode availableAt={nextCodeAt} sending={sending} onPress={() => void resend()} />
        <Button
          variant="ghost"
          label={emailed ? t('editEmail') : t('editPhone')}
          onPress={() => {
            setFailure(null);
            setStep('form');
          }}
        />
      </AuthFrame>
    );
  }

  // A number or an address that already has an account links to signing in with it.
  const taken = byEmail
    ? failure?.fieldErrors.email === 'email_registered'
    : failure?.fieldErrors.phone === 'phone_registered';

  return (
    <AuthFrame title={t('title')} subtitle={byEmail ? t('subtitleEmail') : t('subtitle')}>
      {failure?.formError ? <Banner tone="error">{message(failure.formError) ?? errors('unavailable')}</Banner> : null}

      <TextField
        label={fields('firstName')}
        value={firstName}
        onChangeText={setFirstName}
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        error={message(failure?.fieldErrors.firstName)}
      />
      <TextField
        label={fields('lastName')}
        value={lastName}
        onChangeText={setLastName}
        autoCapitalize="words"
        autoComplete="family-name"
        textContentType="familyName"
        error={message(failure?.fieldErrors.lastName)}
      />
      {!ready ? (
        // The field waits for the backend's answer rather than show the wrong kind.
        <ActivityIndicator color={colors.primary} style={styles.waiting} />
      ) : byEmail ? (
        <TextField
          label={fields('email')}
          value={contact}
          onChangeText={setContact}
          placeholder={fields('emailPlaceholder')}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          autoCapitalize="none"
          autoCorrect={false}
          ltr
          hint={fields('emailHint')}
          error={taken ? undefined : message(failure?.fieldErrors.email)}
        />
      ) : (
        <PhoneField
          label={fields('phone')}
          value={contact}
          onChangeText={setContact}
          placeholder={fields('phonePlaceholder')}
          hint={fields('phoneHint')}
          error={taken ? undefined : message(failure?.fieldErrors.phone)}
        />
      )}
      {taken ? (
        <Banner tone="error">
          <RichText
            variant="small"
            message={errors.raw<string>(byEmail ? 'email_registered' : 'phone_registered')}
            handlers={{
              link: () =>
                router.replace({ pathname: '/signin', params: { identifier: contact.trim() } }),
            }}
          />
        </Banner>
      ) : null}
      <TextField
        label={fields('password')}
        value={password}
        onChangeText={setPassword}
        password
        autoComplete="new-password"
        textContentType="newPassword"
        error={passwordError()}
      />
      <PasswordRules value={password} />
      <TextField
        label={fields('passwordConfirm')}
        value={passwordConfirm}
        onChangeText={setPasswordConfirm}
        password
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={() => void submitForm()}
        error={message(failure?.fieldErrors.passwordConfirm)}
      />

      <Checkbox
        checked={accepted}
        onChange={setAccepted}
        accessibilityLabel={errors('terms_required')}
      >
        <RichText
          variant="small"
          tone="muted"
          message={t.raw<string>('terms')}
          handlers={{
            terms: () => router.push('/legal?kind=terms'),
            privacy: () => router.push('/legal?kind=privacy'),
          }}
        />
        {failure?.fieldErrors.acceptedTerms ? (
          <AppText variant="small" tone="error" accessibilityRole="alert">
            {message(failure.fieldErrors.acceptedTerms)}
          </AppText>
        ) : null}
      </Checkbox>

      <Button
        large
        label={busy ? t('submitting') : t('submit')}
        loading={busy}
        disabled={!ready}
        onPress={() => void submitForm()}
      />

      <View style={styles.row}>
        <AppText variant="small" tone="muted">
          {t('haveAccount')}
        </AppText>
        <Pressable accessibilityRole="link" onPress={() => router.replace('/signin')}>
          <AppText variant="small" tone="primary" weight={600}>
            {t('signInLink')}
          </AppText>
        </Pressable>
      </View>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  waiting: { minHeight: 72 },
});
