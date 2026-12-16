import assert from "node:assert/strict";
import { test } from "node:test";
import { configuredSendingDomains, mailboxMatchesBrand, resolveReplyBrand } from "../src/lib/reply-routing";
import type { Brand } from "../src/lib/types";

const abstract = { id: "abstract", domain: "abstractcapitalgroup.com", sendingSubdomain: "mail.abstractcapitalgroup.com", phoneNumbers: [] } as unknown as Brand;
const other = { id: "other", domain: "other.example", phoneNumbers: [] } as unknown as Brand;
const domains = ["getabstractcapitalgroup.com", "tryabstractcapitalgroup.com", "discoverabstractcapitalgroup.com", "abstractcapitalgroupgrowth.com", "abstractcapitalgroupmarketing.com", "abstractcapitalgrouptoday.com"];
const env = { SMARTLEAD_SENDING_DOMAINS: JSON.stringify({ abstract: domains }) };

test("purchased sender domains match only their explicitly assigned company", () => {
  for (const domain of domains) {
    assert.equal(mailboxMatchesBrand(`Abstract <CAPITAL@${domain.toUpperCase()}>`, abstract, env), true);
    assert.equal(mailboxMatchesBrand(`capital@${domain}`, other, env), false);
    assert.equal(resolveReplyBrand([abstract, other], { channel: "email", mailbox: `capital@${domain}` }, env).id, "abstract");
  }
  assert.equal(mailboxMatchesBrand("info@abstractcapitalgroup.com", abstract, {}), true);
  assert.equal(mailboxMatchesBrand("capital@getabstractcapitalgroup.com", abstract, {}), false);
});

test("lookalike domains, unassigned subdomains, and conflicting brand claims are rejected", () => {
  for (const domain of ["getabstractcapitalgroup.com.evil.example", "sub.getabstractcapitalgroup.com", "getabstractcapitalgroupx.com"]) {
    assert.equal(mailboxMatchesBrand(`capital@${domain}`, abstract, env), false);
  }
  assert.throws(() => resolveReplyBrand([abstract, other], { channel: "email", mailbox: "capital@getabstractcapitalgroup.com", brandId: "other" }, env));
  const shared = { SMARTLEAD_SENDING_DOMAINS: JSON.stringify({ abstract: domains, other: domains }) };
  assert.throws(() => resolveReplyBrand([abstract, other], { channel: "email", mailbox: "capital@getabstractcapitalgroup.com" }, shared), /shared across brands/);
});

test("invalid domain configuration fails closed", () => {
  for (const value of ["broken", "[]", '"text"', '{"abstract":"domain.example"}', '{"abstract":["*.example.com"]}', '{"abstract":["https://example.com"]}']) {
    assert.throws(() => configuredSendingDomains("abstract", { SMARTLEAD_SENDING_DOMAINS: value }));
  }
});
