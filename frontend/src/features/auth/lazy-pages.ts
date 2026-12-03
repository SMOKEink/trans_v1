import { lazy } from 'react';

// Each page is its own JavaScript file, downloaded only when the visitor opens it.
export const LoginPage = lazy(() => import('./LoginPage'));
export const SignupPage = lazy(() => import('./SignupPage'));
export const SecurityPage = lazy(() => import('./SecurityPage'));
export const TwoFactorLoginPage = lazy(() => import('../two-factor/TwoFactorLoginPage'));
