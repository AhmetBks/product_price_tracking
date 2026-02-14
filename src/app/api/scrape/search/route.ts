import { NextResponse } from 'next/server';
import { findProductCandidatesByQuery, type SupportedStore } from '@/lib/scraper';

function isSupportedStore(value: string): value is SupportedStore {
  return ['trendyol', 'hepsiburada', 'amazon', 'pazarama'].includes(value);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const query = String(body?.query || '').trim();
    const store = String(body?.store || '')
      .trim()
      .toLocaleLowerCase('tr-TR');

    if (!query || !store) {
      return NextResponse.json({ error: 'Urun arama metni ve magaza zorunlu' }, { status: 400 });
    }

    if (!isSupportedStore(store)) {
      return NextResponse.json({ error: 'Desteklenmeyen magaza secimi' }, { status: 400 });
    }

    const candidates = await findProductCandidatesByQuery(query, store);
    if (candidates.length === 0) {
      return NextResponse.json({ error: 'Sonuc bulunamadi', candidates: [] }, { status: 404 });
    }

    return NextResponse.json({ success: true, candidates });
  } catch (error) {
    console.error('Search API error:', error);
    return NextResponse.json({ error: 'Arama sirasinda hata olustu' }, { status: 500 });
  }
}

