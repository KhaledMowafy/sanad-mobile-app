/**
 * Which deployment of the backend the app reached, as `GET /environment` states it:
 * `production`, `staging` or `development`. A name the app does not know is kept as it came, so a
 * new kind of test server still shows as one.
 */
export interface BackendEnvironment {
  readonly name: string;
}

/**
 * Whether to tell the person they are not on the real service. Unknown counts as production: a
 * backend from before the route existed, or one out of reach, is the live one far more often than
 * not, and a test banner in front of real users would be the worse mistake.
 */
export function isTestServer(environment: BackendEnvironment | null): boolean {
  return environment !== null && environment.name !== 'production';
}
