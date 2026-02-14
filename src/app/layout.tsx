import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fiyat Takip Merkezi',
  description: 'Magaza bazli fiyat ve stok karsilastirma platformu',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
