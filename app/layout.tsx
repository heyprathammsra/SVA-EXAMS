import type { Metadata, Viewport } from 'next';
import AppSelfHealingBoundary from '@/components/AppSelfHealingBoundary';
import { PwaRuntimeBridge } from '@/components/PwaRuntimeUI';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#1e3a8a',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'School ERP - Student Records & Report Cards',
  description:
    'Comprehensive School ERP for Student Information, Examinations, Excel Marks Entry, Custom Grade Calculation Engine, and Report Card Generation.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SVA ERP',
  },
  icons: {
    icon: '/pwa-192x192.png',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'School ERP - Student Records & Report Cards',
    description:
      'Comprehensive School ERP for Student Information, Examinations, Excel Marks Entry, Custom Grade Calculation Engine, and Report Card Generation.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'School ERP - Student Records & Report Cards',
    description:
      'Comprehensive School ERP for Student Information, Examinations, Excel Marks Entry, Custom Grade Calculation Engine, and Report Card Generation.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full bg-[#F6F7F9]">
      <body className="h-full font-sans antialiased text-slate-900 bg-[#F6F7F9]" suppressHydrationWarning>
        <AppSelfHealingBoundary scope="root" enableGlobalListeners>
          {children}
          <PwaRuntimeBridge />
        </AppSelfHealingBoundary>
      </body>
    </html>
  );
}
