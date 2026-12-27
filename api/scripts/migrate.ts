import { readdir, readFile } from "node:fs/promises";
import type pg from "pg";
import { getPool, withTransaction } from "../src/lib/db.ts";

const MIGRATIONS_FOLDER = new URL("../migrations/", import.meta.url);

async function applyIfNew(client: pg.PoolClient, fileName: string): Promise<void> {
  const applied = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [fileName]);
  if (applied.rowCount !== 0) return;
  await client.query(await readFile(new URL(fileName, MIGRATIONS_FOLDER), "utf8"));
  await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [fileName]);
  console.log(`Applied ${fileName}`);
}

async function main(): Promise<void> {
  const allFiles = await readdir(MIGRATIONS_FOLDER);
  const sqlFiles = allFiles.filter((fileName) => fileName.endsWith(".sql")).sort();

  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(1)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)");
    for (const fileName of sqlFiles) {
      await applyIfNew(client, fileName);
    }
  });
  await getPool().end();
}

await main();
