'use client';

import { useEffect, useState } from 'react';

type LiveAlert = {
  offerId: string;
  productName: string;
  store: string;
  url: string;
  oldPrice: number;
  newPrice: number;
  discountRate: number;
  updatedAt: string;
};

type LiveStats = {
  products: number;
  offers: number;
  subscriptions: number;
  trackedStores: number;
  liveDrops: number;
};

type LiveAlertsResponse = {
  stats: LiveStats;
  alerts: LiveAlert[];
  generatedAt: string;
};

function formatCurrency(value: number) {
  return value.toLocaleString('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: 2,
  });
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

type StatCardProps = {
  label: string;
  value: number;
  colorClass: string;
  textClass: string;
  labelClass: string;
};

function StatCard({ label, value, colorClass, textClass, labelClass }: StatCardProps) {
  return (
    <div className={`flex flex-col justify-between rounded-xl p-4 ${colorClass}`}>
      <p className={`text-[10px] font-bold uppercase tracking-widest ${labelClass}`}>{label}</p>
      <p className={`mt-3 text-3xl font-black tabular-nums ${textClass}`}>{value}</p>
    </div>
  );
}

export default function LiveAlertsPanel({
  initialStats,
  initialAlerts,
}: {
  initialStats: LiveStats;
  initialAlerts: LiveAlert[];
}) {
  const [stats, setStats] = useState(initialStats);
  const [alerts, setAlerts] = useState(initialAlerts);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const response = await fetch('/api/dashboard/live', { cache: 'no-store' });
        if (!response.ok) return;
        const data = (await response.json()) as LiveAlertsResponse;
        if (cancelled) return;
        setStats(data.stats);
        setAlerts(data.alerts);
        setUpdatedAt(data.generatedAt);
      } catch (error) {
        console.error('Live alert fetch failed', error);
      }
    };

    const intervalId = window.setInterval(load, 20000);
    void load();

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      {/* Stats Panel */}
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-(--color-primary)">
              Canlı Durum
            </p>
            <h2 className="text-xl font-black text-(--color-text)">Fiyat İstihbaratı</h2>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-(--color-text-muted)">
            {updatedAt ? formatDate(updatedAt) : 'Anlık yenileniyor'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Ürün"
            value={stats.products}
            colorClass="bg-slate-800"
            textClass="text-white"
            labelClass="text-slate-400"
          />
          <StatCard
            label="Teklif"
            value={stats.offers}
            colorClass="bg-sky-50"
            textClass="text-sky-900"
            labelClass="text-sky-600"
          />
          <StatCard
            label="Canlı Düşüş"
            value={stats.liveDrops}
            colorClass="bg-emerald-50"
            textClass="text-emerald-900"
            labelClass="text-emerald-600"
          />
          <StatCard
            label="Abonelik"
            value={stats.subscriptions}
            colorClass="bg-amber-50"
            textClass="text-amber-900"
            labelClass="text-amber-600"
          />
          <StatCard
            label="Mağaza"
            value={stats.trackedStores}
            colorClass="bg-violet-50"
            textClass="text-violet-900"
            labelClass="text-violet-600"
          />
        </div>
      </div>

      {/* Alerts Panel */}
      <div className="card border-emerald-200 bg-emerald-50/50 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
              Canlı Bildirim
            </p>
            <h2 className="text-xl font-black text-(--color-text)">Son Fiyat Düşüşleri</h2>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-emerald-700 shadow-sm">
            {alerts.length} kayıt
          </span>
        </div>

        <div className="space-y-2">
          {alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-200 bg-white/70 px-4 py-8 text-center text-sm text-(--color-text-muted)">
              Henüz fiyat düşüşü yok. Cron güncellemesi çalışınca bu alan dolacak.
            </div>
          ) : (
            alerts.slice(0, 6).map((alert) => (
              <a
                key={alert.offerId}
                href={alert.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-start justify-between gap-3 rounded-xl border border-emerald-100 bg-white px-4 py-3 transition hover:border-emerald-300 hover:shadow-sm"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-(--color-text)">{alert.productName}</p>
                  <p className="text-xs text-(--color-text-muted)">
                    {alert.store} · {formatDate(alert.updatedAt)}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-700">
                    {formatCurrency(alert.oldPrice)} → {formatCurrency(alert.newPrice)}
                  </p>
                </div>
                <span className="badge shrink-0 bg-emerald-100 text-emerald-800">%{alert.discountRate}</span>
              </a>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
