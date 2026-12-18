/** The backend sends at most one code a minute per account and purpose. */
export const RESEND_SECONDS = 60;

/** Whole seconds until `untilMs`; 0 once it has passed, or when there is nothing to wait for. */
export function secondsLeft(untilMs: number | null, nowMs: number): number {
  if (untilMs === null || !Number.isFinite(untilMs)) return 0;
  return Math.max(0, Math.ceil((untilMs - nowMs) / 1000));
}

/** When a code sent at `sentAtMs` may be followed by another. */
export function resendAt(sentAtMs: number, seconds = RESEND_SECONDS): number {
  return sentAtMs + seconds * 1000;
}

/** A route parameter carrying when a code was sent, as the time the next may be asked for. */
export function resendAtFromParam(sent: string | undefined): number | null {
  const at = Number(sent);
  return sent && Number.isFinite(at) && at > 0 ? resendAt(at) : null;
}
