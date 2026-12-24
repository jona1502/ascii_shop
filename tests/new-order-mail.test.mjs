import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { render } from "react-email";
import "./helpers/tsx.mjs";

// Holds more than the mail may show: a caller could pass a whole order row.
const order = {
  id: "cmf0order000000001a2b3c4d",
  stripeSessionId: "cs_test_abc",
  email: "customer@example.test",
  country: "DE",
  createdAt: new Date("2026-12-24T14:05:00Z"),
  currency: "eur",
  total: 848,
  discount: 150,
  codeDiscount: 150,
  discountCode: "XMAS",
  discountPercent: null,
  items: [
    { scene: "sakura", name: "Sakura <3 & co", package: "komplett", price: 424 },
    { scene: "koi", name: "Koi Pond", package: "komplett", price: 424 },
  ],
};

async function mail() {
  const { NewOrderEmail, textOptions } = await import("../emails/templates.tsx");
  const { newOrderMail } = await import("../lib/notify-rules.ts");
  const { preview, sale, url } = newOrderMail(order, "https://shop.example");
  const element = createElement(NewOrderEmail, { preview, sale, url });
  const plain = (value) => value.replace(/[^\S\n]+/g, " ");
  return {
    html: plain((await render(element)).replaceAll("<!-- -->", "")),
    text: plain(
      await render(element, { plainText: true, htmlToTextOptions: textOptions }),
    ),
  };
}

test("the sale mail shows items, discount, total, time and the admin link", async () => {
  const { html, text } = await mail();
  for (const body of [html, text]) {
    for (const part of [
      "Koi Pond",
      "Wallpaper pack",
      "€4.24",
      "Discount (code XMAS), already included",
      "€1.50",
      "€8.48",
      "December 24, 2026 at 3:05 PM (Berlin time)",
      "#1A2B3C4D",
      "Stripe test mode",
      "https://shop.example/admin/orders/cmf0order000000001a2b3c4d",
    ])
      assert.ok(body.includes(part), part);
  }
  assert.match(text, /Total paid +€8\.48/);
  assert.ok(html.includes("Sakura &lt;3 &amp; co"));
  assert.ok(text.includes("Sakura <3 & co"));
});

test("the sale mail holds no customer data", async () => {
  const { html, text } = await mail();
  for (const body of [html, text]) {
    assert.doesNotMatch(body, /customer@example\.test/);
    assert.doesNotMatch(body, /\bDE\b|Germany/);
  }
});
