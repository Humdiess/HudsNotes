import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Cinzel, Comic_Neue, Cormorant_Garamond, Plus_Jakarta_Sans } from 'next/font/google';
import { ThemeProvider, type ThemeMode } from '@/components/ThemeProvider';
import 'katex/dist/katex.min.css';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const comicNeue = Comic_Neue({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-comic-neue',
  display: 'swap',
});

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-cinzel',
  display: 'swap',
});

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'HudsNotes',
  description: 'Catatan cepat lintas perangkat dengan tabel Comic Sans dan kanvas coret-coret.',
  applicationName: 'HudsNotes',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'HudsNotes',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAF9F6' },
    { media: '(prefers-color-scheme: dark)', color: '#141416' },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const savedTheme = cookieStore.get('hudsnotes_theme')?.value;
  const initialTheme: ThemeMode = savedTheme === 'dark' ? 'dark' : 'light';

  return (
    <html
      lang="id"
      data-theme={initialTheme}
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${comicNeue.variable} ${cinzel.variable} ${cormorant.variable}`}
    >
      <body className="antialiased" suppressHydrationWarning>
        <a href="#main-content" className="skip-link">
          Langsung ke editor catatan
        </a>
        <ThemeProvider initialTheme={initialTheme}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
