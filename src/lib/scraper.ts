import * as cheerio from 'cheerio';
import puppeteer from 'puppeteer-extra';
import type { Browser } from 'puppeteer';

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

let cachedBrowser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (cachedBrowser?.isConnected?.()) {
    return cachedBrowser;
  }

  cachedBrowser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  return cachedBrowser;
}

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

function extractTrendyolPrice(html: string, $: cheerio.CheerioAPI): number | null {
  const selectorPrice =
    parsePrice($('.prc-dsc').first().text()) ||
    parsePrice($('[class*="price"]').first().text());
  if (selectorPrice) return selectorPrice;

  return parsePriceFromRegex(html, [
    /"price"\s*:\s*([0-9.,]+)/i,
    /"salePrice"\s*:\s*([0-9.]+)/i,
    /"originalPrice"\s*:\s*([0-9.]+)/i,
    /"discountedPrice"\s*:\s*"?([0-9.,]+)"?/i,
  ]);
}

function extractPazaramaPrice(html: string, $: cheerio.CheerioAPI): number | null {
  const selectorPrice =
    parsePrice($('.price-value').first().text()) ||
    parsePrice($('[class*="price"]').first().text());
  if (selectorPrice) return selectorPrice;

  return parsePriceFromRegex(html, [
    /"price"\s*:\s*"?([0-9.,]+)"?/i,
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
          : store === 'Trendyol'
            ? extractTrendyolPrice(html, $)
            : store === 'Pazarama'
              ? extractPazaramaPrice(html, $)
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
  try {
    const searchUrl = buildSearchUrl(query, store);
    const browser = await getBrowser();
    const page = await browser.newPage();

    try {
      await page.setUserAgent(DEFAULT_HEADERS['User-Agent']);
      
      // Set additional headers for better results
      await page.setExtraHTTPHeaders({
        ...DEFAULT_HEADERS,
        'Accept-Encoding': 'gzip, deflate, br',
        Connection: 'keep-alive',
      });

      await page.goto(searchUrl, { 
        waitUntil: 'networkidle2', 
        timeout: 20000 
      });

      // Close any popups or accept cookies for Amazon
      if (store === 'amazon') {
        try {
          await page.evaluate(() => {
            const acceptButton = document.querySelector('[data-action-type="DISMISS"]');
            if (acceptButton) (acceptButton as any).click();
          });
          await page.waitForTimeout(500);
        } catch {
          // Ignore if no popup found
        }
      }

      // Scroll to ensure content is loaded
      await page.evaluate(() => {
        for (let i = 0; i < 3; i++) {
          window.scrollBy(0, window.innerHeight * 0.8);
        }
      });
      await page.waitForTimeout(1500);

      // Get the full HTML
      const html = await page.content();
      const $ = cheerio.load(html);

      const candidates: SearchCandidate[] = [];
      const seen = new Set<string>();

      if (store === 'amazon') {
        // Look for all product containers and extract links
        $('div[data-component-type="s-search-result"]').each((index) => {
          if (candidates.length >= 5) return;
          const link = $(this).find('h2 a').first();
          const href = link.attr('href');
          const title = link.attr('title') || link.text().trim();

          if (href && title && !seen.has(href)) {
            try {
              const fullUrl = new URL(href, searchUrl).toString();
              seen.add(fullUrl);
              candidates.push({
                url: fullUrl,
                title: title.substring(0, 100),
              });
            } catch {
              // Invalid URL
            }
          }
        });

        // Backup: look for any links with /dp/ in them
        if (candidates.length < 3) {
          $('a[href*="/dp/"]').each((index) => {
            if (candidates.length >= 5) return;
            const href = $(this).attr('href');
            const title = $(this).attr('title') || $(this).text().trim();

            if (href && title && title.length > 3 && !seen.has(href)) {
              try {
                const fullUrl = new URL(href, searchUrl).toString();
                if (!seen.has(fullUrl)) {
                  seen.add(fullUrl);
                  candidates.push({
                    url: fullUrl,
                    title: title.substring(0, 100),
                  });
                }
              } catch {
                // Invalid URL
              }
            }
          });
        }
      } else if (store === 'pazarama') {
        // Look for product links
        $('a[href*="/urun/"]').each((index) => {
          if (candidates.length >= 5) return;
          const href = $(this).attr('href');
          const title = $(this).attr('title') || $(this).find('img').attr('alt') || $(this).text().trim();

          if (href && title && !seen.has(href)) {
            try {
              const fullUrl = new URL(href, searchUrl).toString();
              seen.add(fullUrl);
              candidates.push({
                url: fullUrl,
                title: title.substring(0, 100),
              });
            } catch {
              // Invalid URL
            }
          }
        });

        // Backup: look for any product cards
        if (candidates.length < 3) {
          $('.productCard, [class*="product-card"]').each((index) => {
            if (candidates.length >= 5) return;
            const link = $(this).find('a').first();
            const href = link.attr('href');
            const title = link.attr('title') || link.text().trim() || link.find('img').attr('alt');

            if (href && title && !seen.has(href)) {
              try {
                const fullUrl = new URL(href, searchUrl).toString();
                if (!seen.has(fullUrl)) {
                  seen.add(fullUrl);
                  candidates.push({
                    url: fullUrl,
                    title: title.substring(0, 100),
                  });
                }
              } catch {
                // Invalid URL
              }
            }
          });
        }
      } else if (store === 'hepsiburada') {
        $('a[href*="/p/"]').each((index) => {
          if (candidates.length >= 5) return;
          const href = $(this).attr('href');
          const title = $(this).attr('title') || $(this).text().trim();

          if (href && title && !seen.has(href)) {
            try {
              const fullUrl = new URL(href, searchUrl).toString();
              seen.add(fullUrl);
              candidates.push({
                url: fullUrl,
                title: title.substring(0, 100),
              });
            } catch {
              // Invalid URL
            }
          }
        });
      } else if (store === 'trendyol') {
        $('a[href*="-p-"]').each((index) => {
          if (candidates.length >= 5) return;
          const href = $(this).attr('href');
          const title = $(this).attr('title') || $(this).text().trim();

          if (href && title && !seen.has(href)) {
            try {
              const fullUrl = new URL(href, searchUrl).toString();
              seen.add(fullUrl);
              candidates.push({
                url: fullUrl,
                title: title.substring(0, 100),
              });
            } catch {
              // Invalid URL
            }
          }
        });
      }

      console.log(`Found ${candidates.length} products for ${store}:`, query);
      return candidates;
    } finally {
      await page.close();
    }
  } catch (error) {
    console.error(`Search failed: ${query} on ${store}`, error);
    return [];
  }
}
