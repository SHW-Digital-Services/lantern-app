import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Lantern — Good things happen together',
  description: 'From new places to familiar faces and safe spaces.',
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
