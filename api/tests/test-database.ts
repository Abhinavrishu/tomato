// Gives the tests their own Postgres database and Redis database number.
// Used by vitest.config.ts, which runs the default function once before all tests.
import { execFileSync } from "node:child_process";
import { Redis } from "ioredis";
import pg from "pg";

const TEST_DATABASE = "tomato_test";

function withPath(address: string, path: string): string {
  const url = new URL(address);
  url.pathname = path;
  return url.toString();
}

export function testEnvironment(): Record<string, string> {
  const { DATABASE_URL, REDIS_URL } = process.env;
  if (!DATABASE_URL || !REDIS_URL) throw new Error("Set DATABASE_URL and REDIS_URL in .env");
  // Redis has numbered databases. The app uses 0, the tests use 1.
  return {
    DATABASE_URL: withPath(DATABASE_URL, TEST_DATABASE),
    REDIS_URL: withPath(REDIS_URL, "1"),
  };
}

async function createDatabaseIfMissing(): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [TEST_DATABASE]);
  if (found.rowCount === 0) await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
  await client.end();
}

export default async function setUp(): Promise<void> {
  await createDatabaseIfMissing();
  const environment = testEnvironment();
  const redis = new Redis(environment.REDIS_URL);
  // FLUSHDB: empties only database 1, so riders from the last run are gone.
  await redis.flushdb();
  await redis.quit();
  execFileSync(process.execPath, ["scripts/migrate.ts"], {
    env: { ...process.env, ...environment },
    stdio: "inherit",
  });
}
