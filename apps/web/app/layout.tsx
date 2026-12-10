import type { Metadata } from 'next';
import '../../../shared/web-ui/cleanspot.css';

export const metadata: Metadata = {
  title: 'CleanSpot — Civic Waste Intelligence & Verified Cleanups',
  description:
    'Report waste directly onto Google Maps with Dustbin pins, verify cleanups with before/after proof, and earn real EcoRewards.',
};

export default function WebLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Anton&family=JetBrains+Mono:wght@400;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
