import { useSyncExternalStore } from 'react';

function everySecond(notify: () => void): () => void {
  const id = setInterval(notify, 1000);
  return () => clearInterval(id);
}

function never(): () => void {
  return () => {};
}

/**
 * The device's clock in whole seconds, read again once a second while `running`. Null when it
 * is not.
 */
export function useClockSeconds(running: boolean): number | null {
  return useSyncExternalStore(
    running ? everySecond : never,
    () => (running ? Math.floor(Date.now() / 1000) : null),
    () => null,
  );
}

/**
 * Seconds from the ask now: the backend's latest reading, carried forward by the device's clock
 * since it arrived. Never less than the reading, so a late event cannot run the time back.
 */
export function liveSeconds(
  elapsedS: number | null | undefined,
  elapsedAt: number | null | undefined,
  clockS: number | null,
): number | null {
  if (elapsedS == null) return null;
  if (clockS == null || elapsedAt == null) return elapsedS;
  return Math.max(elapsedS, elapsedS + clockS - Math.floor(elapsedAt / 1000));
}
