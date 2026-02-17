import * as cheerio from 'cheerio';

export interface ProductData {
  title: string;
  price: number;
  store: string;
  inStock: boolean;
  image?: string;
  category?: string;
}

export type SupportedStore = 'trendyol' | 'hepsiburada' | 'amazon' | 'pazarama';
export type SearchCandidate = {
  title: string;
  url: string;
};

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
};

function parsePrice(value?: string | null): number | null {
  if (!value) return null;
  const normalized = value
    .replace(/\s/g, '')
    .replace(/TL|\u20BA|TRY/gi, '')
    .replace(/\./g, '')
    .replace(',', '.')
    .replace(/[^\d.]/g, '');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePriceFromRegex(html: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match?.[1]) continue;
    const price = parsePrice(match[1]);
    if (price) return price;
  }
  return null;
}

function extractAmazonPrice(html: string, $: cheerio.CheerioAPI): number | null {
  const selectorPrice = parsePrice($('.a-price .a-offscreen').first().text());
  if (selectorPrice) return selectorPrice;

  return parsePriceFromRegex(html, [
    /"priceToPay"\s*:\s*\{[^}]*"amount"\s*:\s*([0-9.]+)/i,
    /"displayPrice"\s*:\s*"([^"]+)"/i,
    /"priceAmount"\s*:\s*([0-9.]+)/i,
  ]);
}

function extractHepsiburadaPrice(html: string, $: cheerio.CheerioAPI): number | null {
  const selectorPrice =
    parsePrice($('[data-test-id="price-current-price"]').first().text()) ||
    parsePrice($('.price-value').first().text());
  if (selectorPrice) return selectorPrice;

  return parsePriceFromRegex(html, [
    /"price"\s*:\s*\{\s*"value"\s*:\s*"?([0-9.,]+)"?/i,
    /"finalPrice"\s*:\s*"?([0-9.,]+)"?/i,
    /"productPrice"\s*:\s*"?([0-9.,]+)"?/i,
  ]);
}

function getStoreFromUrl(productUrl: string): string {
  const hostname = new URL(productUrl).hostname.replace(/^www\./, '').toLowerCase();
  if (hostname.includes('trendyol')) return 'Trendyol';
  if (hostname.includes('hepsiburada')) return 'Hepsiburada';
  if (hostname.includes('n11')) return 'n11';
  if (hostname.includes('amazon')) return 'Amazon';
  if (hostname.includes('pazarama')) return 'Pazarama';
  return hostname.split('.')[0] || 'Bilinmiyor';
}

function getMeta($: cheerio.CheerioAPI, key: string): string | undefined {
  return (
    $(`meta[property="${key}"]`).attr('content') ||
    $(`meta[name="${key}"]`).attr('content') ||
    undefined
  );
}

function parseJsonLd($: cheerio.CheerioAPI): Partial<ProductData> {
  const scripts = $('script[type="application/ld+json"]')
    .map((_, el) => $(el).text())
    .get();

  for (const raw of scripts) {
    try {
      const json = JSON.parse(raw);
      const items = Array.isArray(json) ? json : [json];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
        const availability = String(offer?.availability || '').toLowerCase();
        const price = parsePrice(String(offer?.price ?? ''));
        const title = typeof item.name === 'string' ? item.name.trim() : undefined;
        const image =
          typeof item.image === 'string'
            ? item.image
            : Array.isArray(item.image)
              ? item.image[0]
              : undefined;
        const category = typeof item.category === 'string' ? item.category : undefined;
        const inStock = !availability || availability.includes('instock');
        if (title || price) {
          return {
            title,
            price: price ?? undefined,
            image,
            category,
            inStock,
          };
        }
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }

  return {};
}

export async function scrapeProduct(url: string): Promise<ProductData | null> {
  try {
    const response = await fetch(url, {
      headers: DEFAULT_HEADERS,
      cache: 'no-store',
      redirect: 'follow',
    });

    if (!response.ok) return null;
    const html = await response.text();
    if (/captcha|robot check|security check/i.test(html)) {
      return null;
    }

    const $ = cheerio.load(html);

    const store = getStoreFromUrl(url);
    const jsonLd = parseJsonLd($);

    const title =
      jsonLd.title ||
      getMeta($, 'og:title') ||
      $('h1').first().text().trim() ||
      'Urun';

    const image =
      jsonLd.image ||
      getMeta($, 'og:image') ||
      $('img').first().attr('src') ||
      undefined;

    const category =
      jsonLd.category ||
      getMeta($, 'product:category') ||
      getMeta($, 'category') ||
      undefined;

    const storeSpecificPrice =
      store === 'Amazon'
        ? extractAmazonPrice(html, $)
        : store === 'Hepsiburada'
          ? extractHepsiburadaPrice(html, $)
          : null;

    const candidatePrices = [
      storeSpecificPrice,
      jsonLd.price,
      parsePrice(getMeta($, 'product:price:amount')),
      parsePrice(getMeta($, 'twitter:data1')),
      parsePrice($('.prc-dsc').first().text()),
      parsePrice($('.price-value').first().text()),
      parsePrice($('[data-test-id="price-current-price"]').first().text()),
      parsePrice($('.a-price .a-offscreen').first().text()),
      parsePrice($('#corePrice_feature_div .a-offscreen').first().text()),
      parsePrice($('[itemprop="price"]').attr('content')),
      parsePrice($('.product-price').first().text()),
      parsePrice($('[class*="price"]').first().text()),
    ];

    const price = candidatePrices.find((value) => typeof value === 'number' && value > 0) || null;
    if (!price) return null;

    const outOfStockText = $('body').text().toLowerCase();
    const outOfStockKeywords = ['stokta yok', 'tukendi', 'out of stock', 'currently unavailable', 'mevcut degil'];
    const outOfStockByText = outOfStockKeywords.some((keyword) => outOfStockText.includes(keyword));

    return {
      title,
      price,
      store,
      image,
      category,
      inStock: jsonLd.inStock ?? !outOfStockByText,
    };
  } catch (error) {
    console.error(`Scrape failed: ${url}`, error);
    return null;
  }
}

function buildSearchUrl(query: string, store: SupportedStore): string {
    const q = encodeURIComponent(query.trim());
  switch (store) {
    case 'trendyol':
      return `https://www.trendyol.com/sr?q=${q}`;
    case 'hepsiburada':
      return `https://www.hepsiburada.com/ara?q=${q}`;
    case 'amazon':
      return `https://www.amazon.com.tr/s?k=${q}`;
    case 'pazarama':
      return `https://www.pazarama.com/arama?q=${q}`;
  }
}

function toAbsoluteUrl(base: string, href?: string): string | null {
  if (!href) return null;
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

export async function findProductUrlByQuery(
  query: string,
  store: SupportedStore,
): Promise<string | null> {
  const candidates = await findProductCandidatesByQuery(query, store);
  return candidates[0]?.url ?? null;
}

export async function findProductCandidatesByQuery(
  query: string,
  store: SupportedStore,
): Promise<SearchCandidate[]> {
  const searchUrl = buildSearchUrl(query, store);
  try {
    const response = await fetch(searchUrl, {
      headers: DEFAULT_HEADERS,
      cache: 'no-store',
      redirect: 'follow',
    });

    if (!response.ok) return [];
    const html = await response.text();
    const $ = cheerio.load(html);

    const selectorsByStore: Record<SupportedStore, string[]> = {
      trendyol: ['a[href*="-p-"]'],
      hepsiburada: ['a[data-test-id="product-card-link"]', 'a[href*="-p-"]'],
      amazon: ['a.a-link-normal.s-no-outline[href*="/dp/"]', 'a[href*="/dp/"]'],
      pazarama: ['a[href*="/urun/"]', 'a[href*="/product/"]'],
    };

    const results: SearchCandidate[] = [];
    const seen = new Set<string>();

    for (const selector of selectorsByStore[store]) {
      $(selector).each((_, el) => {
        if (results.length >= 5) return false;
        const href = $(el).attr('href');
        const absolute = toAbsoluteUrl(searchUrl, href);
        if (!absolute || seen.has(absolute)) return;

        const rawTitle =
          $(el).attr('title') ||
          $(el).attr('aria-label') ||
          $(el).text() ||
          $(el).find('img').attr('alt') ||
          '';
        const title = rawTitle.replace(/\s+/g, ' ').trim();
        if (!title) return;

        seen.add(absolute);
        results.push({ title, url: absolute });
      });
      if (results.length >= 5) break;
    }

    return results;
  } catch (error) {
    console.error('Search url resolution failed:', { query, store, error });
    return [];
  }
}
