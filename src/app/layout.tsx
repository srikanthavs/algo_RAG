import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'algoRAG — Solenis GSS Internal',
  description: 'Internal AI assistant for Algoleap supply chain SOPs and process documents',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
