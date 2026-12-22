import test from "node:test";
import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

test("organic migration applies to the existing schema and prevents duplicate identities",async()=>{
  const db=await PGlite.create();
  try{
    for(const name of (await readdir("prisma/migrations")).filter(n=>/^\d/.test(n)).sort())await db.exec(await readFile(`prisma/migrations/${name}/migration.sql`,"utf8"));
    // Prove FK and unique constraints without creating any real company or touching production.
    await assert.rejects(db.query(`INSERT INTO "OrganicPost" ("id","entityId","creativeId","platform","accountId","program","campaign","caption","assetIds","status","observedAt","evidence","updatedAt") VALUES ('orphan','missing','c','instagram','account','HELOC','review','copy',ARRAY[]::text[],'draft',NOW(),'manual_provider_review',NOW())`));
    const indexes=await db.query<{indexname:string}>(`SELECT indexname FROM pg_indexes WHERE tablename='OrganicPost'`);
    assert.ok(indexes.rows.some(r=>r.indexname.includes("creativeId")));
    assert.ok(indexes.rows.some(r=>r.indexname.includes("providerPostId")));
    await db.exec(`INSERT INTO "Entity" (id,name,"shortName",focus,programs,domain,"sendingSubdomain","websiteUrl",crm,status,"phoneNumbers","tenDlcStatus","emailAuthStatus","updatedAt") VALUES ('fixture','Fixture','FX','test',ARRAY[]::text[],'example.invalid','mail.example.invalid','https://example.invalid','custom','setup',ARRAY[]::text[],'not_started','missing',NOW())`);
    await assert.rejects(db.query(`INSERT INTO "OrganicProviderSnapshot" ("entityId","sourceRevision","expiresAt","report","updatedAt") VALUES ('missing',1,NOW(),'{}',NOW())`),/foreign key/i);
    await db.query(`INSERT INTO "OrganicProviderSnapshot" ("entityId","sourceRevision","expiresAt","report","updatedAt") VALUES ('fixture',1,NOW(),'{}',NOW())`);
    await assert.rejects(db.query(`INSERT INTO "OrganicProviderSnapshot" ("entityId","sourceRevision","expiresAt","report","updatedAt") VALUES ('fixture',2,NOW(),'{}',NOW())`),/unique/i);
    const insert=`INSERT INTO "OrganicPost" ("id","entityId","creativeId","platform","accountId","program","campaign","caption","assetIds","status","observedAt","evidence","updatedAt","providerPostId") VALUES ($1,'fixture',$2,'instagram','account','HELOC','review','copy',ARRAY[]::text[],'draft',NOW(),'manual_provider_review',NOW(),$3)`;
    await db.query(insert,['one','creative-one','provider-one']);
    await assert.rejects(db.query(insert,['two','creative-one','provider-two']),/unique/i);
    await assert.rejects(db.query(insert,['three','creative-three','provider-one']),/unique/i);
    await db.query(insert,['four','creative-four',null]);
    await db.query(insert,['five','creative-five',null]);
    assert.equal((await db.query<{count:number}>(`SELECT COUNT(*)::int AS count FROM "OrganicPost"`)).rows[0].count,3);
  }finally{await db.close();}
});
