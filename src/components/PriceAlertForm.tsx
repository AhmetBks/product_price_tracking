'use client';

import { useState } from 'react';

type PriceAlertFormProps = {
  offerId: string;
};

export default function PriceAlertForm({ offerId }: PriceAlertFormProps) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const response = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), offerId }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setIsError(true);
        setMessage(data?.error || 'Abonelik başarısız');
        return;
      }

      setIsError(false);
      setMessage('Alarm aktif');
      setSubscribed(true);
      setEmail('');
    } catch (error) {
      console.error(error);
      setIsError(true);
      setMessage('Bağlantı hatası');
    } finally {
      setLoading(false);
    }
  };

  if (subscribed) {
    return (
      <span className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-(--color-accent)">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
        Alarm kuruldu
      </span>
    );
  }

  return (
    <form onSubmit={submit} className="mt-1.5 flex items-center gap-1">
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="e-posta"
        className="w-28 rounded-md border border-(--color-border) bg-slate-50 px-2 py-1 text-[11px] text-(--color-text) outline-none transition focus:border-(--color-primary) focus:ring-1 focus:ring-(--color-primary)/30"
        required
      />
      <button
        type="submit"
        disabled={loading}
        className="rounded-md bg-slate-800 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white transition hover:bg-slate-700 disabled:opacity-50"
      >
        {loading ? '...' : 'Alarm'}
      </button>
      {message && (
        <span className={`text-[10px] font-semibold ${isError ? 'text-(--color-danger)' : 'text-(--color-accent)'}`}>
          {message}
        </span>
      )}
    </form>
  );
}
