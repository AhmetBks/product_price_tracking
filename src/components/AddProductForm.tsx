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
        setMessage('Once arama yapip bir urun secmelisin.');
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
        setMessage(data?.error || 'Urun eklenemedi');
        return;
      }

      setUrl('');
      setQuery('');
      setCandidates([]);
      setSelectedUrl('');
      setIsError(false);
      setMessage('Urun basariyla takibe alindi.');
      router.refresh();
    } catch (error) {
      console.error(error);
      setIsError(true);
      setMessage('Beklenmeyen bir hata olustu.');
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
        setMessage(data?.error || 'Arama sonucu bulunamadi');
        return;
      }

      const result = Array.isArray(data?.candidates) ? (data.candidates as SearchCandidate[]) : [];
      setCandidates(result);
      setSelectedUrl(result[0]?.url || '');
      setIsError(false);
      setMessage(`${result.length} sonuc bulundu, birini secip ekleyebilirsin.`);
    } catch (error) {
      console.error(error);
      setCandidates([]);
      setSelectedUrl('');
      setIsError(true);
      setMessage('Arama sirasinda baglanti hatasi olustu.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="w-full md:w-auto">
      <div className="mb-2 flex items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => setMode('url')}
          className={`rounded px-2 py-1 font-semibold ${
            mode === 'url' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Link ile Ekle
        </button>
        <button
          type="button"
          onClick={() => setMode('search')}
          className={`rounded px-2 py-1 font-semibold ${
            mode === 'search' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Urun Ara
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex w-full flex-col gap-2 sm:flex-row">
        {mode === 'url' ? (
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Urun linkini yapistir..."
            className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-900 outline-none ring-emerald-500 transition focus:ring-2 sm:w-[420px]"
            required
          />
        ) : (
          <>
            <select
              value={store}
              onChange={(e) => setStore(e.target.value as SearchStore)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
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
              placeholder="Orn: iPhone 15 128 GB"
              className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-900 outline-none ring-emerald-500 transition focus:ring-2 sm:w-[320px]"
              required
            />
            <button
              type="button"
              onClick={handleSearch}
              disabled={searchLoading}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100"
            >
              {searchLoading ? 'Araniyor...' : 'Sonuclari Getir'}
            </button>
          </>
        )}

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {loading ? 'Ekleniyor...' : mode === 'url' ? 'Takibe Ekle' : 'Ara ve Ekle'}
        </button>
      </form>

      {mode === 'search' && candidates.length > 0 ? (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2">
          <p className="mb-2 text-xs font-semibold text-slate-600">Arama Sonuclari</p>
          <div className="space-y-1">
            {candidates.map((candidate) => (
              <label
                key={candidate.url}
                className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 hover:bg-slate-50"
              >
                <input
                  type="radio"
                  name="candidate"
                  checked={selectedUrl === candidate.url}
                  onChange={() => setSelectedUrl(candidate.url)}
                  className="mt-1"
                />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-slate-800">{candidate.title}</span>
                  <span className="block truncate text-[11px] text-slate-500">{candidate.url}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : null}

      <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
        <input
          type="checkbox"
          checked={autoMatchStores}
          onChange={(e) => setAutoMatchStores(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 text-emerald-600"
        />
        Magaza eslestirme acik (benzer urunleri tek baslikta toplar)
      </label>

      {message ? (
        <p className={`mt-2 text-xs ${isError ? 'text-red-600' : 'text-emerald-700'}`}>{message}</p>
      ) : null}
    </div>
  );
}
