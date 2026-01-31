'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AddProductForm() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      if (res.ok) {
        setUrl('');
        router.refresh(); // Sayfayı yenileyip yeni ürünü listeye ekler
        alert('Ürün başarıyla takibe alındı!');
      } else {
        alert('Bir hata oluştu. Linki kontrol edin.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <input
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Ürün linkini buraya yapıştır..."
        className="px-4 py-2 border rounded-lg w-80 text-black focus:ring-2 focus:ring-orange-500 outline-none"
        required
      />
      <button
        type="submit"
        disabled={loading}
        className="bg-orange-500 hover:bg-orange-600 text-white px-6 py-2 rounded-lg font-medium transition-all disabled:bg-gray-400"
      >
        {loading ? 'Ekleniyor...' : 'Takip Et'}
      </button>
    </form>
  );
}
