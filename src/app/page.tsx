import { prisma } from '@/lib/prisma';
import AddProductForm from '@/components/AddProductForm';
import PriceAlertForm from '@/components/PriceAlertForm';
import AdminProductEditor from '@/components/AdminProductEditor';
import SearchBar from '@/components/SearchBar';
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

  const notifications = products
    .flatMap((product) =>
      product.offers
        .filter((offer) => typeof offer.oldPrice === 'number' && offer.currentPrice < (offer.oldPrice ?? 0))
        .map((offer) => ({
          productId: product.id,
          productName: product.name,
          store: offer.store,
          oldPrice: offer.oldPrice as number,
          newPrice: offer.currentPrice,
          updatedAt: offer.updatedAt,
          url: offer.url,
        })),
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 8);

  async function deleteProduct(id: string) {
    'use server';
    await prisma.product.delete({ where: { id } });
    revalidatePath('/');
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-14">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900">Fiyat Takip </h1>
            <p className="text-sm text-slate-500">ABK urun yonetimi</p>
          </div>
          <AddProductForm />
        </div>
        <div className="mx-auto flex w-full max-w-6xl px-4 pb-4">
          <SearchBar placeholder="Urun, magaza veya kategori ara..." />
        </div>
      </header>

      <section className="mx-auto mt-8 w-full max-w-6xl px-4">
        {notifications.length > 0 ? (
          <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wide text-emerald-800">Fiyat Dusus Bildirimleri</h2>
              <span className="rounded-full bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">
                {notifications.length}
              </span>
            </div>
            <div className="space-y-2">
              {notifications.map((item) => (
                <div
                  key={`${item.productId}-${item.store}-${item.updatedAt.toISOString()}`}
                  className="rounded-lg border border-emerald-100 bg-white px-3 py-2 text-sm"
                >
                  <p className="font-semibold text-slate-800">
                    {item.productName} - {item.store}
                  </p>
                  <p className="text-xs text-slate-600">
                    {formatCurrency(item.oldPrice)} {'->'} {formatCurrency(item.newPrice)} (
                    {formatRelativeTime(new Date(item.updatedAt))})
                  </p>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-emerald-700 underline-offset-2 hover:underline"
                  >
                    Teklife git
                  </a>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">
            {q ? 'Aramaya uyguekn urun bulunamadi.' : 'Takip edilen urun yok. Ustti alana bir urun linki ekleyin.'}
          </div>
        ) : (
          <div className="space-y-6">
            {products.map((product) => {
              const sortedOffers = [...product.offers].sort((a, b) => a.currentPrice - b.currentPrice);
              const bestOffer = sortedOffers[0];
              const worstOffer = sortedOffers[sortedOffers.length - 1];
              const hasSpread = bestOffer && worstOffer && worstOffer.currentPrice > bestOffer.currentPrice;

              return (
                <article key={product.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="grid gap-4 border-b border-slate-100 p-5 md:grid-cols-[120px_1fr_auto] md:items-center">
                    <div className="flex h-28 items-center justify-center rounded-xl bg-slate-50 p-2">
                      {product.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={product.image} alt={product.name} className="h-full w-full object-contain" />
                      ) : (
                        <span className="text-xs text-slate-400">Gorsel yok</span>
                      )}
                    </div>

                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                        {product.category || 'Genel'}
                      </p>
                      <h2 className="text-lg font-bold text-slate-900">{product.name}</h2>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-600">
                          {product.offers.length} magaza
                        </span>
                        {bestOffer ? (
                          <span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800">
                            En iyi: {formatCurrency(bestOffer.currentPrice)}
                          </span>
                        ) : null}
                        {hasSpread ? (
                          <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-800">
                            Fark: {formatCurrency(worstOffer.currentPrice - bestOffer.currentPrice)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <form action={deleteProduct.bind(null, product.id)}>
                      <button
                        type="submit"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600 transition hover:border-red-300 hover:text-red-600"
                      >
                        Takibi birak
                      </button>
                    </form>
                  </div>

                  <div>
                    <div className="grid grid-cols-[1.3fr_0.7fr_0.6fr_1fr] gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <span>Magaza</span>
                      <span className="text-right">Fiyat</span>
                      <span className="text-center">Stok</span>
                      <span className="text-right">Guncelleme</span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {sortedOffers.map((offer, index) => {
                        const diff = offer.currentPrice - (bestOffer?.currentPrice || offer.currentPrice);
                        const isBest = index === 0;
                        return (
                          <div key={offer.id} className="grid grid-cols-[1.3fr_0.7fr_0.6fr_1fr] items-center gap-2 px-5 py-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-semibold text-slate-800">{offer.store}</span>
                                {isBest ? (
                                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                                    en ucuz
                                  </span>
                                ) : null}
                              </div>
                              <a
                                href={offer.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-sky-700 underline-offset-2 hover:underline"
                              >
                                Urune git
                              </a>
                              <PriceAlertForm offerId={offer.id} />
                            </div>

                            <div className="text-right">
                              {offer.oldPrice ? (
                                <p className="text-xs text-slate-400 line-through">{formatCurrency(offer.oldPrice)}</p>
                              ) : null}
                              <p className="font-bold text-slate-900">{formatCurrency(offer.currentPrice)}</p>
                              {!isBest && diff > 0 ? (
                                <p className="text-[11px] font-medium text-amber-700">+{formatCurrency(diff)}</p>
                              ) : null}
                            </div>

                            <div className="text-center">
                              <span
                                className={`rounded-full px-2 py-1 text-[11px] font-semibold ${
                                  offer.inStock
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {offer.inStock ? 'Stokta' : 'Yok'}
                              </span>
                            </div>

                            <div className="text-right text-xs text-slate-500">{formatRelativeTime(new Date(offer.updatedAt))}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="px-5 py-4 border-t border-slate-100">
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
      </section>
    </main>
  );
}
