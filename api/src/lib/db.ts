import pg from "pg";
import { getConfig } from "./config.ts";

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (pool !== null) return pool;
  pool = new pg.Pool({ connectionString: getConfig().DATABASE_URL });
  pool.on("error", (error) => console.error("Postgres connection error:", error.message));
  return pool;
}

export async function withTransaction<Result>(
  work: (client: pg.PoolClient) => Promise<Result>,
): Promise<Result> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
