import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { looksLikeEmail } from '@/domain/value-objects/sign-in-identifier';
import { useT } from '@/i18n/use-t';
import { useSignupMethod } from '@/stores/signup-method-store';
import { PhoneField } from './phone-field';

/**
 * The one field that says who is signing in, with a switch to the other kind. It starts on what
 * the backend signs people up with: a mobile number, switchable to an email for an account made
 * before sign-in moved to the phone; or, while sign-up is by email, an email, switchable to a
 * number for the few accounts that have only that. The keypad follows the choice, since a phone
 * keypad has no @. Whatever is typed, the form sends it as an email when it has an @.
 */
export function IdentifierField({
  value,
  onChangeText,
  error,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (value: string) => void;
  error?: string | undefined;
  onSubmitEditing?: () => void;
}) {
  const t = useT('auth.identifier');
  const fields = useT('auth.fields');
  const { method } = useSignupMethod();
  // A value handed over from another screen decides; otherwise the sign-up method does, until
  // the person switches.
  const [chosen, setChosen] = useState<boolean | null>(() =>
    value.trim() ? looksLikeEmail(value) : null,
  );
  const byEmail = chosen ?? method === 'email';
  const emailFirst = method === 'email';

  const toggle = () => {
    setChosen(!byEmail);
    // A number is never an address, nor the reverse: start the other kind afresh.
    onChangeText('');
  };

  return (
    <View style={styles.wrap}>
      {byEmail ? (
        <TextField
          label={emailFirst ? fields('email') : fields('emailOlder')}
          value={value}
          onChangeText={onChangeText}
          placeholder={fields('emailPlaceholder')}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="username"
          autoCorrect={false}
          ltr
          hint={emailFirst ? t('emailHintMain') : t('emailHint')}
          error={error}
          {...(onSubmitEditing ? { onSubmitEditing } : {})}
        />
      ) : (
        <PhoneField
          label={fields('phone')}
          value={value}
          onChangeText={onChangeText}
          placeholder={fields('phonePlaceholder')}
          hint={emailFirst ? t('phoneHintOlder') : t('phoneHint')}
          error={error}
          {...(onSubmitEditing ? { onSubmitEditing } : {})}
        />
      )}
      <Pressable accessibilityRole="button" onPress={toggle} style={styles.switch} hitSlop={6}>
        <AppText variant="small" tone="primary" weight={600}>
          {byEmail
            ? emailFirst
              ? t('usePhoneOlder')
              : t('usePhone')
            : emailFirst
              ? t('useEmailMain')
              : t('useEmail')}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  switch: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
});
