/**
 * @jest-environment node
 */

import type { NextAuthOptions } from 'next-auth';

jest.mock('next/headers', () => ({ headers: jest.fn() }));
jest.mock('@/config/user-storage', () => ({
  getMergedUserPrivileges: jest.fn(() => []),
  getMergedUserRolesForUser: jest.fn(() => []),
}));
jest.mock('@/lib/audit-logger', () => ({
  auditAuthSuccess: jest.fn(),
  auditLog: jest.fn(),
}));

const google = { GOOGLE_CLIENT_ID: 'google-id', GOOGLE_CLIENT_SECRET: 'google-secret' };
const cognito = {
  COGNITO_CLIENT_ID: 'cognito-id',
  COGNITO_CLIENT_SECRET: 'cognito-secret',
  COGNITO_ISSUER: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_abc',
};

function loadAuthOptions(env: Record<string, string>): NextAuthOptions {
  let options: NextAuthOptions | undefined;
  jest.isolateModules(() => {
    jest.doMock('@/config/env', () => ({ env }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    options = require('../authOptions').authOptions;
  });
  return options!;
}

const providerIds = (options: NextAuthOptions) => options.providers.map((p) => p.id);

describe('authOptions providers', () => {
  it('offers only Google when only Google is configured (existing behavior)', () => {
    expect(providerIds(loadAuthOptions(google))).toEqual(['google']);
  });

  it('offers only Cognito when only Cognito is configured', () => {
    expect(providerIds(loadAuthOptions(cognito))).toEqual(['cognito']);
  });

  it('offers both when both are configured', () => {
    expect(providerIds(loadAuthOptions({ ...google, ...cognito }))).toEqual(['cognito', 'google']);
  });

  it('offers nothing when neither is configured', () => {
    expect(providerIds(loadAuthOptions({}))).toEqual([]);
  });

  it('passes the Cognito issuer through for OpenID discovery', () => {
    const provider = loadAuthOptions(cognito).providers[0] as unknown as {
      wellKnown: string;
      options: { clientId: string; issuer: string };
    };
    expect(provider.options.clientId).toBe('cognito-id');
    expect(provider.wellKnown).toBe(`${cognito.COGNITO_ISSUER}/.well-known/openid-configuration`);
  });

  it('falls back to the email address when a Cognito user has no name', () => {
    const provider = loadAuthOptions(cognito).providers[0] as unknown as {
      options: { profile: (p: Record<string, unknown>) => Record<string, unknown> };
    };
    expect(provider.options.profile({ sub: 'u1', email: 'a@example.com' })).toEqual({
      id: 'u1',
      name: 'a@example.com',
      email: 'a@example.com',
      image: null,
    });
    expect(
      provider.options.profile({ sub: 'u1', email: 'a@example.com', name: 'Ada' }).name,
    ).toBe('Ada');
  });
});
