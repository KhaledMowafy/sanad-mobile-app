import { Redirect } from 'expo-router';
import { SignOut } from 'phosphor-react-native';
import { useState } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { CodeField } from '@/components/auth/code-field';
import { PhoneField } from '@/components/auth/phone-field';
import { ResendCode } from '@/components/auth/resend-code';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { displayPhone } from '@/domain/value-objects/egyptian-phone-number';
import { useT } from '@/i18n/use-t';
import { getContainer } from '@/infrastructure/di/container';
import { resendAt } from '@/presentation/auth/countdown';
import { failureOf, type FormFailure } from '@/presentation/auth/failure';
import { editableIdentifier } from '@/presentation/auth/identifier';
import { redirectFor } from '@/presentation/auth/session-status';
import { useAuth } from '@/stores/auth-store';
import { useTheme } from '@/theme/theme';

/**
 * The only screen open to a signed-in account without a confirmed mobile number: an account made
 * before sign-in moved to the phone (by email, Google or Apple), including one whose session was
 * saved on this phone before the update. Number, then the texted code, then on into the app.
 *
 * Every other route sends such an account here (the app and public layouts), and any request the
 * backend refuses for want of a number brings it here from wherever it was. It cannot be left by
 * going back; signing out is the other way out.
 */
export default function AddPhone() {
  const t = useT('auth.addPhone');
  const code_ = useT('auth.code');
  const errors = useT('auth.errors');
  const fields = useT('auth.fields');
  const { colors } = useTheme();
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const refresh = useAuth((s) => s.refresh);
  const signOut = useAuth((s) => s.signOut);

  // A number added earlier and never confirmed is offered again.
  const [phone, setPhone] = useState(() => editableIdentifier(user?.pendingPhone ?? undefined));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [nextCodeAt, setNextCodeAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [failure, setFailure] = useState<FormFailure | null>(null);

  const away = redirectFor('addPhone', status);
  if (away) return <Redirect href={away} />;

  const message = (key: string | undefined) => {
    if (!key) return undefined;
    // Here a number already registered belongs to someone else: there is no "sign in instead".
    const shown = key === 'phone_registered' ? 'phone_in_use' : key;
    return errors.has(shown) ? errors(shown) : errors('invalid');
  };

  const send = async (number: string) => {
    const result = await getContainer().useCases.addPhone.execute({ phone: number });
    if (!result.ok) {
      setFailure(failureOf(result.error));
      return false;
    }
    setSentTo(result.value.phone);
    setNextCodeAt(resendAt(Date.now()));
    return true;
  };

  const submitPhone = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setResent(false);
    const sent = await send(phone);
    setBusy(false);
    if (sent) setCode('');
  };

  const resend = async () => {
    if (sending || !sentTo) return;
    setSending(true);
    setFailure(null);
    setResent(false);
    const sent = await send(sentTo);
    setSending(false);
    setResent(sent);
  };

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setResent(false);
    const result = await getContainer().useCases.confirmPhone.execute({ code });
    setBusy(false);
    if (!result.ok) return setFailure(failureOf(result.error));
    // The account now has its number: the app opens. Read again for the usage it shows.
    setUser(result.value);
    void refresh();
  };

  const leave = async () => {
    setLeaving(true);
    await signOut();
  };

  const formError = failure?.formError ? (
    <Banner tone="error">{message(failure.formError) ?? errors('unavailable')}</Banner>
  ) : null;
  const signOutButton = (
    <Button
      variant="ghost"
      label={t('signOut')}
      icon={<SignOut size={18} color={colors.textMuted} />}
      loading={leaving}
      onPress={() => void leave()}
    />
  );

  if (sentTo) {
    return (
      <AuthFrame
        back={false}
        title={t('codeTitle')}
        subtitle={code_('sentTo', { phone: displayPhone(sentTo) ?? sentTo })}
      >
        {resent ? <Banner tone="success">{code_('resent')}</Banner> : null}
        {formError}
        <CodeField
          label={fields('code')}
          value={code}
          onChangeCode={setCode}
          autoFocus
          onSubmitEditing={() => void confirm()}
          error={message(failure?.fieldErrors.code)}
        />
        {failure?.fieldErrors.phone ? (
          <Banner tone="error">{message(failure.fieldErrors.phone)}</Banner>
        ) : null}
        <Button
          large
          label={busy ? t('confirming') : t('confirm')}
          loading={busy}
          onPress={() => void confirm()}
        />
        <ResendCode availableAt={nextCodeAt} sending={sending} onPress={() => void resend()} />
        <Button
          variant="ghost"
          label={t('editPhone')}
          onPress={() => {
            setFailure(null);
            setResent(false);
            setSentTo(null);
          }}
        />
        {signOutButton}
      </AuthFrame>
    );
  }

  return (
    <AuthFrame back={false} title={t('title')} subtitle={t('subtitle')}>
      {user?.name ? (
        <AppText variant="small" tone="muted">
          {t('signedInAs', { name: user.name })}
        </AppText>
      ) : null}
      {formError}
      <PhoneField
        label={fields('phone')}
        value={phone}
        onChangeText={setPhone}
        placeholder={fields('phonePlaceholder')}
        hint={fields('phoneHint')}
        onSubmitEditing={() => void submitPhone()}
        error={message(failure?.fieldErrors.phone)}
      />
      <Button
        large
        label={busy ? t('submitting') : t('submit')}
        loading={busy}
        onPress={() => void submitPhone()}
      />
      {signOutButton}
    </AuthFrame>
  );
}
