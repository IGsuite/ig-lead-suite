import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { Pool } from "pg";
import { getPrisma } from "../src/lib/db";
import { ensureSeeded, replaceWithSeed } from "../src/lib/neon-store-seed";
import { ensureDefaultAdmin } from "../src/lib/users-store";
import { STORE_VERSION } from "../src/lib/seed";

test("integration startup cannot seed, reset, bump versions or synchronize standalone accounts",{timeout:60000},async()=>{
  process.env.DATABASE_URL="postgresql://postgres@127.0.0.1:55458/postgres";
  delete process.env.COMMAND_CENTER_ONLY;
  const pg=await PGlite.create();
  for(const migration of (await readdir("prisma/migrations")).filter(name=>/^\d/.test(name)).sort())await pg.exec(await readFile(`prisma/migrations/${migration}/migration.sql`,"utf8"));
  const server=new PGLiteSocketServer({db:pg,host:"127.0.0.1",port:55458});await server.start();
  const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:false,max:1});
  (globalThis as unknown as {pgPool:Pool}).pgPool=pool;
  const db=getPrisma();
  try {
    await ensureSeeded();
    const before={companies:await db.entity.count(),leads:await db.lead.count(),users:await db.appUser.count()};
    process.env.COMMAND_CENTER_ONLY="true";
    await ensureSeeded();
    await ensureDefaultAdmin();
    assert.equal(await db.appUser.count(),before.users);
    await assert.rejects(replaceWithSeed(),/replacement is disabled/);
    await db.platformSettings.update({where:{id:"default"},data:{version:STORE_VERSION-1}});
    await assert.rejects(ensureSeeded(),/Automatic seeding and version updates are disabled/);
    assert.equal((await db.platformSettings.findUniqueOrThrow({where:{id:"default"}})).version,STORE_VERSION-1);
    await db.platformSettings.delete({where:{id:"default"}});
    await assert.rejects(ensureSeeded(),/Automatic seeding and version updates are disabled/);
    assert.equal(await db.platformSettings.count(),0);
    assert.equal(await db.entity.count(),before.companies);assert.equal(await db.lead.count(),before.leads);
  } finally {delete process.env.COMMAND_CENTER_ONLY;await db.$disconnect();await pool.end();await server.stop();await pg.close();}
});
