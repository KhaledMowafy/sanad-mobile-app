import { useCallback, useSyncExternalStore } from 'react';
import { secondsLeft } from '@/presentation/auth/countdown';

/**
 * Whole seconds until `untilMs` by the device's clock, read again every second until it passes.
 * 0 with no deadline.
 */
export function useSecondsLeft(untilMs: number | null): number {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (untilMs === null) return () => {};
      const id = setInterval(() => {
        notify();
        if (Date.now() >= untilMs) clearInterval(id);
      }, 1000);
      return () => clearInterval(id);
    },
    [untilMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => secondsLeft(untilMs, Date.now()),
    () => 0,
  );
}
