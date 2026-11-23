// Test-only Prisma client: generated from prisma/schema.prisma with the "client" engine type
// (query compiler, WASM), so it needs NO native query-engine download and works offline with the
// pg driver adapter. Output: node_modules/.prisma-test/client, aliased to "@prisma/client" by
// vitest.config.ts. The production client (plain `prisma generate`, native engine) is untouched.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "node_modules", ".prisma-test");
const schemaPath = path.join(outDir, "schema.prisma");
const stamp = path.join(outDir, "client", ".schema-hash");

const source = fs.readFileSync(path.join(root, "prisma", "schema.prisma"), "utf8");
const generator = `generator client {
  provider        = "prisma-client-js"
  output          = "./client"
  previewFeatures = ["queryCompiler", "driverAdapters"]
  engineType      = "client"
}`;
const schema = source.replace(/generator client \{[^}]*\}/, generator);
if (schema === source) throw new Error("generator client block not found in prisma/schema.prisma");
const hash = crypto.createHash("sha256").update(schema).digest("hex");

if (fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === hash) process.exit(0);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(schemaPath, schema);

// `prisma generate` still tries to fetch native engine binaries to checksum them even though the
// client engine never uses them. Point it at throwaway stubs so no network access is needed.
const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "prisma-stubs-"));
const stub = path.join(stubDir, "stub");
fs.writeFileSync(stub, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
try {
  execFileSync(
    process.execPath,
    [path.join(root, "node_modules", "prisma", "build", "index.js"), "generate", "--schema", schemaPath],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        PRISMA_SCHEMA_ENGINE_BINARY: stub,
        PRISMA_QUERY_ENGINE_LIBRARY: stub,
        PRISMA_QUERY_ENGINE_BINARY: stub,
        PRISMA_HIDE_UPDATE_MESSAGE: "1",
      },
    },
  );
} finally {
  fs.rmSync(stubDir, { recursive: true, force: true });
}
fs.writeFileSync(stamp, hash);
