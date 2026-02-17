import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { scrapeProduct } from '@/lib/scraper';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  const urlSecret = new URL(req.url).searchParams.get('secret');
  const isVercelCron = req.headers.get('x-vercel-cron') === '1';
  const isAuthorized =
    isVercelCron ||
    (!!cronSecret && authHeader === `Bearer ${cronSecret}`) ||
    (!!cronSecret && urlSecret === cronSecret);

  if (!isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const offers = await prisma.offer.findMany({
      include: { product: true, subscriptions: true },
    });

    let updated = 0;
    let errors = 0;
    const alerts: Array<{
      productName: string;
      store: string;
      oldPrice: number;
      newPrice: number;
      url: string;
      subscribers: string[];
    }> = [];

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.ALERT_FROM_EMAIL;

    async function sendPriceDropEmail(payload: {
      to: string;
      productName: string;
      store: string;
      oldPrice: number;
      newPrice: number;
      url: string;
    }) {
      if (!resendApiKey || !fromEmail) return false;

      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [payload.to],
          subject: `Fiyat dustu: ${payload.productName}`,
          html: `<p>${payload.productName} (${payload.store}) icin fiyat dustu.</p>
<p>Eski fiyat: ${payload.oldPrice} TL<br/>Yeni fiyat: ${payload.newPrice} TL</p>
<p><a href="${payload.url}">Teklife git</a></p>`,
        }),
      });

      return result.ok;
    }

    for (const offer of offers) {
      try {
        const scrapedData = await scrapeProduct(offer.url);
        if (!scrapedData) {
          errors++;
          continue;
        }

        const hasPriceChanged = scrapedData.price !== offer.currentPrice;
        const hasStockChanged = scrapedData.inStock !== offer.inStock;

        if (!hasPriceChanged && !hasStockChanged) {
          continue;
        }

        await prisma.offer.update({
          where: { id: offer.id },
          data: {
            oldPrice: hasPriceChanged ? offer.currentPrice : offer.oldPrice,
            currentPrice: scrapedData.price,
            inStock: scrapedData.inStock,
          },
        });

        if (hasPriceChanged) {
          await prisma.priceHistory.create({
            data: {
              offerId: offer.id,
              price: scrapedData.price,
            },
          });

          if (scrapedData.price < offer.currentPrice) {
            const subscribers = offer.subscriptions.map((s) => s.email);
            alerts.push({
              productName: offer.product.name,
              store: offer.store,
              oldPrice: offer.currentPrice,
              newPrice: scrapedData.price,
              url: offer.url,
              subscribers,
            });

            for (const subscriber of subscribers) {
              await sendPriceDropEmail({
                to: subscriber,
                productName: offer.product.name,
                store: offer.store,
                oldPrice: offer.currentPrice,
                newPrice: scrapedData.price,
                url: offer.url,
              });
            }
          }
        }

        updated++;
      } catch (error) {
        console.error(`Offer update failed: ${offer.id}`, error);
        errors++;
      }
    }

    return NextResponse.json({
      success: true,
      stats: {
        total: offers.length,
        updated,
        errors,
      },
      alertsSent: alerts.length,
      alerts,
    });
  } catch (error) {
    console.error('Cron route fatal error:', error);
    return NextResponse.json({ error: 'Islem basarisiz' }, { status: 500 });
  }
}
