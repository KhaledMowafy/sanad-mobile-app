/**
 * Which phone and app version a request comes from, for the backend to record against the
 * signed-in user (`users.platforms` there): it is how an admin tells a user's iPhone from their
 * Android. Only the two phones are named; anything else (a web build, the tests) sends nothing,
 * rather than a platform the backend would only ignore.
 */
export function clientHeadersFor(
  os: string,
  version: string | null | undefined,
): Readonly<Record<string, string>> {
  if (os !== 'ios' && os !== 'android') return {};
  return version
    ? { 'X-Client-Platform': os, 'X-Client-Version': version }
    : { 'X-Client-Platform': os };
}
