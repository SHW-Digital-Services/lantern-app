import type { Metadata } from 'next';
import AuthPage from '@/components/auth-page';

export const metadata: Metadata = {
  title: 'Choose a new password | Lantern',
  description: 'Choose a new password for your Lantern account.',
};

export default function ResetPasswordPage() {
  return <AuthPage mode="reset-password" />;
}
