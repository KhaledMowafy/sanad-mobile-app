import { describe, expect, it } from 'vitest';
import { RECHECK_AFTER_MS, nextRequired, shouldRecheck, storeUrlFor } from './app-update';

describe('storeUrlFor', () => {
  it('sends each phone to its own store, and the web nowhere', () => {
    expect(storeUrlFor('ios')).toBe('https://apps.apple.com/app/id6848199938');
    expect(storeUrlFor('android')).toBe('https://play.google.com/store/apps/details?id=com.sanadak.app');
    expect(storeUrlFor('web')).toBeNull();
  });
});

describe('shouldRecheck', () => {
  it('asks at once if never asked, then at most once a minute', () => {
    expect(shouldRecheck(null, 5)).toBe(true);
    expect(shouldRecheck(1_000, 1_000 + RECHECK_AFTER_MS - 1)).toBe(false);
    expect(shouldRecheck(1_000, 1_000 + RECHECK_AFTER_MS)).toBe(true);
  });
});

describe('nextRequired', () => {
  it("follows the server's answer both ways", () => {
    expect(nextRequired(false, { ok: true, value: { required: true } })).toBe(true);
    // A minimum taken back from the dashboard lets the app through again.
    expect(nextRequired(true, { ok: true, value: { required: false } })).toBe(false);
  });

  it('changes nothing when the check fails', () => {
    // Blocking on a failure would lock everyone out whenever the route is down.
    expect(nextRequired(false, { ok: false })).toBe(false);
    // And an app already told to update is not let through by a dropped connection.
    expect(nextRequired(true, { ok: false })).toBe(true);
  });
});
