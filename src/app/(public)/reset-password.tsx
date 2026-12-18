import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { CodeField } from '@/components/auth/code-field';
import { IdentifierField } from '@/components/auth/identifier-field';
import { PasswordRules } from '@/components/auth/password-rules';
import { ResendCode } from '@/components/auth/resend-code';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { resendAt, resendAtFromParam } from '@/presentation/auth/countdown';
import { failureOf, type FormFailure } from '@/presentation/auth/failure';
import { editableIdentifier } from '@/presentation/auth/identifier';

/**
 * Steps two and three of a password reset: the texted code is checked first, then the new
 * password is asked for and the code spent with it. Every session is signed out by the backend,
 * so the account signs in again with the new password.
 */
export default function ResetPassword() {
  const t = useT('auth.reset');
  const errors = useT('auth.errors');
  const fields = useT('auth.fields');
  const router = useRouter();
  const params = useLocalSearchParams<{ identifier?: string; sent?: string }>();

  const [identifier, setIdentifier] = useState(() => editableIdentifier(params.identifier));
  const [step, setStep] = useState<'code' | 'password'>('code');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const [nextCodeAt, setNextCodeAt] = useState(() => resendAtFromParam(params.sent));
  const [failure, setFailure] = useState<FormFailure | null>(null);

  const message = (key: string | undefined) =>
    key ? (errors.has(key) ? errors(key) : errors('invalid')) : undefined;

  const passwordError = () => {
    if (!failure) return undefined;
    const specific = failure.details.password?.find((reason) => reason !== 'invalid');
    return message(specific ?? failure.fieldErrors.password);
  };

  const checkCode = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setResent(false);
    const result = await getContainer().useCases.checkResetCode.execute({ identifier, code });
    setBusy(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    setStep('password');
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await getContainer().useCases.resetPassword.execute({
      identifier,
      code,
      password,
      passwordConfirm,
    });
    setBusy(false);
    if (!result.ok) {
      const failed = failureOf(result.error);
      // The code can lapse while the password is chosen: that is fixed on the code step.
      if (failed.fieldErrors.code || failed.fieldErrors.identifier) setStep('code');
      return setFailure(failed);
    }
    router.replace({ pathname: '/signin', params: { reset: '1', identifier: identifier.trim() } });
  };

  const resend = async () => {
    if (sending) return;
    setSending(true);
    setFailure(null);
    const result = await getContainer().useCases.requestPasswordReset.execute({ identifier });
    setSending(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    setResent(true);
    setNextCodeAt(resendAt(Date.now()));
  };

  const formError = failure?.formError ? (
    <Banner tone="error">{message(failure.formError) ?? errors('unavailable')}</Banner>
  ) : null;

  if (step === 'password') {
    return (
      <AuthFrame title={t('title')} subtitle={t('passwordSubtitle')}>
        {formError}
        <TextField
          label={t('newPassword')}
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
          onSubmitEditing={() => void submit()}
          error={message(failure?.fieldErrors.passwordConfirm)}
        />
        <Button large label={busy ? t('submitting') : t('submit')} loading={busy} onPress={() => void submit()} />
        <Button
          variant="ghost"
          label={t('otherCode')}
          onPress={() => {
            setFailure(null);
            setStep('code');
          }}
        />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('title')} subtitle={t('subtitle')}>
      {resent ? <Banner tone="success">{t('resent')}</Banner> : null}
      {formError}
      <IdentifierField
        value={identifier}
        onChangeText={setIdentifier}
        error={message(failure?.fieldErrors.identifier)}
      />
      <CodeField
        label={fields('code')}
        value={code}
        onChangeCode={setCode}
        onSubmitEditing={() => void checkCode()}
        error={message(failure?.fieldErrors.code)}
      />
      <Button
        large
        label={busy ? t('codeSubmitting') : t('codeSubmit')}
        loading={busy}
        onPress={() => void checkCode()}
      />
      <ResendCode availableAt={nextCodeAt} sending={sending} onPress={() => void resend()} />
    </AuthFrame>
  );
}
