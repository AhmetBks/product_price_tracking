'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Mode = 'url' | 'search';
type SearchStore = 'trendyol' | 'hepsiburada' | 'amazon' | 'pazarama';
type SearchCandidate = { title: string; url: string };

export default function AddProductForm() {
  const [mode, setMode] = useState<Mode>('url');
  const [url, setUrl] = useState('');
  const [query, setQuery] = useState('');
  const [store, setStore] = useState<SearchStore>('hepsiburada');
  const [candidates, setCandidates] = useState<SearchCandidate[]>([]);
  const [selectedUrl, setSelectedUrl] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [autoMatchStores, setAutoMatchStores] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      if (mode === 'search' && !selectedUrl) {
        setIsError(true);
        setMessage('Önce arama yapıp bir ürün seçmelisin.');
        setLoading(false);
        return;
      }

      const payload =
        mode === 'url'
          ? { url: url.trim(), autoMatchStores }
          : { url: selectedUrl, autoMatchStores };

      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setIsError(true);
        setMessage(data?.error || 'Ürün eklenemedi');
        return;
      }

      setUrl('');
      setQuery('');
      setCandidates([]);
      setSelectedUrl('');
      setIsError(false);
      setMessage('Ürün başarıyla takibe alındı.');
      router.refresh();
    } catch (error) {
      console.error(error);
      setIsError(true);
      setMessage('Beklenmeyen bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!query.trim()) {
      setIsError(true);
      setMessage('Arama metni zorunlu.');
      return;
    }

    setSearchLoading(true);
    setMessage(null);
    setIsError(false);

    try {
      const res = await fetch('/api/scrape/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim(), store }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCandidates([]);
        setSelectedUrl('');
        setIsError(true);
        setMessage(data?.error || 'Arama sonucu bulunamadı');
        return;
      }

      const result = Array.isArray(data?.candidates) ? (data.candidates as SearchCandidate[]) : [];
      setCandidates(result);
      setSelectedUrl(result[0]?.url || '');
      setIsError(false);
      setMessage(`${result.length} sonuç bulundu.`);
    } catch (error) {
      console.error(error);
      setCandidates([]);
      setSelectedUrl('');
      setIsError(true);
      setMessage('Arama sırasında bağlantı hatası oluştu.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="w-full md:w-auto">
      {/* Mode Tabs */}
      <div className="mb-2 flex items-center gap-1 rounded-lg border border-(--color-border) bg-slate-100 p-0.5 w-fit">
        {(['url', 'search'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
              mode === m
                ? 'bg-white text-(--color-text) shadow-sm'
                : 'text-(--color-text-muted) hover:text-(--color-text)'
            }`}
          >
            {m === 'url' ? 'Link ile Ekle' : 'Ürün Ara'}
          </button>
        ))}
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="flex w-full flex-wrap items-center gap-2">
        {mode === 'url' ? (
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Ürün linkini yapıştır..."
            className="w-full rounded-lg border border-(--color-border) bg-white px-4 py-2 text-sm text-(--color-text) outline-none transition focus:border-(--color-primary) focus:ring-2 focus:ring-(--color-primary)/20 sm:w-[380px]"
            required
          />
        ) : (
          <>
            <select
              value={store}
              onChange={(e) => setStore(e.target.value as SearchStore)}
              className="rounded-lg border border-(--color-border) bg-white px-3 py-2 text-sm text-(--color-text) outline-none transition focus:border-(--color-primary) focus:ring-2 focus:ring-(--color-primary)/20"
            >
              <option value="hepsiburada">Hepsiburada</option>
              <option value="amazon">Amazon</option>
              <option value="pazarama">Pazarama</option>
              <option value="trendyol">Trendyol</option>
            </select>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ör: iPhone 15 128 GB"
              className="w-full rounded-lg border border-(--color-border) bg-white px-4 py-2 text-sm text-(--color-text) outline-none transition focus:border-(--color-primary) focus:ring-2 focus:ring-(--color-primary)/20 sm:w-[280px]"
            />
            <button
              type="button"
              onClick={handleSearch}
              disabled={searchLoading}
              className="rounded-lg border border-(--color-border) bg-white px-4 py-2 text-sm font-semibold text-(--color-text) transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {searchLoading ? 'Aranıyor...' : 'Sonuçları Getir'}
            </button>
          </>
        )}

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-(--color-accent) px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Ekleniyor...' : mode === 'url' ? 'Takibe Ekle' : 'Ara ve Ekle'}
        </button>
      </form>

      {/* Search Candidates */}
      {mode === 'search' && candidates.length > 0 && (
        <div className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-(--color-border) bg-white p-2 shadow-sm">
          <p className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-widest text-(--color-text-muted)">
            Arama Sonuçları
          </p>
          <div className="space-y-0.5">
            {candidates.map((candidate) => (
              <label
                key={candidate.url}
                className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50"
              >
                <input
                  type="radio"
                  name="candidate"
                  checked={selectedUrl === candidate.url}
                  onChange={() => setSelectedUrl(candidate.url)}
                  className="mt-0.5 accent-(--color-primary)"
                />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-(--color-text)">{candidate.title}</span>
                  <span className="block truncate text-[11px] text-(--color-text-muted)">{candidate.url}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Auto-match checkbox */}
      <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-(--color-text-muted)">
        <input
          type="checkbox"
          checked={autoMatchStores}
          onChange={(e) => setAutoMatchStores(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-(--color-border) accent-(--color-primary)"
        />
        Mağaza eşleştirme açık (benzer ürünleri tek başlıkta toplar)
      </label>

      {/* Status Message */}
      {message && (
        <p className={`mt-1.5 text-xs font-medium ${isError ? 'text-(--color-danger)' : 'text-(--color-accent)'}`}>
          {message}
        </p>
      )}
    </div>
  );
}
