import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AuthFrame } from '@/components/auth/auth-frame';
import { IdentifierField } from '@/components/auth/identifier-field';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { RichText } from '@/components/ui/rich-text';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { looksLikeEmail } from '@/domain/value-objects/sign-in-identifier';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { failureOf, type FormFailure } from '@/presentation/auth/failure';
import { editableIdentifier } from '@/presentation/auth/identifier';
import { useAuth } from '@/stores/auth-store';
import { useSignupMethod } from '@/stores/signup-method-store';

export default function SignIn() {
  const t = useT('auth.signIn');
  const errors = useT('auth.errors');
  const fields = useT('auth.fields');
  const router = useRouter();
  const params = useLocalSearchParams<{ verified?: string; reset?: string; identifier?: string }>();
  const setUser = useAuth((s) => s.setUser);
  const { method } = useSignupMethod();

  const [identifier, setIdentifier] = useState(() => editableIdentifier(params.identifier));
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FormFailure | null>(null);

  const message = (code: string | undefined, values?: Record<string, string | number>) =>
    code ? (errors.has(code) ? errors(code, values) : errors('invalid')) : undefined;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await getContainer().useCases.signIn.execute({ identifier, password });
    setBusy(false);

    if (result.ok) {
      // An account that still needs a number is sent on to add one by the layout.
      setUser(result.value);
      return;
    }
    // An account that was never confirmed goes to the code screen with its number filled in.
    if (result.error.kind === 'forbidden' && result.error.code === 'not_verified') {
      router.push({ pathname: '/verify-account', params: { identifier: identifier.trim() } });
      return;
    }
    const email = looksLikeEmail(identifier);
    // No account at all: say so, and offer sign-up, rather than blame the password.
    if (result.error.kind === 'unauthenticated' && result.error.code === 'no_account') {
      setFailure({
        fieldErrors: {},
        details: {},
        formError: email ? 'no_account_email' : 'no_account',
        formParams: {},
      });
      return;
    }
    setFailure(failureOf(result.error, email ? 'invalid_credentials_email' : 'invalid_credentials'));
  };

  const noAccount = failure?.formError?.startsWith('no_account') ?? false;

  return (
    <AuthFrame title={t('title')} subtitle={method === 'email' ? t('subtitleEmail') : t('subtitle')}>
      {params.verified ? <Banner tone="success">{t('verifiedNotice')}</Banner> : null}
      {params.reset ? <Banner tone="success">{t('resetNotice')}</Banner> : null}
      {failure?.formError ? (
        <Banner tone="error">
          {message(failure.formError, failure.formParams) ?? errors('unavailable')}
        </Banner>
      ) : null}
      {noAccount ? (
        <Button variant="secondary" label={t('createAccount')} onPress={() => router.replace('/signup')} />
      ) : null}

      <IdentifierField
        value={identifier}
        onChangeText={setIdentifier}
        error={message(failure?.fieldErrors.identifier)}
      />
      <TextField
        label={fields('password')}
        value={password}
        onChangeText={setPassword}
        password
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={() => void submit()}
        error={message(failure?.fieldErrors.password)}
      />

      <Pressable
        accessibilityRole="link"
        onPress={() =>
          router.push({ pathname: '/forgot-password', params: { identifier: identifier.trim() } })
        }
        style={styles.forgot}
      >
        <AppText variant="small" tone="primary" weight={600}>
          {t('forgot')}
        </AppText>
      </Pressable>

      <Button large label={busy ? t('submitting') : t('submit')} loading={busy} onPress={() => void submit()} />

      <View style={styles.row}>
        <AppText variant="small" tone="muted">
          {t('noAccount')}
        </AppText>
        <Pressable accessibilityRole="link" onPress={() => router.replace('/signup')}>
          <AppText variant="small" tone="primary" weight={600}>
            {t('createAccount')}
          </AppText>
        </Pressable>
      </View>

      <View style={styles.row}>
        <AppText variant="small" tone="muted">
          {t('notVerified')}
        </AppText>
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            router.push({ pathname: '/verify-account', params: { identifier: identifier.trim() } })
          }
        >
          <AppText variant="small" tone="primary" weight={600}>
            {t('enterCode')}
          </AppText>
        </Pressable>
      </View>

      <RichText
        variant="caption"
        tone="subtle"
        align="center"
        message={t.raw<string>('legal')}
        handlers={{
          terms: () => router.push('/legal?kind=terms'),
          privacy: () => router.push('/legal?kind=privacy'),
        }}
      />
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
});
