// Runs each .sql file in migrations/ once, in name order.
// The api container runs it before starting, and `npm test` runs it before the tests.
import { readdir, readFile } from "node:fs/promises";
import type pg from "pg";
import { getPool, withTransaction } from "../src/lib/db.ts";

// Built from this file's own address, so it works from any current folder.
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
  // sort() puts 001 before 002.
  const sqlFiles = allFiles.filter((fileName) => fileName.endsWith(".sql")).sort();

  // TRANSACTION: if any file fails, nothing from this run is kept.
  await withTransaction(async (client) => {
    // LOCK: a second copy of this script waits here until we commit, so no file runs twice.
    // The 1 is only the lock's name: every copy must ask for the same number.
    await client.query("SELECT pg_advisory_xact_lock(1)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)");
    for (const fileName of sqlFiles) {
      await applyIfNew(client, fileName);
    }
  });
  // Close the connections, or the script would never exit.
  await getPool().end();
}

await main();
