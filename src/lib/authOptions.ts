import { headers } from 'next/headers';
import type { NextAuthOptions } from 'next-auth';
import CognitoProvider, { type CognitoProfile } from 'next-auth/providers/cognito';
import GoogleProvider from 'next-auth/providers/google';
import { Permission, Role } from '@/config/auth';
import { getMergedUserPrivileges, getMergedUserRolesForUser } from '@/config/user-storage';
import { auditAuthSuccess, auditLog } from '@/lib/audit-logger';
import { env } from '@/config/env';
import { isCognitoAuthConfigured, isGoogleAuthConfigured } from '@/lib/authProviderConfig';

const googleAuthConfigured = isGoogleAuthConfigured(env);
const cognitoAuthConfigured = isCognitoAuthConfigured(env);

/**
 * Roles are looked up by email address, so a Cognito sign-in must carry an
 * email address that is not explicitly unverified. (Users the pool itself
 * verified have `email_verified: true`; federated identity providers may omit
 * the claim, which is allowed.)
 */
export function isAcceptableCognitoProfile(profile: unknown): boolean {
  const claims = (profile ?? {}) as { email?: unknown; email_verified?: unknown };
  if (typeof claims.email !== 'string' || claims.email.length === 0) return false;
  return claims.email_verified !== false && claims.email_verified !== 'false';
}

/**
 * Central NextAuth configuration — shared by the App Router API route and
 * `getServerSession` so the session shape (e.g. merged roles/privileges) is
 * identical for API routes, Server Components, and `SessionProvider` hydration.
 *
 * Google is the default sign-in provider. Amazon Cognito is offered when the
 * COGNITO_* variables are set (see `authProviderConfig.ts`).
 */
export const authOptions: NextAuthOptions = {
  providers: [
    ...(cognitoAuthConfigured
      ? [
          CognitoProvider({
            clientId: env.COGNITO_CLIENT_ID!,
            clientSecret: env.COGNITO_CLIENT_SECRET!,
            issuer: env.COGNITO_ISSUER!,
            // Send our own nonce. On a user's first sign-in through a federated
            // provider (e.g. Google), Cognito puts a nonce in the ID token even
            // when the request had none, which fails NextAuth's default check
            // ("nonce mismatch, expected undefined"). With a nonce sent, Cognito
            // returns ours and the check passes.
            checks: ['state', 'nonce'],
            // Cognito users often have no display name (e.g. users invited by
            // an administrator), so fall back to their email address.
            profile(profile: CognitoProfile) {
              return {
                id: profile.sub,
                name: profile.name || profile.email,
                email: profile.email,
                image: profile.picture ?? null,
              };
            },
          }),
        ]
      : []),
    ...(googleAuthConfigured
      ? [
          GoogleProvider({
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
  ],
  pages: {
    signIn: '/auth/signin',
  },
  callbacks: {
    signIn: async ({ user, account, profile }) => {
      if (account?.provider === 'cognito' && !isAcceptableCognitoProfile(profile)) {
        return false;
      }
      if (user?.email) {
        const headersList = await headers();
        const userAgent = headersList.get('user-agent') || 'unknown';

        const auditRequest = {
          headers: new Headers({
            'user-agent': userAgent,
          }),
        };

        await auditAuthSuccess(user.email, auditRequest, {
          provider: account?.provider || 'google',
          providerAccountId: account?.providerAccountId,
        });
      }
      return true;
    },
    session: async ({ session }) => {
      if (session?.user?.email) {
        const privileges: Permission[] = getMergedUserPrivileges(session.user.email);
        const roles: Role[] = getMergedUserRolesForUser(session.user.email);

        return {
          ...session,
          user: {
            ...session.user,
            privileges,
            roles,
          },
        };
      }
      return session;
    },
  },
  events: {
    signOut: async ({ session, token }) => {
      if (session?.user?.email || token?.email) {
        const email = session?.user?.email || token?.email;
        if (email) {
          const headersList = await headers();
          const userAgent = headersList.get('user-agent') || 'unknown';

          const auditRequest = {
            headers: new Headers({
              'user-agent': userAgent,
            }),
          };
          await auditLog('auth.logout', email, auditRequest, {});
        }
      }
    },
  },
};
