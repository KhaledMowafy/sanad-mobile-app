import { useEffect } from 'react';
import { create } from 'zustand';
import type { SignupMethod } from '@/application/ports/auth';
import { getContainer } from '@/infrastructure/di/container';

/**
 * Sign-up is by email until the backend says it is by phone. That is the backend's own default,
 * and while no SMS can be sent a phone form would create accounts nobody can confirm.
 */
export const FALLBACK_SIGNUP_METHOD: SignupMethod = 'email';

interface SignupMethodState {
  /** The backend's answer; null until it has given one. */
  method: SignupMethod | null;
  /** The last ask failed; the forms use the fallback and the next screen asks again. */
  failed: boolean;
  loading: boolean;
  load: () => Promise<void>;
}

const useSignupMethodStore = create<SignupMethodState>((set, get) => ({
  method: null,
  failed: false,
  loading: false,
  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    const result = await getContainer().useCases.getSignupMethod.execute();
    set(
      result.ok
        ? { method: result.value, failed: false, loading: false }
        : { failed: true, loading: false },
    );
  },
}));

/**
 * How this backend signs people up, asked once and kept for the session. `ready` is false only
 * while the first answer is on its way, so a form can wait rather than show the wrong field.
 */
export function useSignupMethod(): { method: SignupMethod; ready: boolean } {
  const method = useSignupMethodStore((s) => s.method);
  const failed = useSignupMethodStore((s) => s.failed);
  const load = useSignupMethodStore((s) => s.load);

  useEffect(() => {
    if (method === null) void load();
    // Asked again on each screen that needs it until an answer arrives.
  }, [method, load]);

  return { method: method ?? FALLBACK_SIGNUP_METHOD, ready: method !== null || failed };
}
