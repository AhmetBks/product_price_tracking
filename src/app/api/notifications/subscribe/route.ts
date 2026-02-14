import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const offerId = String(body?.offerId || '').trim();

    if (!email || !offerId) {
      return NextResponse.json({ error: 'Email ve offerId zorunlu' }, { status: 400 });
    }

    const offer = await prisma.offer.findUnique({ where: { id: offerId } });
    if (!offer) {
      return NextResponse.json({ error: 'Teklif bulunamadi' }, { status: 404 });
    }

    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
      },
    });

    const existingSubscription = await prisma.subscription.findFirst({
      where: { email, offerId, userId: user.id },
    });

    if (!existingSubscription) {
      await prisma.subscription.create({
        data: {
          email,
          offerId,
          userId: user.id,
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Subscribe error:', error);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2021' || error.code === 'P2022') {
        return NextResponse.json(
          { error: 'Veritabani yapisi eksik. Migration calistirin.' },
          { status: 500 },
        );
      }
    }
    return NextResponse.json({ error: 'Abonelik olusturulamadi' }, { status: 500 });
  }
}
