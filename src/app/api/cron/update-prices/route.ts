import 'dotenv/config';
import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { scrapeProduct } from '@/lib/scraper';

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString,
  max: 1,  // Minimal pool size for development
  min: 0,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000,
});
const adapter = new PrismaPg(pool);

const globalForPrisma = global as unknown as { prisma: PrismaClient };
const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({ adapter });
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export const runtime = 'nodejs'; // Vercel için uzun işlemler

export async function GET(req: Request) {
  // Vercel Cron gizli token doğrulama
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    console.log('[CRON] Starting price update job...');
    const products = await prisma.product.findMany();
    
    let updated = 0;
    let errors = 0;
    const priceDropped: any[] = [];

    for (const product of products) {
      try {
        // Ürünü tarayıp yeni fiyatı al
        const scrapedData = await scrapeProduct(product.url);
        
        if (!scrapedData) {
          errors++;
          continue;
        }

        // Fiyat değiştiyse güncelle
        if (scrapedData.price !== product.currentPrice) {
          const oldPrice = product.currentPrice;
          
          // Veritabanını güncelle
          await prisma.product.update({
            where: { id: product.id },
            data: {
              oldPrice: oldPrice,
              currentPrice: scrapedData.price,
              name: scrapedData.title,
            },
          });

          // Fiyat geçmişine ekle
          await prisma.priceHistory.create({
            data: {
              price: scrapedData.price,
              productId: product.id,
            },
          });

          updated++;

          // Fiyat düştüyse kaydıkelim (bildirim gönderilecek)
          if (scrapedData.price < oldPrice) {
            const discount = ((oldPrice - scrapedData.price) / oldPrice * 100).toFixed(1);
            priceDropped.push({
              id: product.id,
              name: product.name,
              oldPrice,
              newPrice: scrapedData.price,
              discountPercent: discount,
              url: product.url,
            });
          }
        }
      } catch (productError) {
        console.error(`Error scraping product ${product.id}:`, productError);
        errors++;
      }
    }

    // TODO: Fiyat düşen ürünler için bildirim gönder (Resend/SendGrid)
    if (priceDropped.length > 0) {
      console.log(`[CRON] Price drops detected: ${priceDropped.length}`);
      // Email gönderme mantığı buraya gelecek
    }

    return NextResponse.json({
      success: true,
      message: `Updated ${updated} products, ${errors} errors`,
      priceDropped,
      totalProducts: products.length,
    });
  } catch (error) {
    console.error('[CRON] Error:', error);
    return NextResponse.json(
      { error: 'Cron job failed', details: String(error) },
      { status: 500 }
    );
  }
}
