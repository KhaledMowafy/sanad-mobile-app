import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { IdentifierField } from '@/components/auth/identifier-field';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { failureOf, type FormFailure } from '@/presentation/auth/failure';
import { editableIdentifier } from '@/presentation/auth/identifier';
import { useSignupMethod } from '@/stores/signup-method-store';

/**
 * Step one of a password reset: the backend texts a code to the number, or emails one to the
 * address, whether or not the account exists.
 */
export default function ForgotPassword() {
  const t = useT('auth.forgot');
  const errors = useT('auth.errors');
  const router = useRouter();
  const params = useLocalSearchParams<{ identifier?: string }>();
  const { method } = useSignupMethod();

  const [identifier, setIdentifier] = useState(() => editableIdentifier(params.identifier));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FormFailure | null>(null);

  const message = (key: string | undefined) =>
    key ? (errors.has(key) ? errors(key) : errors('invalid')) : undefined;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await getContainer().useCases.requestPasswordReset.execute({ identifier });
    setBusy(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    router.replace({
      pathname: '/reset-password',
      // When the code went, so the next screen waits out the minute before offering another.
      params: { identifier: result.value.identifier, sent: String(Date.now()) },
    });
  };

  return (
    <AuthFrame title={t('title')} subtitle={method === 'email' ? t('subtitleEmail') : t('subtitle')}>
      {failure?.formError ? (
        <Banner tone="error">{message(failure.formError) ?? errors('unavailable')}</Banner>
      ) : null}
      <IdentifierField
        value={identifier}
        onChangeText={setIdentifier}
        onSubmitEditing={() => void submit()}
        error={message(failure?.fieldErrors.identifier)}
      />
      <Button large label={busy ? t('submitting') : t('submit')} loading={busy} onPress={() => void submit()} />
      <Button variant="ghost" label={t('back')} onPress={() => router.replace('/signin')} />
    </AuthFrame>
  );
}
