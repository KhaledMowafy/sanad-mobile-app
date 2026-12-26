import { describe, expect, it } from 'vitest';
import { ApiClient } from '@/infrastructure/http/api-client';
import { envelope, fakeFetch, json } from '@/test-support/http';
import { HttpAppUpdateGateway } from './http-app-update-gateway';

const gateway = (fetchImpl: typeof fetch) =>
  new HttpAppUpdateGateway(
    new ApiClient({
      baseUrl: 'http://api.test/api',
      timeoutMs: 1000,
      fetch: fetchImpl,
      tokens: { accessToken: async () => 'an-expired-token', refresh: async () => null },
      clientHeaders: { 'X-Client-Platform': 'ios', 'X-Client-Version': '1.0.8' },
    }),
  );

const answer = (required: boolean, minimum: string) =>
  envelope({ platform: 'IOS', version: '1.0.8', minimum_version: minimum, update_required: required });

describe('HttpAppUpdateGateway', () => {
  it('reads whether this version must update, sending its version and no token', async () => {
    const { fetch, calls } = fakeFetch([json(200, answer(true, '1.0.9'))]);
    const result = await gateway(fetch).check();
    expect(result).toEqual({ ok: true, value: { required: true, minimumVersion: '1.0.9' } });
    expect(calls[0]?.url.pathname).toBe('/api/app/update');
    // The server decides from these headers: without them every app would be let through.
    expect(calls[0]?.headers['X-Client-Platform']).toBe('ios');
    expect(calls[0]?.headers['X-Client-Version']).toBe('1.0.8');
    expect(calls[0]?.headers.Authorization ?? calls[0]?.headers.authorization).toBeUndefined();
  });

  it('takes a blank minimum for none', async () => {
    const { fetch } = fakeFetch([json(200, answer(false, ''))]);
    expect(await gateway(fetch).check()).toEqual({ ok: true, value: { required: false, minimumVersion: null } });
  });

  it('fails, rather than guessing, on a server from before the route', async () => {
    const { fetch } = fakeFetch([json(404, { status_code: 404, status: 0, message: 'Not Found.', data: null })]);
    expect((await gateway(fetch).check()).ok).toBe(false);
  });

  it('fails on an answer that does not say', async () => {
    const { fetch } = fakeFetch([json(200, envelope({ minimum_version: '1.0.9' }))]);
    expect((await gateway(fetch).check()).ok).toBe(false);
  });
});
