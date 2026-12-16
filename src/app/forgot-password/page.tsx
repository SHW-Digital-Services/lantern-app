import type { Metadata } from 'next';
import AuthPage from '@/components/auth-page';

export const metadata: Metadata = {
  title: 'Reset your password | Lantern',
  description: 'Request a password reset email for your Lantern account.',
};

export default function ForgotPasswordPage() {
  return <AuthPage mode="forgot-password" />;
}
