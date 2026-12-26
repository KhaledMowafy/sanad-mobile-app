/**
 * Where the app talks to. Set EXPO_PUBLIC_API_URL when building (it is inlined into the bundle);
 * the default is the same backend the website uses.
 */
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? 'https://api.sanadtechnology.com/api/'
).replace(/\/+$/, '');

/** Ordinary requests give up after this; an answer stream waits much longer for its first byte. */
export const REQUEST_TIMEOUT_MS = Number(process.env.EXPO_PUBLIC_REQUEST_TIMEOUT_MS ?? 15_000);
export const STREAM_TIMEOUT_MS = Number(process.env.EXPO_PUBLIC_STREAM_TIMEOUT_MS ?? 180_000);

/** The website, for legal pages and anything the app hands back to the browser. */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? 'https://sanadtechnology.com/').replace(
  /\/+$/,
  '',
);

/** Where the update screen sends people. The store pages, not a scheme: they work everywhere. */
export const APP_STORE_URL =
  process.env.EXPO_PUBLIC_APP_STORE_URL ?? 'https://apps.apple.com/app/id6848199938';
export const PLAY_STORE_URL =
  process.env.EXPO_PUBLIC_PLAY_STORE_URL ??
  'https://play.google.com/store/apps/details?id=com.sanadak.app';
