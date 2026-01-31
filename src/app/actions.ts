'use server'
import 'dotenv/config';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Global Prisma instance (production best practice)
const globalForPrisma = global as unknown as { prisma: PrismaClient };

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString,
  max: 1,  // Minimal pool size for development
  min: 0,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000,
});

const adapter = new PrismaPg(pool);
let prisma: PrismaClient;
try {
  prisma =
    globalForPrisma.prisma ||
    new PrismaClient({ adapter });
  if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
} catch (e) {
  console.error('Prisma initialization error:', e);
  prisma = {} as PrismaClient;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getProducts() {
  try {
    const attempts = 2;
    let lastError: any = null;
    for (let i = 0; i < attempts; i++) {
      try {
        return await prisma.product.findMany({
          orderBy: { createdAt: 'desc' },
          include: { priceHistory: true }
        });
      } catch (err) {
        lastError = err;
        console.warn(`getProducts attempt ${i + 1} failed:`, err?.message || err);
        await sleep(500 * (i + 1));
      }
    }
    console.error('getProducts failed after retries:', lastError);
    return [];
  } catch (error) {
    console.error('Error fetching products:', error);
    return [];
  }
}

export async function getProductById(id: string) {
  try {
    return await prisma.product.findUnique({
      where: { id },
      include: { priceHistory: true }
    });
  } catch (error) {
    console.error('Error fetching product:', error);
    throw error;
  }
}

export async function deleteProduct(id: string) {
  try {
    // Önce price history'i sil
    await prisma.priceHistory.deleteMany({
      where: { productId: id }
    });
    
    // Sonra ürünü sil
    return await prisma.product.delete({
      where: { id }
    });
  } catch (error) {
    console.error('Error deleting product:', error);
    throw error;
  }
}
