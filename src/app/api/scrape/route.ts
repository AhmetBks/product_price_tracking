import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { findProductUrlByQuery, scrapeProduct, type SupportedStore } from '@/lib/scraper';
import { Prisma } from '@prisma/client';

function normalizeProductName(name: string): string {
  return name
    .toLocaleLowerCase('tr-TR')
    .replace(/[()\-_/,+]/g, ' ')
    .replace(/\b(trendyol|hepsiburada|amazon|n11|pazarama|satici|resmi|magaza)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/\|.*$/, '')
    .trim();
}

function buildTokenSet(input: string): Set<string> {
  const stopWords = new Set(['ve', 'ile', 'icin', 'the', 'for', 'bir', 'adet', 'gb', 'tb']);
  return new Set(
    normalizeProductName(input)
      .split(' ')
      .filter((token) => token.length > 2 && !stopWords.has(token)),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

async function findBestMatchingProduct(scrapedTitle: string) {
  const targetTokens = buildTokenSet(scrapedTitle);
  const candidates = await prisma.product.findMany({
    select: { id: true, name: true },
    take: 300,
    orderBy: { updatedAt: 'desc' },
  });

  let bestMatch: { id: string; score: number } | null = null;

  for (const candidate of candidates) {
    const candidateTokens = buildTokenSet(candidate.name);
    const score = jaccardSimilarity(targetTokens, candidateTokens);
    if (!bestMatch || score > bestMatch.score) {
      bestMatch = { id: candidate.id, score };
    }
  }

  if (bestMatch && bestMatch.score >= 0.55) {
    return prisma.product.findUnique({ where: { id: bestMatch.id } });
  }

  return null;
}

function normalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  parsed.hash = '';
  const urlWithoutQueryNoise = new URL(parsed.toString());
  urlWithoutQueryNoise.searchParams.delete('utm_source');
  urlWithoutQueryNoise.searchParams.delete('utm_medium');
  urlWithoutQueryNoise.searchParams.delete('utm_campaign');
  return urlWithoutQueryNoise.toString().replace(/\/$/, '');
}

function isSupportedStore(value: string): value is SupportedStore {
  return ['trendyol', 'hepsiburada', 'amazon', 'pazarama'].includes(value);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const autoMatchStores = body?.autoMatchStores !== false;

    const rawUrl = String(body?.url || '').trim();
    const searchQuery = String(body?.query || '').trim();
    const rawStore = String(body?.store || '').trim().toLocaleLowerCase('tr-TR');

    let resolvedUrl = rawUrl;
    let searchMode = false;

    if (!resolvedUrl) {
      if (!searchQuery || !rawStore) {
        return NextResponse.json(
          { error: 'URL veya (urun arama + magaza) zorunlu' },
          { status: 400 },
        );
      }

      if (!isSupportedStore(rawStore)) {
        return NextResponse.json({ error: 'Desteklenmeyen magaza secimi' }, { status: 400 });
      }

      const foundUrl = await findProductUrlByQuery(searchQuery, rawStore);
      if (!foundUrl) {
        return NextResponse.json(
          { error: 'Bu magazada arama sonucu bulunamadi' },
          { status: 404 },
        );
      }

      resolvedUrl = foundUrl;
      searchMode = true;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(resolvedUrl);
    } catch {
      return NextResponse.json({ error: 'Gecersiz URL' }, { status: 400 });
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return NextResponse.json({ error: 'Sadece http/https destekleniyor' }, { status: 400 });
    }

    const normalizedUrl = normalizeUrl(resolvedUrl);
    const scraped = await scrapeProduct(normalizedUrl);
    if (!scraped) {
      return NextResponse.json({ error: 'Urun verisi cekilemedi' }, { status: 422 });
    }

    const productName = normalizeProductName(scraped.title);
    if (!productName) {
      return NextResponse.json({ error: 'Urun adi bulunamadi' }, { status: 422 });
    }

    const existingProduct = autoMatchStores ? await findBestMatchingProduct(scraped.title) : null;

    const product =
      existingProduct ||
      (await prisma.product.upsert({
        where: { name: productName },
        update: {
          image: scraped.image || undefined,
          category: scraped.category || undefined,
        },
        create: {
          name: productName,
          image: scraped.image,
          category: scraped.category || 'Genel',
        },
      }));

    const existingOffer = await prisma.offer.findUnique({ where: { url: normalizedUrl } });

    const offer = await prisma.offer.upsert({
      where: { url: normalizedUrl },
      update: {
        store: scraped.store,
        oldPrice:
          existingOffer && existingOffer.currentPrice !== scraped.price
            ? existingOffer.currentPrice
            : existingOffer?.oldPrice,
        currentPrice: scraped.price,
        inStock: scraped.inStock,
        productId: product.id,
      },
      create: {
        url: normalizedUrl,
        store: scraped.store,
        currentPrice: scraped.price,
        inStock: scraped.inStock,
        productId: product.id,
      },
    });

    if (!existingOffer || existingOffer.currentPrice !== scraped.price) {
      await prisma.priceHistory.create({
        data: {
          price: scraped.price,
          offerId: offer.id,
        },
      });
    }

    return NextResponse.json({
      success: true,
      productId: product.id,
      offerId: offer.id,
      inStock: scraped.inStock,
      currentPrice: scraped.price,
      autoMatchStores,
      normalizedUrl,
      searchMode,
    });
  } catch (error: unknown) {
    console.error('Scrape API error:', error);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2021' || error.code === 'P2022') {
        return NextResponse.json(
          { error: 'Veritabani yapisi guncel degil. Migration calistirin.' },
          { status: 500 },
        );
      }
      if (error.code === 'P2002') {
        return NextResponse.json(
          { error: 'Bu urun zaten kayitli veya benzersiz alan cakismasi var.' },
          { status: 409 },
        );
      }
    }
    return NextResponse.json({ error: 'Beklenmeyen hata' }, { status: 500 });
  }
}
