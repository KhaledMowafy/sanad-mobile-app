import { Redirect, Stack } from 'expo-router';
import { redirectFor } from '@/presentation/auth/session-status';
import { useAuth } from '@/stores/auth-store';
import { useTheme } from '@/theme/theme';

/**
 * The pages for people who are not signed in. A signed-in person is sent to their conversations,
 * and one whose account still needs a phone number to the screen that adds it.
 */
export default function PublicLayout() {
  const status = useAuth((s) => s.status);
  const { colors } = useTheme();
  const away = redirectFor('public', status);
  if (away) return <Redirect href={away} />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: 'slide_from_right',
      }}
    />
  );
}
