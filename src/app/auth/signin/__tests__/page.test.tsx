/**
 * @jest-environment jsdom
 */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getProviders, signIn } from 'next-auth/react';

import SignIn from '../page';

jest.mock('next-auth/react', () => ({
  getProviders: jest.fn(),
  signIn: jest.fn(),
}));
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('returnUrl=%2Fplay%2Fdemo'),
}));
jest.mock('@/app/components/PrimerBackground', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/lib/devAuth', () => ({ isDevAuthBypassEnabled: () => false }));

const mockGetProviders = getProviders as jest.Mock;
const mockSignIn = signIn as jest.Mock;

const provider = (id: string, name: string) => ({
  id,
  name,
  type: 'oauth',
  signinUrl: `/api/auth/signin/${id}`,
  callbackUrl: `/api/auth/callback/${id}`,
});

describe('Sign-in page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the Google button when Google is configured (existing behavior)', async () => {
    mockGetProviders.mockResolvedValue({ google: provider('google', 'Google') });
    render(<SignIn />);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Google' }));
    expect(mockSignIn).toHaveBeenCalledWith('google', { callbackUrl: '/play/demo' });
  });

  it('shows a plain sign-in button for Cognito', async () => {
    mockGetProviders.mockResolvedValue({ cognito: provider('cognito', 'Cognito') });
    render(<SignIn />);

    // A disabled "Sign in" placeholder shows while providers load.
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockSignIn).toHaveBeenCalledWith('cognito', { callbackUrl: '/play/demo' });
  });

  it('shows one button per provider when several are configured', async () => {
    mockGetProviders.mockResolvedValue({
      cognito: provider('cognito', 'Cognito'),
      google: provider('google', 'Google'),
    });
    render(<SignIn />);

    expect(await screen.findByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('explains when no sign-in option could be loaded', async () => {
    mockGetProviders.mockResolvedValue(null);
    render(<SignIn />);

    expect(await screen.findByText(/Sign-in isn.t available right now/)).toBeInTheDocument();
    expect(mockSignIn).not.toHaveBeenCalled();
  });
});
