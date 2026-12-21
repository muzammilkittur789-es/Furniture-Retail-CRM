import type { Metadata } from 'next';
import { Outfit } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
  weight: ['300', '400', '500', '600', '700', '800'],
});

const APP_BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://wisemantech.vercel.app';

export const metadata: Metadata = {
  title: 'Furniture OS | Showroom Management Operating System',
  description:
    'Multi-tenant Operating System for Luxury Furniture Showrooms: digital catalog, instant WhatsApp quotations, A4 PDFs, and staff attribution.',
  metadataBase: new URL(APP_BASE_URL),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'Furniture OS | Showroom Management Operating System',
    description: 'Luxury furniture showroom catalog and digital quotation system.',
    url: APP_BASE_URL,
    siteName: 'Furniture OS',
    locale: 'en_IN',
    type: 'website',
  },
  icons: {
    icon: [
      { url: '/favicon.ico?v=5', sizes: 'any' },
      { url: '/icon-192.png?v=5', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=5', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico?v=5',
    apple: [
      { url: '/apple-icon.png?v=5', sizes: '180x180', type: 'image/png' },
    ],
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Furniture OS',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${outfit.variable} h-full antialiased`}>
      <body className={`${outfit.className} min-h-full flex flex-col bg-[#F4F7FB] text-[#0F172A] selection:bg-indigo-500/20 selection:text-indigo-950`}>
        {children}
      </body>
    </html>
  );
}
