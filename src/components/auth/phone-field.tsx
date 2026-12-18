import type { TextFieldProps } from '@/components/ui/text-field';
import { TextField } from '@/components/ui/text-field';

/**
 * An Egyptian mobile number: the phone keypad, the number autofilled from the device where it
 * offers one, read left to right. Any spelling is accepted (01…, +20…, 0020…, Arabic-Indic
 * digits); the form normalises it before sending.
 */
export function PhoneField(
  props: Omit<TextFieldProps, 'keyboardType' | 'ltr' | 'autoComplete' | 'textContentType'>,
) {
  return (
    <TextField
      keyboardType="phone-pad"
      autoComplete="tel"
      textContentType="telephoneNumber"
      autoCorrect={false}
      ltr
      {...props}
    />
  );
}
