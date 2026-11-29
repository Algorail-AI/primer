import {
  authConfigIssues,
  isCognitoAuthConfigured,
  isGoogleAuthConfigured,
} from '../authProviderConfig';

const google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
const cognito = {
  COGNITO_CLIENT_ID: 'id',
  COGNITO_CLIENT_SECRET: 'secret',
  COGNITO_ISSUER: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_abc',
};

describe('authProviderConfig', () => {
  describe('provider detection', () => {
    it('detects a complete Google configuration', () => {
      expect(isGoogleAuthConfigured(google)).toBe(true);
      expect(isGoogleAuthConfigured({ GOOGLE_CLIENT_ID: 'id' })).toBe(false);
      expect(isGoogleAuthConfigured({ ...google, GOOGLE_CLIENT_SECRET: '' })).toBe(false);
    });

    it('detects a complete Cognito configuration', () => {
      expect(isCognitoAuthConfigured(cognito)).toBe(true);
      expect(isCognitoAuthConfigured({ ...cognito, COGNITO_ISSUER: undefined })).toBe(false);
      expect(isCognitoAuthConfigured({})).toBe(false);
    });
  });

  describe('authConfigIssues', () => {
    it('requires the Google settings when Cognito is not configured (existing behavior)', () => {
      expect(authConfigIssues({})).toEqual([
        { path: 'GOOGLE_CLIENT_ID', message: 'GOOGLE_CLIENT_ID is required' },
        { path: 'GOOGLE_CLIENT_SECRET', message: 'GOOGLE_CLIENT_SECRET is required' },
      ]);
      expect(authConfigIssues(google)).toEqual([]);
    });

    it('does not require Google settings when Cognito is fully configured', () => {
      expect(authConfigIssues(cognito)).toEqual([]);
    });

    it('accepts both providers configured at once', () => {
      expect(authConfigIssues({ ...google, ...cognito })).toEqual([]);
    });

    it('reports the missing pieces of a partial Cognito configuration', () => {
      expect(authConfigIssues({ ...google, COGNITO_CLIENT_ID: 'id' })).toEqual([
        {
          path: 'COGNITO_CLIENT_SECRET',
          message: 'COGNITO_CLIENT_SECRET is required when using Cognito sign-in',
        },
        {
          path: 'COGNITO_ISSUER',
          message: 'COGNITO_ISSUER is required when using Cognito sign-in',
        },
      ]);
    });

    it('reports a half-configured Google setup alongside Cognito', () => {
      expect(authConfigIssues({ ...cognito, GOOGLE_CLIENT_ID: 'id' })).toEqual([
        {
          path: 'GOOGLE_CLIENT_SECRET',
          message: 'GOOGLE_CLIENT_SECRET is required when the other Google sign-in variable is set',
        },
      ]);
    });
  });
});
