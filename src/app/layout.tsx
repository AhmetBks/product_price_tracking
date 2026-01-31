import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fiyat Takip Merkezi',
  description: 'Trendyol ve Hepsiburada ürün fiyatlarını takip et',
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
