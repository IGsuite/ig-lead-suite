import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calendarDisposition } from "../src/lib/marketing-calendar";

const config = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));

test("deployment profiles keep native scheduling separate from the embedded service", () => {
  const standard = config("vercel.standalone.json");
  const embedded = config("vercel.workspace.json");
  const active = config("vercel.json");
  assert.ok([standard, embedded].some(profile => JSON.stringify(profile) === JSON.stringify(active)), "The active deployment must exactly match a reviewed profile");
  assert.equal(standard.crons.filter((job: {path: string}) => job.path === "/api/cron/dispatch").length, 1);
  assert.equal(standard.crons.find((job: {path: string}) => job.path === "/api/cron/dispatch").schedule, "* * * * *");
  assert.equal(standard.crons.find((job: {path: string}) => job.path === "/api/cron/connections").schedule, "*/15 * * * *");
  assert.equal(standard.crons.find((job: {path:string})=>job.path==="/api/cron/agent-pilot").schedule,"*/5 * * * *");
  const handler = "src/app/api/queues/dispatch/route.ts";
  assert.ok(readFileSync(new URL(`../${handler}`, import.meta.url), "utf8").includes("handleCallback"));
  const scheduler = readFileSync(new URL("../src/lib/dispatch-scheduler.ts", import.meta.url), "utf8");
  const topic = scheduler.match(/DISPATCH_TOPIC = "([^"]+)"/)?.[1];
  assert.ok(topic);
  assert.deepEqual(standard.functions[handler].experimentalTriggers, [{type: "queue/v2beta", topic}]);
  const importHandler = "src/app/api/queues/lead-imports/route.ts";
  assert.deepEqual(standard.functions[importHandler].experimentalTriggers, [{type:"queue/v2beta",topic:"lead-imports"}]);
  assert.ok(readFileSync(new URL(`../${importHandler}`,import.meta.url),"utf8").includes("handleCallback"));
  assert.deepEqual(embedded.crons, []);
  assert.equal(embedded.functions, undefined);
});

test("recovering the scheduler skips the missed morning and waits for the approved evening window", () => {
  const entry = {date: "2026-12-15", startTime: "09:00", endTime: "12:00", timezone: "America/New_York", status: "approved"};
  const evening = {...entry, startTime: "17:00", endTime: "20:00"};
  assert.equal(calendarDisposition(entry, true, new Date("2026-12-15T17:30:00Z")), "expired");
  assert.equal(calendarDisposition(evening, true, new Date("2026-12-15T21:59:59Z")), "future");
  assert.equal(calendarDisposition(evening, true, new Date("2026-12-15T22:00:00Z")), "due");
  assert.equal(calendarDisposition(evening, true, new Date("2026-12-16T01:00:00Z")), "expired");
});
