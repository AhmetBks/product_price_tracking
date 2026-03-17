import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildDashboardStats, buildLiveAlerts } from '@/lib/catalog';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const products = await prisma.product.findMany({
      include: {
        offers: {
          include: {
            subscriptions: {
              select: { id: true },
            },
          },
          orderBy: { updatedAt: 'desc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return NextResponse.json({
      stats: buildDashboardStats(products),
      alerts: buildLiveAlerts(products).slice(0, 12).map((alert) => ({
        ...alert,
        updatedAt: alert.updatedAt.toISOString(),
      })),
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Live dashboard route failed:', error);
    return NextResponse.json({ error: 'Canli dashboard olusturulamadi' }, { status: 500 });
  }
}
