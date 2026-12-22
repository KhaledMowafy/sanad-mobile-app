import { describe, expect, it } from 'vitest';
import { isTestServer } from '@/domain/entities/backend-environment';
import { ApiClient } from '@/infrastructure/http/api-client';
import { envelope, fakeFetch, json } from '@/test-support/http';
import { HttpEnvironmentGateway } from './http-environment-gateway';

const gateway = (fetchImpl: typeof fetch, token: string | null = 'a-token-from-another-server') =>
  new HttpEnvironmentGateway(
    new ApiClient({
      baseUrl: 'http://api.test/api',
      timeoutMs: 1000,
      fetch: fetchImpl,
      tokens: { accessToken: async () => token, refresh: async () => null },
    }),
  );

describe('HttpEnvironmentGateway', () => {
  it('reads the deployment the server names, without sending a token', async () => {
    const { fetch, calls } = fakeFetch([json(200, envelope({ environment: 'staging' }))]);
    const result = await gateway(fetch).get();
    expect(result).toEqual({ ok: true, value: { name: 'staging' } });
    expect(calls[0]?.url.pathname).toBe('/api/environment');
    expect(calls[0]?.headers.Authorization ?? calls[0]?.headers.authorization).toBeUndefined();
  });

  it('fails, rather than guessing, on a server from before the route', async () => {
    const { fetch } = fakeFetch([json(404, { status_code: 404, status: 0, message: 'Not Found.', data: null })]);
    const result = await gateway(fetch).get();
    expect(result.ok).toBe(false);
  });
});

describe('isTestServer', () => {
  it('shows the band for anything but production', () => {
    expect(isTestServer({ name: 'staging' })).toBe(true);
    expect(isTestServer({ name: 'development' })).toBe(true);
    expect(isTestServer({ name: 'qa' })).toBe(true);
    expect(isTestServer({ name: 'production' })).toBe(false);
  });

  it('takes a server that has not said for production', () => {
    // Before the route was deployed, and whenever it cannot be reached: no band for real users.
    expect(isTestServer(null)).toBe(false);
  });
});
