import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'HudsNotes',
    short_name: 'HudsNotes',
    description: 'Catatan cepat lintas perangkat dengan tabel Comic Sans dan kanvas coret-coret.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF9F6',
    theme_color: '#9A5400',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/hudsnotes-icon.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
