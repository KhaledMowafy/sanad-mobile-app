import { create } from 'zustand';
import { getContainer } from '@/infrastructure/di/container';
import { nextRequired } from '@/presentation/app-update';

interface UpdateState {
  /** True while the server says this version must be updated from the store first. */
  required: boolean;
  /** The oldest version the server allows, once it has said; for the update screen. */
  minimumVersion: string | null;
  /** False until the first check has answered or failed: the splash screen waits on it, briefly. */
  settled: boolean;
  checkedAt: number | null;
  check: () => Promise<void>;
}

/** One check at a time: launch and a return to the front can ask at once. */
let inFlight: Promise<void> | null = null;

export const useUpdate = create<UpdateState>((set, get) => ({
  required: false,
  minimumVersion: null,
  settled: false,
  checkedAt: null,
  check: () => {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const result = await getContainer().useCases.checkForUpdate.execute();
        set({
          required: nextRequired(get().required, result),
          minimumVersion: result.ok ? result.value.minimumVersion : get().minimumVersion,
        });
      } catch {
        // Treated as a failed check: nothing changes. See nextRequired.
      } finally {
        set({ settled: true, checkedAt: Date.now() });
        inFlight = null;
      }
    })();
    return inFlight;
  },
}));
