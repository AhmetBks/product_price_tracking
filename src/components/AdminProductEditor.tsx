'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDownIcon } from '@heroicons/react/24/outline';

type OfferEditor = {
  id: string;
  store: string;
  url: string;
  currentPrice: string;
  oldPrice: string;
  inStock: boolean;
};

type AdminProductEditorProps = {
  product: {
    id: string;
    name: string;
    category: string | null;
    image: string | null;
    offers: Array<{
      id: string;
      store: string;
      url: string;
      currentPrice: number;
      oldPrice: number | null;
      inStock: boolean;
    }>;
  };
};

export default function AdminProductEditor({ product }: AdminProductEditorProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState(product.name);
  const [category, setCategory] = useState(product.category || '');
  const [image, setImage] = useState(product.image || '');
  const [offers, setOffers] = useState<OfferEditor[]>(
    product.offers.map((offer) => ({
      id: offer.id,
      store: offer.store,
      url: offer.url,
      currentPrice: String(offer.currentPrice),
      oldPrice: offer.oldPrice === null ? '' : String(offer.oldPrice),
      inStock: offer.inStock,
    })),
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const hasInvalidPrice = useMemo(
    () => offers.some((offer) => Number.isNaN(Number(offer.currentPrice)) || Number(offer.currentPrice) <= 0),
    [offers],
  );

  const updateOffer = (id: string, field: keyof OfferEditor, value: string | boolean) => {
    setOffers((prev) =>
      prev.map((offer) => (offer.id === id ? { ...offer, [field]: value } : offer)),
    );
  };

  const submit = async () => {
    setLoading(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          category,
          image,
          offers: offers.map((offer) => ({
            id: offer.id,
            store: offer.store,
            url: offer.url,
            currentPrice: Number(offer.currentPrice),
            oldPrice: offer.oldPrice ? Number(offer.oldPrice) : null,
            inStock: offer.inStock,
          })),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIsError(true);
        setMessage(data?.error || 'Guncelleme basarisiz');
        return;
      }

      setIsError(false);
      setMessage('Kaydedildi');
      router.refresh();
    } catch (error) {
      console.error(error);
      setIsError(true);
      setMessage('Baglanti hatasi');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 active:bg-slate-200 border border-slate-200"
      >
        <span>✏️ Ürünü Düzenle</span>
        <span
          className={`text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        >
          ▼
        </span>
      </button>

      {isOpen && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-white p-4">
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">Ürün Adı</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
                placeholder="Ürün adını girin"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">Kategori</label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
                  placeholder="Kategori (örn: Telefonlar)"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Görsel URL</label>
                <input
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
                  placeholder="https://..."
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-semibold text-slate-700">Mağaza Teklifleri</label>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {offers.map((offer) => (
                  <div key={offer.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="grid gap-2 md:grid-cols-3">
                      <div>
                        <label className="text-xs text-slate-600">Mağaza</label>
                        <input
                          value={offer.store}
                          onChange={(e) => updateOffer(offer.id, 'store', e.target.value)}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Amazon, Trendyol..."
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-600">Güncel Fiyat</label>
                        <input
                          value={offer.currentPrice}
                          onChange={(e) => updateOffer(offer.id, 'currentPrice', e.target.value)}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="0.00"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-600">Eski Fiyat</label>
                        <input
                          value={offer.oldPrice}
                          onChange={(e) => updateOffer(offer.id, 'oldPrice', e.target.value)}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          placeholder="0.00 (isteğe bağlı)"
                        />
                      </div>
                    </div>
                    
                    <div>
                      <label className="text-xs text-slate-600">URL</label>
                      <input
                        value={offer.url}
                        onChange={(e) => updateOffer(offer.id, 'url', e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        placeholder="https://..."
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={offer.inStock}
                        onChange={(e) => updateOffer(offer.id, 'inStock', e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300"
                      />
                      <span>Stokta mevcut</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={submit}
                disabled={loading || hasInvalidPrice || !name.trim()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400 transition"
              >
                {loading ? 'Kaydediliyor...' : '✓ Değişiklikleri Kaydet'}
              </button>
              {message && (
                <span className={`text-xs font-medium ${isError ? 'text-red-600' : 'text-emerald-600'}`}>
                  {message}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
