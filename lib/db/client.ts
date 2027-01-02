import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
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
  // On Vercel, warm instances that hold idle connections are what fill a small
  // free database (Aiven free allows about 20). Hand them back after 2 seconds.
  const onVercel = !!process.env.VERCEL;
  // A sleeping (frozen) serverless instance cannot run its own idle timer, so
  // it keeps its connections open and the free plan's 20 slots fill up. Ask
  // the database itself to end any session idle for 30 seconds on Vercel
  // (5 minutes for the always-on worker). The pool simply opens a new one.
  const idleSessionMs = onVercel ? 30_000 : 300_000;
  const pool = new pg.Pool({
    connectionString: connectionUrl.toString(),
    ssl: caCertificate ? { ca: caCertificate, rejectUnauthorized: true } : undefined,
    // Each warm Vercel function has its own pool. The free Aiven service can
    // run out of slots during a burst even when each instance caps at three.
    // Keep web instances to one connection; the long-lived worker may use a
    // separately configured cap.
    max: onVercel ? 1 : Number(process.env.DB_POOL_MAX ?? 3),
    idleTimeoutMillis: onVercel ? 2_000 : 10_000,
    connectionTimeoutMillis: 10_000,
    options: `-c idle_session_timeout=${idleSessionMs}`,
  });
  // A session ended by the database surfaces here; it must never crash the process.
  pool.on("error", (error) => console.warn("[DB pool]", error.message));
  const client = new PrismaClient({ adapter: new PrismaPg(pool) });
  // Blizsocials: a full database answers "too many connections" for a moment
  // when several instances start at once. Retry briefly instead of failing the
  // request, which otherwise signs people out ("Unauthorized") at random.
  return client.$extends({
    query: {
      async $allOperations({ args, query }) {
        for (let attempt = 0; ; attempt++) {
          try {
            return await query(args);
          } catch (error) {
            const m = error instanceof Error ? error.message : String(error);
            const transient = /too many (database )?(connections|clients)|remaining connection slots|connection terminated|idle-session timeout|terminating connection|timeout exceeded when trying to connect|ECONNRESET/i.test(m);
            if (!transient || attempt >= 5) throw error;
            await new Promise((r) => setTimeout(r, Math.min(250 * 2 ** attempt, 1500) + Math.random() * 400));
          }
        }
      },
    },
  }) as unknown as PrismaClient;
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
