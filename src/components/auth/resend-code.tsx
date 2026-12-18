import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/use-t';
import { useSecondsLeft } from '@/presentation/hooks/use-seconds-left';
import { formatDuration } from '@/presentation/lib/format';

/**
 * Asks for another code, once the minute the backend waits between two codes has passed. The
 * button counts the time down rather than letting a press be refused.
 */
export function ResendCode({
  availableAt,
  sending,
  onPress,
}: {
  /** When another code may be asked for (ms), or null when it may be now. */
  availableAt: number | null;
  sending: boolean;
  onPress: () => void;
}) {
  const t = useT('auth.code');
  const left = useSecondsLeft(availableAt);
  return (
    <Button
      variant="secondary"
      label={left > 0 ? t('resendIn', { time: formatDuration(left) }) : t('resend')}
      disabled={left > 0}
      loading={sending}
      onPress={onPress}
    />
  );
}
