import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/app/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient() {
  const databaseUrl = process.env.AIVEN_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is required");
  }

  const caCertificate = process.env.AIVEN_DATABASE_URL
    ? process.env.AIVEN_CA_CERT?.replace(/\\n/g, "\n")
    : undefined;
  if (process.env.AIVEN_DATABASE_URL && !caCertificate) {
    throw new Error("AIVEN_CA_CERT environment variable is required");
  }

  // node-postgres discards the explicit CA when sslmode is in the URL.
  const connectionUrl = new URL(databaseUrl);
  if (caCertificate) {
    connectionUrl.searchParams.delete("sslmode");
  }

  // Without an explicit cap, pg.Pool opens up to 10 connections per process and
  // the adapter was only given the connection string. On serverless every warm
  // instance builds its own pool, so two of them already exceeded the 15
  // connections of Supabase's free session pooler — surfacing as Prisma's
  // "Can't reach database server", which reads like an outage rather than an
  // exhausted pool. The cap is per-environment: small on Vercel, a bit higher
  // on the worker, which is a single long-lived process.
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: connectionUrl.toString(),
      ssl: caCertificate ? { ca: caCertificate, rejectUnauthorized: true } : undefined,
      max: Number(process.env.DB_POOL_MAX ?? 3),
      idleTimeoutMillis: 10_000,
    }),
  });
}

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }

  return globalForPrisma.prisma;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    return Reflect.get(getPrisma(), prop, receiver);
  },
});
