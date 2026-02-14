import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

type OfferInput = {
  id: string;
  store?: string;
  url?: string;
  currentPrice?: number;
  oldPrice?: number | null;
  inStock?: boolean;
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    const name = String(body?.name || '').trim();
    const category = String(body?.category || '').trim();
    const image = String(body?.image || '').trim();
    const offers = (Array.isArray(body?.offers) ? body.offers : []) as OfferInput[];

    if (!id || !name) {
      return NextResponse.json({ error: 'Urun id ve urun adi zorunlu' }, { status: 400 });
    }

    const existingOffers = await prisma.offer.findMany({
      where: { productId: id },
      select: { id: true },
    });
    const allowedOfferIds = new Set(existingOffers.map((offer) => offer.id));

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name,
          category: category || null,
          image: image || null,
        },
      });

      for (const input of offers) {
        if (!input?.id || !allowedOfferIds.has(input.id)) continue;

        const currentPrice = Number(input.currentPrice);
        const oldPrice =
          input.oldPrice === null || input.oldPrice === undefined ? null : Number(input.oldPrice);

        if (!Number.isFinite(currentPrice) || currentPrice <= 0) continue;

        await tx.offer.update({
          where: { id: input.id },
          data: {
            store: input.store ? String(input.store).trim() : undefined,
            url: input.url ? String(input.url).trim() : undefined,
            currentPrice,
            oldPrice: oldPrice !== null && Number.isFinite(oldPrice) ? oldPrice : null,
            inStock: typeof input.inStock === 'boolean' ? input.inStock : undefined,
          },
        });

        await tx.priceHistory.create({
          data: {
            offerId: input.id,
            price: currentPrice,
          },
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Admin update error:', error);
    return NextResponse.json({ error: 'Guncelleme basarisiz' }, { status: 500 });
  }
}
