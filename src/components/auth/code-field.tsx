import { Platform } from 'react-native';
import type { TextFieldProps } from '@/components/ui/text-field';
import { TextField } from '@/components/ui/text-field';
import { cleanCode } from '@/presentation/auth/code';

/**
 * The SMS code: a number pad, and the code offered from the text message as it arrives (iOS
 * reads it for `oneTimeCode`, Android's autofill for `sms-otp`).
 */
export function CodeField({
  onChangeCode,
  ...props
}: Omit<
  TextFieldProps,
  'keyboardType' | 'ltr' | 'autoComplete' | 'textContentType' | 'maxLength' | 'onChangeText'
> & { onChangeCode: (code: string) => void }) {
  return (
    <TextField
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
      autoCorrect={false}
      // No maxLength: a pasted "123 456" would be cut before its spaces are dropped.
      ltr
      {...props}
      onChangeText={(value) => onChangeCode(cleanCode(value))}
    />
  );
}
