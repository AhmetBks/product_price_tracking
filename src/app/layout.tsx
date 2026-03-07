import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fiyat Takip Merk  ezi',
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
