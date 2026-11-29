/**
 * Which sign-in providers are configured, based on environment variables.
 *
 * Google is the default. Amazon Cognito is used instead when any COGNITO_*
 * variable is set, in which case all three Cognito variables are required and
 * the Google variables become optional. If both are fully configured, both
 * sign-in options are offered.
 *
 * Kept free of imports so it can be used from env validation, the NextAuth
 * configuration, and the Edge runtime alike.
 */

export interface AuthProviderEnv {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  COGNITO_CLIENT_ID?: string;
  COGNITO_CLIENT_SECRET?: string;
  COGNITO_ISSUER?: string;
}

export const GOOGLE_AUTH_VARS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const;
export const COGNITO_AUTH_VARS = ['COGNITO_CLIENT_ID', 'COGNITO_CLIENT_SECRET', 'COGNITO_ISSUER'] as const;

const isSet = (value: string | undefined): boolean => !!value && value.length > 0;

export function isGoogleAuthConfigured(env: AuthProviderEnv): boolean {
  return GOOGLE_AUTH_VARS.every((key) => isSet(env[key]));
}

export function isCognitoAuthConfigured(env: AuthProviderEnv): boolean {
  return COGNITO_AUTH_VARS.every((key) => isSet(env[key]));
}

export interface AuthConfigIssue {
  path: string;
  message: string;
}

/**
 * Lists missing sign-in settings. An empty list means at least one provider
 * is fully configured and no provider is half-configured.
 */
export function authConfigIssues(env: AuthProviderEnv): AuthConfigIssue[] {
  const cognitoRequested = COGNITO_AUTH_VARS.some((key) => isSet(env[key]));

  if (cognitoRequested) {
    return COGNITO_AUTH_VARS.filter((key) => !isSet(env[key])).map((key) => ({
      path: key,
      message: `${key} is required when using Cognito sign-in`,
    }));
  }

  return GOOGLE_AUTH_VARS.filter((key) => !isSet(env[key])).map((key) => ({
    path: key,
    message: `${key} is required`,
  }));
}
