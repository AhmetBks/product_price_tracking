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
        setMessage(data?.error || 'Abonelik basarisiz');
        return;
      }

      setIsError(false);
      setMessage('Alarm aktif');
      setEmail('');
    } catch (error) {
      console.error(error);
      setIsError(true);
      setMessage('Baglanti hatasi');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 flex items-center gap-1">
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="mail"
        className="w-28 rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700"
        required
      />
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold uppercase text-white disabled:bg-slate-400"
      >
        Alarm
      </button>
      {message ? (
        <span className={`text-[10px] ${isError ? 'text-red-600' : 'text-emerald-700'}`}>{message}</span>
      ) : null}
    </form>
  );
}
