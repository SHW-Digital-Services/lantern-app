import type { Metadata } from 'next';
import AuthPage from '@/components/auth-page';

export const metadata: Metadata = {
  title: 'Sign in | Lantern',
  description: 'Sign in to Lantern with your email and password.',
};

export default function SignInPage() {
  return <AuthPage mode="sign-in" />;
}
