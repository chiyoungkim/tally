import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Boots a throwaway embedded Postgres, applies every SQL file in prisma/migrations in order
 * (the same files `prisma migrate deploy` would run), and exposes TEST_DATABASE_URL to the tests.
 * If Postgres can't start in this environment the DB-backed suites skip (loudly).
 */
export default async function setup() {
  // Test-only Prisma client (query-compiler engine, no native binary download); idempotent.
  execFileSync(process.execPath, [path.resolve(__dirname, "../../scripts/generate-test-client.mjs")], {
    stdio: "inherit",
  });

  const base = fs.mkdtempSync(path.join(os.tmpdir(), "tally-pg-"));
  fs.chmodSync(base, 0o777); // embedded-postgres drops to the `postgres` user when run as root
  const port = 20000 + Math.floor(Math.random() * 20000);
  const pg = new EmbeddedPostgres({
    databaseDir: path.join(base, "data"),
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });

  try {
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("tally_test");

    const url = `postgresql://postgres:postgres@localhost:${port}/tally_test`;
    const client = new Client({ connectionString: url });
    await client.connect();
    const migrationsDir = path.resolve(__dirname, "../../prisma/migrations");
    const dirs = fs
      .readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const dir of dirs) {
      await client.query(fs.readFileSync(path.join(migrationsDir, dir, "migration.sql"), "utf8"));
    }
    await client.end();
    process.env.TEST_DATABASE_URL = url;
  } catch (error) {
    console.warn(
      "\n!!! Embedded Postgres unavailable; DB-backed tests will be SKIPPED. Reason:",
      error,
    );
  }

  return async () => {
    try {
      await pg.stop();
    } catch {}
    fs.rmSync(base, { recursive: true, force: true });
  };
}
