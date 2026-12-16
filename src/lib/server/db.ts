import { Pool, type PoolClient } from "pg";

const globalDb = globalThis as typeof globalThis & { bobusangPool?: Pool };
function createPool() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 4000,
    statement_timeout: 15000,
  });
  pool.on("error", () => console.error("Idle database connection failed"));
  return pool;
}
export const db = (globalDb.bobusangPool ??= createPool());
export async function transaction<T>(work: (conn: PoolClient) => Promise<T>) {
  const conn = await db.connect();
  try {
    await conn.query("BEGIN");
    const result = await work(conn);
    await conn.query("COMMIT");
    return result;
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  } finally {
    conn.release();
  }
}
