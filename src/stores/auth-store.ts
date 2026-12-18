import { create } from 'zustand';
import type { UserDto } from '@/application/dto/dto';
import { getContainer, onPhoneRequired, onSessionExpired } from '@/infrastructure/di/container';
import { afterPhoneRefusal, statusFor, type AuthStatus } from '@/presentation/auth/session-status';

export type { AuthStatus } from '@/presentation/auth/session-status';

interface AuthState {
  status: AuthStatus;
  user: UserDto | null;
  /** Reads the saved session and asks the backend who it belongs to. */
  bootstrap: () => Promise<void>;
  /** A signed-in account; one without a confirmed number goes to the screen that adds one. */
  setUser: (user: UserDto) => void;
  /** Reads the account again (with its usage). Keeps what it has if the backend cannot answer. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Deletes the account for good. True when it is gone and the session is cleared. */
  deleteAccount: () => Promise<boolean>;
}

export const useAuth = create<AuthState>((set, get) => {
  // A refresh token the backend refuses ends the session wherever the person is.
  onSessionExpired(() => set({ status: 'signedOut', user: null }));
  // Any request refused for want of a phone number, from any screen, closes the app around the
  // screen that adds one. This is what catches a session that was signed in before phones.
  onPhoneRequired(() => {
    const next = afterPhoneRefusal(get());
    if (next) set(next);
  });

  return {
    status: 'loading',
    user: null,

    bootstrap: async () => {
      const result = await getContainer().useCases.getCurrentUser.execute();
      if (!result.ok) {
        // An outage is not a logout: say so instead of bouncing to sign in.
        set({ status: 'unavailable', user: null });
        return;
      }
      set({ status: statusFor(result.value), user: result.value });
    },

    setUser: (user) => set({ status: statusFor(user), user }),

    refresh: async () => {
      const result = await getContainer().useCases.getCurrentUser.execute();
      if (result.ok && result.value) set({ status: statusFor(result.value), user: result.value });
    },

    deleteAccount: async () => {
      const result = await getContainer().useCases.deleteAccount.execute();
      if (result.ok) set({ status: 'signedOut', user: null });
      return result.ok;
    },

    signOut: async () => {
      await getContainer().useCases.signOut.execute();
      set({ status: 'signedOut', user: null });
    },
  };
});
