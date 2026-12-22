import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/campaign-rules.ts");

test("only the fixed campaign names count", { todo: true }, async () => {
  const { campaigns, campaignName } = await load();
  assert.deepEqual([...campaigns], ["tiktok", "instagram", "youtube", "pinterest", "newsletter"]);
  for (const name of campaigns) assert.equal(campaignName(name), name);
  for (const input of [
    "TikTok",
    "tiktok ",
    "facebook",
    "tiktok&fbclid=abc",
    "https://example.test/",
    "",
    null,
    undefined,
    7,
    ["tiktok"],
  ]) {
    assert.equal(campaignName(input), null, String(input));
  }
});

test("only ?from= is read from the address", { todo: true }, async () => {
  const { campaignFromSearch } = await load();
  assert.equal(campaignFromSearch("?from=tiktok"), "tiktok");
  assert.equal(campaignFromSearch("?variant=day&from=youtube&fbclid=abc"), "youtube");
  assert.equal(campaignFromSearch("?from=someone%40example.test"), null);
  assert.equal(campaignFromSearch("?utm_source=tiktok&gclid=abc"), null);
  assert.equal(campaignFromSearch(""), null);
});

test("the checkout takes a name only when switched on and not opted out", { todo: true }, async () => {
  const { checkoutCampaign } = await load();
  const body = { channel: "tiktok" };
  assert.equal(checkoutCampaign(true, new Headers(), body), "tiktok");
  assert.equal(checkoutCampaign(false, new Headers(), body), null);
  assert.equal(checkoutCampaign(true, new Headers({ dnt: "1" }), body), null);
  assert.equal(checkoutCampaign(true, new Headers({ "sec-gpc": "1" }), body), null);
  assert.equal(checkoutCampaign(true, new Headers(), { channel: "x" }), null);
  assert.equal(checkoutCampaign(true, new Headers(), null), null);
});
