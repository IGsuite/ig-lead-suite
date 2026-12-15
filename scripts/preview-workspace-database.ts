// Disposable demo database. No provider credentials or external database are used.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readFile, readdir } from "node:fs/promises";
import { Pool } from "pg";
import { ensureSeeded } from "../src/lib/neon-store-seed";
import { getPrisma } from "../src/lib/db";

async function main() {
if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("postgresql://postgres@127.0.0.1:55432/")) throw Error("Refusing to replace a non-preview database");
delete process.env.COMMAND_CENTER_ONLY;
process.env.DATABASE_URL = "postgresql://postgres@127.0.0.1:55432/postgres?sslmode=disable";
const db = await PGlite.create();
for (const migration of (await readdir("prisma/migrations")).filter(name => /^\d/.test(name)).sort()) await db.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 55432 });
await server.start();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false, max: 1 });
(globalThis as unknown as { pgPool: Pool }).pgPool = pool;
await ensureSeeded();
console.log(`Disposable Marketing preview database ready: ${await getPrisma().entity.count()} companies. Sending providers are not connected.`);
await pool.end();
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, async () => { await server.stop(); await db.close(); process.exit(); });

}
void main();
