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
  color?: string;
  storage?: string;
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

async function fetchPageHtml(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(url, {
      headers: DEFAULT_HEADERS,
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    return await response.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchPageHtmlWithBrowser(url: string): Promise<string | null> {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setUserAgent(DEFAULT_HEADERS['User-Agent']);
    await page.setExtraHTTPHeaders({
      'Accept-Language': DEFAULT_HEADERS['Accept-Language'],
      'Cache-Control': DEFAULT_HEADERS['Cache-Control'],
      Pragma: DEFAULT_HEADERS.Pragma,
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForSelector('body', { timeout: 3000 });
    return await page.content();
  } catch {
    return null;
  } finally {
    await page.close();
  }
}

async function extractProductFromBrowser(
  url: string,
): Promise<Pick<ProductData, 'title' | 'price' | 'image'> | null> {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setUserAgent(DEFAULT_HEADERS['User-Agent']);
    await page.setExtraHTTPHeaders({
      'Accept-Language': DEFAULT_HEADERS['Accept-Language'],
      'Cache-Control': DEFAULT_HEADERS['Cache-Control'],
      Pragma: DEFAULT_HEADERS.Pragma,
    });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 15000 });
    await page.waitForSelector('body', { timeout: 5000 });
    await page.waitForFunction(
      () => {
        const selectors = [
          '[data-test-id="price-current-price"]',
          '[data-test-id="price"]',
          '.price-value',
          '.a-price .a-offscreen',
          '[itemprop="price"]',
          '.product-price',
        ];

        return selectors.some((selector) => {
          const element = document.querySelector(selector);
          return Boolean(element?.textContent?.trim());
        });
      },
      { timeout: 5000 },
    ).catch(() => null);

    const extracted = await page.evaluate(() => {
      const textOf = (selector: string) =>
        document.querySelector(selector)?.textContent?.trim() ?? '';
      const attrOf = (selector: string, attr: string) =>
        document.querySelector(selector)?.getAttribute(attr)?.trim() ?? '';

      const priceCandidates = [
        textOf('[data-test-id="price-current-price"]'),
        textOf('[data-test-id="price"]'),
        textOf('.price-value'),
        textOf('.a-price .a-offscreen'),
        attrOf('[itemprop="price"]', 'content'),
        textOf('.product-price'),
      ];

      const title =
        attrOf('meta[property="og:title"]', 'content') ||
        textOf('h1') ||
        document.title ||
        '';

      const image =
        attrOf('meta[property="og:image"]', 'content') ||
        attrOf('img', 'src') ||
        '';

      return {
        title,
        image,
        priceText: priceCandidates.find((value) => value.length > 0) ?? '',
      };
    });

    const price = parsePrice(extracted.priceText);
    if (!price) {
      return null;
    }

    return {
      title: extracted.title || 'Urun',
      price,
      image: extracted.image || undefined,
    };
  } catch {
    return null;
  } finally {
    await page.close();
  }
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
  // Yeni ve eski Hepsiburada fiyat selector'ları
  const selectorPrice =
    parsePrice($('[data-test-id="price-current-price"]').first().text()) ||
    parsePrice($('.price-value').first().text()) ||
    parsePrice($('div[data-bind*="currentPrice"]').first().text()) ||
    parsePrice($('span[itemprop="price"]').first().text()) ||
    parsePrice($('span.price').first().text()) ||
    parsePrice($('span[data-bind*="currentPrice"]').first().text());
  if (selectorPrice) return selectorPrice;

  // JSON veya inline script içinden fallback
  return parsePriceFromRegex(html, [
    /"price"\s*:\s*\{\s*"value"\s*:\s*"?([0-9.,]+)"?/i,
    /"finalPrice"\s*:\s*"?([0-9.,]+)"?/i,
    /"productPrice"\s*:\s*"?([0-9.,]+)"?/i,
    /"currentPrice"\s*:\s*"?([0-9.,]+)"?/i,
    /"discountedPrice"\s*:\s*"?([0-9.,]+)"?/i,
    /"originalPrice"\s*:\s*"?([0-9.,]+)"?/i,
  ]);
}

function getStoreFromUrl(productUrl: string): string {
  const hostname = new URL(productUrl).hostname.replace(/^www\./, '').toLowerCase();
  if (hostname.includes('trendyol')) return 'trendyol';
  if (hostname.includes('hepsiburada')) return 'hepsiburada';
  if (hostname.includes('n11')) return 'n11';
  if (hostname.includes('amazon')) return 'amazon';
  if (hostname.includes('pazarama')) return 'pazarama';
  return hostname.split('.')[0] || 'bilinmiyor';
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
    let html = await fetchPageHtml(url);
    if (!html || /captcha|robot check|security check/i.test(html)) {
      html = await fetchPageHtmlWithBrowser(url);
    }

    if (!html) return null;
    if (/captcha|robot check|security check/i.test(html)) {
      return null;
    }

    const $ = cheerio.load(html);
    const store = getStoreFromUrl(url);
    const jsonLd = parseJsonLd($);

    // Başlık ve meta'dan renk ve depolama (GB) ayrıştırma
    const rawTitle =
      jsonLd.title ||
      getMeta($, 'og:title') ||
      $('h1').first().text().trim() ||
      'Urun';

    // Renk ve depolama bilgisini başlıktan/metadan ayır
    let color: string | undefined = undefined;
    let storage: string | undefined = undefined;
    const colorKeywords = [
      'siyah', 'beyaz', 'mavi', 'kırmızı', 'yeşil', 'mor', 'gri', 'altın', 'gold', 'pembe', 'lacivert', 'turuncu', 'bej', 'kahverengi', 'füme', 'gümüş', 'silver', 'titanyum', 'grafit', 'mor', 'yeşil', 'krem', 'mint', 'antrasit', 'platin', 'koyu', 'açık', 'rose', 'blue', 'black', 'white', 'red', 'gray', 'grey', 'green', 'purple', 'pink', 'navy', 'orange', 'beige', 'brown', 'smoke', 'silver', 'titanium', 'graphite', 'cream', 'mint', 'anthracite', 'platinum', 'rose gold', 'midnight', 'starlight', 'coral', 'yellow', 'amber', 'olive', 'bronze', 'stone', 'sand', 'aqua', 'aqua blue', 'deep', 'light', 'dark', 'arctic', 'sunset', 'sky', 'storm', 'forest', 'ocean', 'ice', 'pearl', 'carbon', 'shadow', 'obsidian', 'hazel', 'indigo', 'lavender', 'copper', 'cherry', 'wine', 'burgundy', 'teal', 'azure', 'cream', 'rose', 'rose gold', 'midnight', 'starlight', 'coral', 'yellow', 'amber', 'olive', 'bronze', 'stone', 'sand', 'aqua', 'deep', 'light', 'dark', 'arctic', 'sunset', 'sky', 'storm', 'forest', 'ocean', 'ice', 'pearl', 'carbon', 'shadow', 'obsidian', 'hazel', 'indigo', 'lavender', 'copper', 'cherry', 'wine', 'burgundy', 'teal', 'azure'
    ];
    const colorRegex = new RegExp(`(?:\\b|\\s)(${colorKeywords.join('|')})(?:\\b|\\s)`, 'i');
    const storageRegex = /(\d{2,4}) ?(gb|g\s?b|tb|t\s?b)/i;

    // Başlık/metada renk ve depolama ara
    const colorMatch = rawTitle.match(colorRegex);
    if (colorMatch) color = colorMatch[1];
    const storageMatch = rawTitle.match(storageRegex);
    if (storageMatch) storage = storageMatch[0].replace(/\s+/g, '').toUpperCase();

    // Alternatif olarak sayfa içeriğinde de ara (ör. ürün özellikleri tablosu)
    if (!color) {
      const colorLabel = $('[class*=color], [data-test-id*=color], th:contains("Renk"), td:contains("Renk")').next().text().trim();
      if (colorLabel) color = colorLabel;
    }
    if (!storage) {
      const storageLabel = $('[class*=storage], [data-test-id*=storage], th:contains("Depolama"), td:contains("Depolama")').next().text().trim();
      if (storageLabel) storage = storageLabel;
    }

    const title = rawTitle;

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
      store === 'amazon'
        ? extractAmazonPrice(html, $)
        : store === 'hepsiburada'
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
    const browserExtracted = !price ? await extractProductFromBrowser(url) : null;
    const resolvedPrice = price ?? browserExtracted?.price ?? null;
    if (!resolvedPrice) return null;

    const outOfStockText = $('body').text().toLowerCase();
    const outOfStockKeywords = ['stokta yok', 'tukendi', 'out of stock', 'currently unavailable', 'mevcut degil'];
    const outOfStockByText = outOfStockKeywords.some((keyword) => outOfStockText.includes(keyword));

    return {
      title: browserExtracted?.title || title,
      price: resolvedPrice,
      store,
      image: browserExtracted?.image || image,
      category,
      inStock: jsonLd.inStock ?? !outOfStockByText,
      color,
      storage,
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
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });
      const selectorMap: Record<SupportedStore, string[]> = {
        amazon: ['h2 a[href*="/dp/"]', 'a[href*="/dp/"]'],
        hepsiburada: ['a[href*="-p-"]', 'a[href*="-pm-"]'],
        trendyol: ['a[href*="-p-"]', '.productCard a'],
        pazarama: ['a[href*="/urun/"]', '.productCard a'],
      };
      const selectors = selectorMap[store];
      const results = await page.evaluate((selectorsToTry) => {
        const candidates = [];
        const seen = new Set();
        for (const selector of selectorsToTry) {
          if (candidates.length >= 5) break;
          const links = document.querySelectorAll(selector);
          for (let i = 0; i < Math.min(links.length, 5); i++) {
            if (candidates.length >= 5) break;
            const link = links[i];
            if (!(link instanceof HTMLAnchorElement)) continue;
            const href = link.href;
            if (!href || seen.has(href)) continue;
            let title = link.getAttribute('title') || link.getAttribute('aria-label') || link.textContent;
            if (!title) {
              const img = link.querySelector('img');
              title = (img && img.getAttribute('alt')) ?? '';
            }
            const cleanTitle = title ? title.trim().replace(/\s+/g, ' ').substring(0, 100) : '';
            if (!cleanTitle) continue;
            seen.add(href);
            candidates.push({ url: href, title: cleanTitle });
          }
        }
        return candidates;
      }, selectors);
      return results;
    } finally {
      await page.close();
    }
  } catch (error) {
    console.error(`Search failed: ${query} on ${store}`, error);
    return [];
  }
}
