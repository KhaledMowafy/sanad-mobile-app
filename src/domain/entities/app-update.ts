/**
 * Whether this copy of the app must be updated from the store before it can be used, as
 * `GET /app/update` decides from the version the app sends with every request. The minimum is the
 * oldest version the server still lets run on this platform, or null where it sets none.
 */
export interface AppUpdate {
  readonly required: boolean;
  readonly minimumVersion: string | null;
}
