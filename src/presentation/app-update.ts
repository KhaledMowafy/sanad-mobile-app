import { APP_STORE_URL, PLAY_STORE_URL } from '@/infrastructure/config';

/** Coming back to the front asks again, but not more often than this. */
export const RECHECK_AFTER_MS = 60_000;

/** At launch the splash screen waits this long for the answer, and no longer. */
export const LAUNCH_WAIT_MS = 3_000;

/** The store page that updates the app on `os`, or null where there is no store (the web). */
export function storeUrlFor(os: string): string | null {
  if (os === 'ios') return APP_STORE_URL;
  if (os === 'android') return PLAY_STORE_URL;
  return null;
}

/** Whether coming back to the front should ask the server again. */
export function shouldRecheck(lastCheckedAt: number | null, now: number): boolean {
  return lastCheckedAt === null || now - lastCheckedAt >= RECHECK_AFTER_MS;
}

/**
 * What the app does with an answer, or with no answer. The server's word stands until it says
 * otherwise. A failed check changes nothing: an app already told to update stays on the update
 * screen, and one that was not is let through. Blocking on a failure would lock everyone out
 * whenever the route is down, or on a server from before it.
 */
export function nextRequired(
  current: boolean,
  answer: { ok: true; value: { required: boolean } } | { ok: false },
): boolean {
  return answer.ok ? answer.value.required : current;
}
