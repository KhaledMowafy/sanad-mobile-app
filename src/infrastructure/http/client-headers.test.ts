import { describe, expect, it } from 'vitest';
import { clientHeadersFor } from './client-headers';

describe('clientHeadersFor', () => {
  it('names the phone and the app version', () => {
    expect(clientHeadersFor('ios', '1.0.8')).toEqual({
      'X-Client-Platform': 'ios',
      'X-Client-Version': '1.0.8',
    });
    expect(clientHeadersFor('android', '1.0.8')).toEqual({
      'X-Client-Platform': 'android',
      'X-Client-Version': '1.0.8',
    });
  });

  it('still names the phone without a version', () => {
    expect(clientHeadersFor('android', undefined)).toEqual({ 'X-Client-Platform': 'android' });
  });

  it('sends nothing from anything but a phone', () => {
    expect(clientHeadersFor('web', '1.0.8')).toEqual({});
    expect(clientHeadersFor('windows', '1.0.8')).toEqual({});
  });
});
