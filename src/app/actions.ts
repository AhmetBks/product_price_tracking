'use server';

import { prisma } from '@/lib/prisma';

export async function getProducts() {
  return prisma.product.findMany({
    include: {
      offers: {
        orderBy: { currentPrice: 'asc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function getProductById(id: string) {
  return prisma.product.findUnique({
    where: { id },
    include: {
      offers: {
        include: {
          priceHistory: {
            orderBy: { createdAt: 'desc' },
            take: 20,
          },
        },
      },
    },
  });
}

export async function deleteProductById(id: string) {
  return prisma.product.delete({ where: { id } });
}
