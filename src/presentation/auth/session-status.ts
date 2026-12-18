import type { UserDto } from '@/application/dto/dto';

/**
 * Where the session stands. `phoneRequired` is signed in, but to an account the backend refuses
 * everything until it adds and confirms a mobile number: only that screen is open to it.
 */
export type AuthStatus = 'loading' | 'signedIn' | 'phoneRequired' | 'signedOut' | 'unavailable';

/** The status a signed-in account (or none) puts the app in. */
export function statusFor(user: Pick<UserDto, 'phoneRequired'> | null): AuthStatus {
  if (!user) return 'signedOut';
  return user.phoneRequired ? 'phoneRequired' : 'signedIn';
}

/**
 * What the backend refusing a request for want of a phone does to the session. Only a signed-in
 * session moves: one still loading, or already signed out, is not the account being refused.
 */
export function afterPhoneRefusal<S extends { status: AuthStatus; user: UserDto | null }>(
  state: S,
): Pick<S, 'status' | 'user'> | null {
  if (state.status !== 'signedIn') return null;
  return {
    status: 'phoneRequired',
    user: state.user ? { ...state.user, phoneRequired: true } : null,
  };
}

/** The groups of screens, by who may see them. */
export type ScreenArea = 'app' | 'public' | 'addPhone';

/**
 * Where to send someone who has no business in an area, or null to let them stay. The signed-in
 * app and the public pages both send an account that needs a phone to the screen that adds one,
 * so no route reaches anything else around it.
 */
export function redirectFor(area: ScreenArea, status: AuthStatus): string | null {
  switch (area) {
    case 'app':
      if (status === 'phoneRequired') return '/add-phone';
      return status === 'signedOut' ? '/welcome' : null;
    case 'public':
      if (status === 'phoneRequired') return '/add-phone';
      return status === 'signedIn' ? '/chat' : null;
    case 'addPhone':
      if (status === 'signedIn') return '/chat';
      return status === 'signedOut' || status === 'unavailable' ? '/welcome' : null;
  }
}

/** The first screen for a status: the app's front door. */
export function homeFor(status: AuthStatus): string {
  if (status === 'signedIn') return '/chat';
  if (status === 'phoneRequired') return '/add-phone';
  return '/welcome';
}
