import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { looksLikeEmail } from '@/domain/value-objects/sign-in-identifier';
import { useT } from '@/i18n/use-t';
import { PhoneField } from './phone-field';

/**
 * The one field that says who is signing in: a mobile number first, with a switch to an email for
 * an account made before sign-in moved to the phone. The keypad follows the choice, since a phone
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
  const [byEmail, setByEmail] = useState(() => looksLikeEmail(value));

  const toggle = () => {
    setByEmail((current) => !current);
    // A number is never an address, nor the reverse: start the other kind afresh.
    onChangeText('');
  };

  return (
    <View style={styles.wrap}>
      {byEmail ? (
        <TextField
          label={fields('emailOlder')}
          value={value}
          onChangeText={onChangeText}
          placeholder={fields('emailPlaceholder')}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="username"
          autoCorrect={false}
          ltr
          hint={t('emailHint')}
          error={error}
          {...(onSubmitEditing ? { onSubmitEditing } : {})}
        />
      ) : (
        <PhoneField
          label={fields('phone')}
          value={value}
          onChangeText={onChangeText}
          placeholder={fields('phonePlaceholder')}
          hint={t('phoneHint')}
          error={error}
          {...(onSubmitEditing ? { onSubmitEditing } : {})}
        />
      )}
      <Pressable accessibilityRole="button" onPress={toggle} style={styles.switch} hitSlop={6}>
        <AppText variant="small" tone="primary" weight={600}>
          {byEmail ? t('usePhone') : t('useEmail')}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  switch: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
});
