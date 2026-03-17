import { prisma } from '@/lib/prisma';
import AddProductForm from '@/components/AddProductForm';
import PriceAlertForm from '@/components/PriceAlertForm';
import AdminProductEditor from '@/components/AdminProductEditor';
import SearchBar from '@/components/SearchBar';
import LiveAlertsPanel from '@/components/LiveAlertsPanel';
import { buildDashboardStats, buildLiveAlerts, buildProductSnapshot } from '@/lib/catalog';
import { revalidatePath } from 'next/cache';

export const dynamic = 'force-dynamic';

function formatCurrency(value: number) {
  return value.toLocaleString('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: 2,
  });
}

function formatRelativeTime(date: Date) {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

async function getProductsWithOffers(query?: string) {
  const q = query?.trim();
  try {
    return await prisma.product.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { category: { contains: q, mode: 'insensitive' } },
              {
                offers: {
                  some: {
                    OR: [
                      { store: { contains: q, mode: 'insensitive' } },
                      { url: { contains: q, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            ],
          }
        : undefined,
      include: {
        offers: {
          include: {
            subscriptions: {
              select: { id: true },
            },
          },
          orderBy: {
            currentPrice: 'asc',
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });
  } catch (error) {
    console.error('Product query failed:', error);
    return [];
  }
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const products = await getProductsWithOffers(q);
  const notifications = buildLiveAlerts(products).slice(0, 8);
  const stats = buildDashboardStats(products);

  async function deleteProduct(id: string) {
    'use server';
    await prisma.product.delete({ where: { id } });
    revalidatePath('/');
  }

  return (
    <div className="min-h-screen bg-(--color-bg)">
      {/* ── Sticky Header ── */}
      <header className="sticky top-0 z-20 border-b border-(--color-border) bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="shrink-0">
            <h1 className="text-lg font-black tracking-tight text-(--color-text)">
              Fiyat Takip{' '}
              <span className="text-(--color-primary)">Merkezi</span>
            </h1>
            <p className="text-xs text-(--color-text-muted)">Mağaza bazlı fiyat ve stok karşılaştırması</p>
          </div>
          <AddProductForm />
        </div>
        <div className="mx-auto w-full max-w-7xl border-t border-(--color-border)/60 px-4 py-2.5 sm:px-6">
          <SearchBar placeholder="Ürün, mağaza veya kategori ara..." />
        </div>
      </header>

      {/* ── Page Body ── */}
      <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Dashboard Stats + Live Alerts */}
        <LiveAlertsPanel
          initialStats={stats}
          initialAlerts={notifications.map((item) => ({
            ...item,
            updatedAt: item.updatedAt.toISOString(),
          }))}
        />

        {/* Recent Price Drops Banner */}
        {notifications.length > 0 && (
          <section className="rounded-xl border border-(--color-accent-light) bg-(--color-accent-light)/40 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-widest text-emerald-800">
                Son Fiyat Düşüşleri
              </h2>
              <span className="badge bg-emerald-600 text-white">{notifications.length}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {notifications.map((item) => (
                <div
                  key={`${item.productId}-${item.store}-${item.updatedAt.toISOString()}`}
                  className="flex items-start justify-between gap-3 rounded-lg border border-emerald-100 bg-white px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-(--color-text)">
                      {item.productName}
                    </p>
                    <p className="truncate text-[11px] text-(--color-text-muted)">
                      {item.store} · {formatCurrency(item.oldPrice)} → {formatCurrency(item.newPrice)}
                    </p>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-medium text-emerald-700 hover:underline underline-offset-2"
                    >
                      Teklife git →
                    </a>
                  </div>
                  <span className="badge shrink-0 bg-emerald-100 text-emerald-800">
                    {formatRelativeTime(new Date(item.updatedAt))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Product List */}
        {products.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-(--color-border) bg-white px-8 py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-(--color-primary-light)">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-(--color-primary)">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-(--color-text)">
              {q ? 'Aramaya uygun ürün bulunamadı.' : 'Takip edilen ürün yok.'}
            </p>
            <p className="mt-1 text-xs text-(--color-text-muted)">
              {q ? 'Farklı bir arama terimi deneyin.' : 'Yukarıdaki alana bir ürün linki ekleyin.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {products.map((product) => {
              const sortedOffers = [...product.offers].sort((a, b) => a.currentPrice - b.currentPrice);
              const snapshot = buildProductSnapshot(product);
              const bestOffer = snapshot.bestOffer;
              const worstOffer = snapshot.worstOffer;
              const hasSpread = bestOffer && worstOffer && worstOffer.currentPrice > bestOffer.currentPrice;

              return (
                <article key={product.id} className="card overflow-hidden">
                  {/* Product Header */}
                  <div className="flex items-start gap-4 border-b border-(--color-border) p-4 sm:p-5">
                    {/* Thumbnail */}
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-(--color-border) bg-slate-50 p-1.5">
                      {product.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.image}
                          alt={product.name}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate-300">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                      )}
                    </div>

                    {/* Product Info */}
                    <div className="min-w-0 flex-1">
                      {product.category && (
                        <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-(--color-primary)">
                          {product.category}
                        </p>
                      )}
                      <h2 className="text-base font-bold leading-snug text-(--color-text)">{product.name}</h2>

                      {/* Attribute Badges */}
                      {(snapshot.brand || snapshot.storage || snapshot.color) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {snapshot.brand && (
                            <span className="badge bg-sky-100 text-sky-800">{snapshot.brand}</span>
                          )}
                          {snapshot.storage && (
                            <span className="badge bg-violet-100 text-violet-800">{snapshot.storage}</span>
                          )}
                          {snapshot.color && (
                            <span className="badge bg-rose-100 text-rose-800">{snapshot.color}</span>
                          )}
                        </div>
                      )}

                      {/* Stat Badges */}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="badge bg-slate-100 text-slate-600">{product.offers.length} mağaza</span>
                        {bestOffer && (
                          <span className="badge bg-emerald-50 text-emerald-800">
                            En iyi: {formatCurrency(bestOffer.currentPrice)}
                          </span>
                        )}
                        {hasSpread && (
                          <span className="badge bg-amber-50 text-amber-800">
                            Fark: {formatCurrency(snapshot.spread)}
                          </span>
                        )}
                        <span className="badge bg-cyan-50 text-cyan-800">
                          Stokta: {snapshot.availableOffers}/{product.offers.length}
                        </span>
                        {snapshot.subscribedOffers > 0 && (
                          <span className="badge bg-fuchsia-50 text-fuchsia-800">
                            Alarm: {snapshot.subscribedOffers}
                          </span>
                        )}
                        {snapshot.priceDropCount > 0 && (
                          <span className="badge bg-emerald-100 text-emerald-800">
                            ↓ {snapshot.priceDropCount} düşüş
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Delete */}
                    <form action={deleteProduct.bind(null, product.id)} className="shrink-0">
                      <button
                        type="submit"
                        className="rounded-lg border border-(--color-border) px-3 py-1.5 text-xs font-semibold text-(--color-text-muted) transition hover:border-red-300 hover:text-red-600"
                      >
                        Takibi Bırak
                      </button>
                    </form>
                  </div>

                  {/* Offers Table */}
                  <div>
                    {/* Table Header */}
                    <div className="grid grid-cols-[1.4fr_0.8fr_0.55fr_0.85fr] gap-2 bg-slate-50/80 px-5 py-2.5 text-[10px] font-bold uppercase tracking-widest text-(--color-text-muted)">
                      <span>Mağaza</span>
                      <span className="text-right">Fiyat</span>
                      <span className="text-center">Stok</span>
                      <span className="text-right">Güncelleme</span>
                    </div>

                    {/* Offer Rows */}
                    <div className="divide-y divide-(--color-border)">
                      {sortedOffers.map((offer, index) => {
                        const diff = offer.currentPrice - (bestOffer?.currentPrice ?? offer.currentPrice);
                        const isBest = index === 0;
                        return (
                          <div
                            key={offer.id}
                            className={`grid grid-cols-[1.4fr_0.8fr_0.55fr_0.85fr] items-start gap-2 px-5 py-3 transition-colors ${
                              isBest ? 'bg-emerald-50/40' : 'hover:bg-slate-50/60'
                            }`}
                          >
                            {/* Store */}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-(--color-text)">
                                  {offer.store}
                                </span>
                                {isBest && (
                                  <span className="badge bg-emerald-100 text-emerald-700">en ucuz</span>
                                )}
                              </div>
                              <a
                                href={offer.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-(--color-primary) hover:underline underline-offset-2"
                              >
                                Ürüne git →
                              </a>
                              <PriceAlertForm offerId={offer.id} />
                            </div>

                            {/* Price */}
                            <div className="text-right">
                              {offer.oldPrice && (
                                <p className="text-[11px] text-(--color-text-muted) line-through">
                                  {formatCurrency(offer.oldPrice)}
                                </p>
                              )}
                              <p className="text-sm font-bold text-(--color-text)">
                                {formatCurrency(offer.currentPrice)}
                              </p>
                              {!isBest && diff > 0 && (
                                <p className="text-[11px] font-medium text-amber-700">
                                  +{formatCurrency(diff)}
                                </p>
                              )}
                            </div>

                            {/* Stock */}
                            <div className="flex justify-center pt-0.5">
                              <span
                                className={`badge ${
                                  offer.inStock
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-700'
                                }`}
                              >
                                {offer.inStock ? 'Var' : 'Yok'}
                              </span>
                            </div>

                            {/* Updated At */}
                            <div className="pt-0.5 text-right text-[11px] text-(--color-text-muted)">
                              {formatRelativeTime(new Date(offer.updatedAt))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Admin Editor */}
                  <div className="border-t border-(--color-border) px-5 py-4">
                    <AdminProductEditor
                      product={{
                        id: product.id,
                        name: product.name,
                        category: product.category,
                        image: product.image,
                        offers: product.offers.map((offer) => ({
                          id: offer.id,
                          store: offer.store,
                          url: offer.url,
                          currentPrice: offer.currentPrice,
                          oldPrice: offer.oldPrice,
                          inStock: offer.inStock,
                        })),
                      }}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
