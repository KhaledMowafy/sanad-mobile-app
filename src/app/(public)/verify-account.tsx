import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { CodeField } from '@/components/auth/code-field';
import { IdentifierField } from '@/components/auth/identifier-field';
import { ResendCode } from '@/components/auth/resend-code';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { looksLikeEmail } from '@/domain/value-objects/sign-in-identifier';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { resendAt } from '@/presentation/auth/countdown';
import { failureOf, type FormFailure } from '@/presentation/auth/failure';
import { editableIdentifier } from '@/presentation/auth/identifier';
import { useSignupMethod } from '@/stores/signup-method-store';

/**
 * Finishes a sign-up that was left before its code: found again at sign-in, which the backend
 * refuses until the account is confirmed. The code is texted to the number, or emailed to the
 * address, whichever the account signed up with. The password is not known here, so the account
 * signs in by hand afterwards.
 */
export default function VerifyAccount() {
  const t = useT('auth.verify');
  const errors = useT('auth.errors');
  const fields = useT('auth.fields');
  const router = useRouter();
  const params = useLocalSearchParams<{ identifier?: string }>();
  const { method } = useSignupMethod();

  const [identifier, setIdentifier] = useState(() => editableIdentifier(params.identifier));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  // No code was sent from here yet: one may be asked for at once.
  const [nextCodeAt, setNextCodeAt] = useState<number | null>(null);
  const [failure, setFailure] = useState<FormFailure | null>(null);

  const message = (key: string | undefined) =>
    key ? (errors.has(key) ? errors(key) : errors('invalid')) : undefined;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setResent(false);
    const result = await getContainer().useCases.verifyAccount.execute({ identifier, code });
    setBusy(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    router.replace({ pathname: '/signin', params: { verified: '1', identifier: identifier.trim() } });
  };

  const resend = async () => {
    if (sending) return;
    setSending(true);
    setFailure(null);
    const result = await getContainer().useCases.resendVerification.execute({ identifier });
    setSending(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    setResent(true);
    setNextCodeAt(resendAt(Date.now()));
  };

  return (
    <AuthFrame
      title={t('title')}
      subtitle={
        (identifier.trim() ? looksLikeEmail(identifier) : method === 'email')
          ? t('subtitleEmail')
          : t('subtitle')
      }
    >
      {resent ? <Banner tone="success">{t('resent')}</Banner> : null}
      {failure?.formError ? (
        <Banner tone="error">{message(failure.formError) ?? errors('unavailable')}</Banner>
      ) : null}

      <IdentifierField
        value={identifier}
        onChangeText={setIdentifier}
        error={message(failure?.fieldErrors.identifier)}
      />
      <CodeField
        label={fields('code')}
        value={code}
        onChangeCode={setCode}
        onSubmitEditing={() => void submit()}
        error={message(failure?.fieldErrors.code)}
      />

      <Button large label={busy ? t('submitting') : t('submit')} loading={busy} onPress={() => void submit()} />
      <ResendCode availableAt={nextCodeAt} sending={sending} onPress={() => void resend()} />
      <Button variant="ghost" label={t('backToSignIn')} onPress={() => router.replace('/signin')} />
    </AuthFrame>
  );
}
