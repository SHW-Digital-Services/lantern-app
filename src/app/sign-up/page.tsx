import type { Metadata } from 'next';
import AuthPage from '@/components/auth-page';

export const metadata: Metadata = {
  title: 'Create an account | Lantern',
  description: 'Join Lantern with an email and password to find LGBTQ+ community near you.',
};

export default function SignUpPage() {
  return <AuthPage mode="sign-up" />;
}
