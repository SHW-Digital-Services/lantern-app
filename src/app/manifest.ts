import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lantern — Manchester & Salford',
    short_name: 'Lantern',
    description: 'From new places to familiar faces and safe spaces.',
    start_url: '/',
    display: 'standalone',
    background_color: '#E8F0DB',
    theme_color: '#183A1D',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}