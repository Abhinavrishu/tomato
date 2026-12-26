// The connection to Postgres, and a helper that runs several queries as one transaction.
// Used by every module that reads or writes rows, and by scripts/migrate.ts.
import pg from "pg";
import { getConfig } from "./config.ts";

let pool: pg.Pool | null = null;

// One pool for the whole process: opening a new connection for every query is slow.
export function getPool(): pg.Pool {
  if (pool !== null) return pool;
  pool = new pg.Pool({ connectionString: getConfig().DATABASE_URL });
  // If Postgres restarts, idle connections report an error. Unhandled, it would crash Node.
  pool.on("error", (error) => console.error("Postgres connection error:", error.message));
  return pool;
}

export async function withTransaction<Result>(
  work: (client: pg.PoolClient) => Promise<Result>,
): Promise<Result> {
  // A transaction lives on one connection, so we borrow one and use only that one.
  const client = await getPool().connect();
  try {
    // TRANSACTION: everything between BEGIN and COMMIT happens completely or not at all.
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // Undo every change made since BEGIN, then let the caller see the error.
    await client.query("ROLLBACK");
    throw error;
  } finally {
    // Always give the connection back, or the pool runs out and the API hangs.
    client.release();
  }
}
