import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type Db = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __pgPool?: Pool; __db?: Db };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Chybí proměnná prostředí DATABASE_URL.");
  }
  const pool = new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
  });
  // Na Vercelu (Fluid compute) zajistí korektní zavírání nečinných spojení.
  if (process.env.VERCEL) attachDatabasePool(pool);
  return pool;
}

function getDb(): Db {
  if (!globalForDb.__db) {
    globalForDb.__pgPool = createPool();
    globalForDb.__db = drizzle(globalForDb.__pgPool, { schema });
  }
  return globalForDb.__db;
}

/** Líně inicializovaná instance Drizzle (jinak by build bez DB neprošel). */
export const db = new Proxy({} as Db, {
  get(_target, prop, receiver) {
    const real = getDb();
    const value = Reflect.get(real, prop, receiver === db ? real : receiver);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

/** Ukončí pool spojení (testy, skripty). */
export async function closeDb() {
  await globalForDb.__pgPool?.end();
  globalForDb.__pgPool = undefined;
  globalForDb.__db = undefined;
}

export { schema };
