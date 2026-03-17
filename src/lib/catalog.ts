type OfferLike = {
  id: string;
  store: string;
  url: string;
  currentPrice: number;
  oldPrice: number | null;
  inStock: boolean;
  updatedAt: Date;
  subscriptions?: Array<{ id: string }>;
};

type ProductLike = {
  id: string;
  name: string;
  category: string | null;
  image: string | null;
  updatedAt: Date;
  offers: OfferLike[];
};

const BRAND_KEYWORDS = [
  'apple',
  'samsung',
  'xiaomi',
  'oppo',
  'vivo',
  'realme',
  'honor',
  'huawei',
  'lenovo',
  'asus',
  'msi',
  'acer',
  'hp',
  'dell',
  'casper',
  'monster',
  'philips',
  'dyson',
  'bosch',
  'siemens',
  'lg',
  'sony',
  'jbl',
  'beko',
  'arcelik',
  'vestel',
];

const COLOR_KEYWORDS = [
  'siyah',
  'beyaz',
  'mavi',
  'kirmizi',
  'yesil',
  'mor',
  'gri',
  'gold',
  'gumus',
  'titanyum',
  'grafit',
  'blue',
  'black',
  'white',
  'green',
  'pink',
  'purple',
  'silver',
  'starlight',
  'midnight',
  'natural titanium',
];

export function normalizeProductName(name: string): string {
  return name
    .toLocaleLowerCase('tr-TR')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[()\-_/,+]/g, ' ')
    .replace(/\b(trendyol|hepsiburada|amazon|n11|pazarama|satici|resmi|magaza)\b/gi, ' ')
    .replace(/\|.*$/, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTokenSet(input: string): Set<string> {
  const stopWords = new Set(['ve', 'ile', 'icin', 'the', 'for', 'bir', 'adet', 'gb', 'tb']);
  return new Set(
    normalizeProductName(input)
      .split(' ')
      .filter((token) => token.length > 2 && !stopWords.has(token)),
  );
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function extractVariantDetails(name: string) {
  const normalized = normalizeProductName(name);
  const tokens = normalized.split(' ');
  const brand = BRAND_KEYWORDS.find((keyword) => normalized.includes(keyword)) ?? null;
  const storage = normalized.match(/\b(\d{2,4}\s?(gb|tb))\b/i)?.[1]?.replace(/\s+/g, '') ?? null;
  const color = COLOR_KEYWORDS.find((keyword) => normalized.includes(keyword)) ?? null;

  const modelTokens = tokens.filter(
    (token) =>
      token.length > 1 &&
      token !== brand &&
      token !== color &&
      token !== storage?.toLocaleLowerCase('tr-TR'),
  );

  return {
    brand: brand ? brand.charAt(0).toUpperCase() + brand.slice(1) : null,
    storage: storage?.toUpperCase() ?? null,
    color: color ? color.charAt(0).toUpperCase() + color.slice(1) : null,
    model: modelTokens.slice(0, 4).join(' ') || null,
  };
}

export function buildProductSnapshot(product: ProductLike) {
  const offers = [...product.offers].sort((a, b) => a.currentPrice - b.currentPrice);
  const bestOffer = offers[0] ?? null;
  const worstOffer = offers[offers.length - 1] ?? null;
  const availableOffers = offers.filter((offer) => offer.inStock).length;
  const subscribedOffers = offers.reduce((sum, offer) => sum + (offer.subscriptions?.length ?? 0), 0);
  const priceDropCount = offers.filter(
    (offer) => typeof offer.oldPrice === 'number' && offer.currentPrice < (offer.oldPrice ?? 0),
  ).length;
  const spread =
    bestOffer && worstOffer ? Math.max(worstOffer.currentPrice - bestOffer.currentPrice, 0) : 0;

  return {
    ...extractVariantDetails(product.name),
    bestOffer,
    worstOffer,
    availableOffers,
    subscribedOffers,
    priceDropCount,
    spread,
  };
}

export function buildDashboardStats(products: ProductLike[]) {
  const offers = products.flatMap((product) => product.offers);
  const subscriptions = offers.reduce((sum, offer) => sum + (offer.subscriptions?.length ?? 0), 0);
  const liveDrops = offers.filter(
    (offer) => typeof offer.oldPrice === 'number' && offer.currentPrice < (offer.oldPrice ?? 0),
  ).length;
  const trackedStores = new Set(offers.map((offer) => offer.store.toLocaleLowerCase('tr-TR')));

  return {
    products: products.length,
    offers: offers.length,
    subscriptions,
    trackedStores: trackedStores.size,
    liveDrops,
  };
}

export function buildLiveAlerts(products: ProductLike[]) {
  return products
    .flatMap((product) =>
      product.offers
        .filter((offer) => typeof offer.oldPrice === 'number' && offer.currentPrice < (offer.oldPrice ?? 0))
        .map((offer) => ({
          productId: product.id,
          offerId: offer.id,
          productName: product.name,
          store: offer.store,
          url: offer.url,
          oldPrice: offer.oldPrice as number,
          newPrice: offer.currentPrice,
          discountRate: Math.round((((offer.oldPrice as number) - offer.currentPrice) / (offer.oldPrice as number)) * 100),
          updatedAt: offer.updatedAt,
        })),
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}
