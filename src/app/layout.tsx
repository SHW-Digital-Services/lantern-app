import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Lantern — Good things happen together',
  description: 'Find your people through small plans and welcoming places near you.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Lantern',
  },
};

export const viewport: Viewport = {
  themeColor: '#183A1D',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
