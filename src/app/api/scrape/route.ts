import 'dotenv/config';
import { NextResponse } from 'next/server';
import puppeteer from 'puppeteer';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Global Prisma instance (production için best practice)
const globalForPrisma = global as unknown as { prisma: PrismaClient };

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString,
  max: 1,  // Minimal pool size for development
  min: 0,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000,
});
const adapter = new PrismaPg(pool);

const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({ adapter });
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export async function POST(request: Request) {
  let browser;
  try {
    const { url } = await request.json();

    // 1. Tarayıcıyı Başlat (Gizli Modda)
    browser = await puppeteer.launch({ 
      headless: true,
      args: [
        '--no-sandbox', 
        '--disable-setuid-sandbox',
        '--window-size=1920,1080'
      ] 
    });
    
    const page = await browser.newPage();
    
    // Gerçek bir kullanıcı tarayıcısı gibi tanıtıyoruz
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // Gerçek bir kullanıcı gibi davranması için detaylı ayarlar
    await page.setViewport({ width: 1920, height: 1080 });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    // Sayfanın kendine gelmesi için 2 saniye zorunlu bekleme
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Sayfanın tamamen yüklenmesini bekle - tüm h1 ve fiyat elementleri görünene kadar
    await page.waitForSelector('h1', { timeout: 10000 }).catch(() => {});
    await page.waitForFunction(
      () => document.querySelector('[class*="price"]') !== null,
      { timeout: 10000 }
    ).catch(() => {});

    // 2. Veriyi Kazı (Seçiciler 2026 güncel yapılarına göre)
    const productData = await page.evaluate(() => {
      const host = window.location.hostname || '';
      const isHepsi = host.includes('hepsiburada');
      const isTrendyol = host.includes('trendyol');

      // 1) JSON-LD deneme (hem Hepsiburada hem Trendyol için genelde mevcut)
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
      for (const script of scripts) {
        try {
          const json = JSON.parse(script.textContent || '{}');
          if (json && (json['@type'] === 'Product' || (Array.isArray(json['@type']) && json['@type'].includes('Product')))) {
            let price = 0;
            if (json.offers?.price) {
              price = parseFloat(String(json.offers.price));
            } else if (Array.isArray(json.offers) && json.offers[0]?.price) {
              price = parseFloat(String(json.offers[0].price));
            } else if (json.offers && typeof json.offers === 'object' && json.offers.priceSpecification?.price) {
              price = parseFloat(String(json.offers.priceSpecification.price));
            }

            const name = json.name || json['@id'] || document.querySelector('h1')?.textContent?.trim() || 'Ürün';
            const store = isHepsi ? 'Hepsiburada' : isTrendyol ? 'Trendyol' : (json.brand?.name || 'Unknown');

            if (price > 0 || name) {
              return { title: name, price: price || 0, store };
            }
          }
        } catch (e) {
          // ignore JSON parse errors
        }
      }

      // 2) Hepsiburada özel seçiciler
      if (isHepsi) {
        const title = document.querySelector('h1, [class*="title"]')?.textContent?.trim();

        // Denenecek seçiciler (Hepsiburada UI'larına göre)
        const hbSelectors = [
          '[data-testid="product-price"]',
          '[data-testid="Price"]',
          '.product-price',
          '.price',
          '.fiyat',
          '[itemprop="price"]',
          'meta[itemprop="price"]'
        ];

        let priceText = '';
        for (const s of hbSelectors) {
          const el = document.querySelector(s);
          if (!el) continue;
          if (el.getAttribute && el.getAttribute('content')) {
            priceText = el.getAttribute('content') || '';
          } else {
            priceText = el.textContent?.trim() || '';
          }
          if (priceText && /\d/.test(priceText)) break;
        }

        // Ayrıca data-price gibi attribute'lara bakalım
        if (!priceText) {
          const anyEl = document.querySelector('[data-price], [data-product-price]');
          if (anyEl) priceText = anyEl.getAttribute('data-price') || anyEl.getAttribute('data-product-price') || anyEl.textContent?.trim() || '';
        }

        // Temizleme (Türk biçimi)
        let cleanPrice = 0;
        if (priceText) {
          const cleaned = priceText.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
          cleanPrice = parseFloat(cleaned) || 0;
        }

        if (title || cleanPrice) return { title: title || 'Ürün', price: cleanPrice, store: 'Hepsiburada' };
      }

      // 3) Trendyol veya genel fallback
      const title = document.querySelector('h1, [class*="title"]')?.textContent?.trim();
      const priceElements = [
        '.prc-dsc',        // Trendyol discounted
        '.prc-slg',        // Trendyol sale
        '[class*="prc"]',
        '[class*="price"]',
        '.product-price',
        '.price'
      ];

      let priceText = '';
      for (const selector of priceElements) {
        const el = document.querySelector(selector);
        if (el) {
          const text = el.getAttribute && el.getAttribute('content') ? el.getAttribute('content') : el.textContent?.trim() || '';
          if (text && /\d/.test(text)) {
            priceText = text;
            break;
          }
        }
      }

      let cleanPrice = 0;
      if (priceText) {
        const cleaned = priceText.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
        cleanPrice = parseFloat(cleaned) || 0;
      }

      if (title) {
        return { title, price: cleanPrice, store: isTrendyol ? 'Trendyol' : 'Unknown' };
      }

      return { title: 'Bulunamadı', price: 0, store: isHepsi ? 'Hepsiburada' : isTrendyol ? 'Trendyol' : 'Unknown' };
    });

    console.log(productData);

    // 3. Veritabanı İşlemi (Upsert: Varsa Güncelle, Yoksa Ekle)
    const savedProduct = await prisma.product.upsert({
      where: { url: url },
      update: {
        currentPrice: productData.price,
        name: productData.title,
        store: productData.store,
      },
      create: {
        url: url,
        name: productData.title,
        currentPrice: productData.price,
        store: productData.store,
      },
    });

    // Fiyat geçmişine de ekleyelim (Grafik çizdirmek için)
    await prisma.priceHistory.create({
      data: {
        price: productData.price,
        productId: savedProduct.id,
      },
    });

    return NextResponse.json({ success: true, product: savedProduct, message: "Ürün takibe alındı!" });

  } catch (error: any) {
    console.error("Scrape Hatası:", error.message);
    return NextResponse.json({ error: "Veri çekilirken hata oluştu: " + error.message }, { status: 500 });
  } finally {
    if (browser) await browser.close();
  }
}