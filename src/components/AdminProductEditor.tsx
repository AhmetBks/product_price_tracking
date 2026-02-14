'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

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
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Manuel Duzenleme</p>

      <div className="grid gap-2 md:grid-cols-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder="Urun adi"
        />
        <input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder="Kategori"
        />
        <input
          value={image}
          onChange={(e) => setImage(e.target.value)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder="Gorsel URL"
        />
      </div>

      <div className="mt-3 space-y-2">
        {offers.map((offer) => (
          <div key={offer.id} className="grid gap-2 rounded border border-slate-200 bg-white p-2 md:grid-cols-5">
            <input
              value={offer.store}
              onChange={(e) => updateOffer(offer.id, 'store', e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
              placeholder="Magaza"
            />
            <input
              value={offer.currentPrice}
              onChange={(e) => updateOffer(offer.id, 'currentPrice', e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
              placeholder="Guncel fiyat"
            />
            <input
              value={offer.oldPrice}
              onChange={(e) => updateOffer(offer.id, 'oldPrice', e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
              placeholder="Eski fiyat"
            />
            <input
              value={offer.url}
              onChange={(e) => updateOffer(offer.id, 'url', e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
              placeholder="Urun URL"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={offer.inStock}
                onChange={(e) => updateOffer(offer.id, 'inStock', e.target.checked)}
              />
              Stokta
            </label>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={loading || hasInvalidPrice || !name.trim()}
          className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:bg-slate-400"
        >
          {loading ? 'Kaydediliyor...' : 'Degisiklikleri Kaydet'}
        </button>
        {message ? <span className={`text-xs ${isError ? 'text-red-600' : 'text-emerald-700'}`}>{message}</span> : null}
      </div>
    </div>
  );
}
