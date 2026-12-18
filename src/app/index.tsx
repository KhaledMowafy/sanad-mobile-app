import { Redirect } from 'expo-router';
import { homeFor } from '@/presentation/auth/session-status';
import { useAuth } from '@/stores/auth-store';

/**
 * The front door: signed-in people go to their conversations, an account that still needs a
 * phone number to the screen that adds one, everyone else to the welcome page.
 */
export default function Index() {
  const status = useAuth((s) => s.status);
  return <Redirect href={homeFor(status)} />;
}
