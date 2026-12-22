import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { render } from "react-email";
import "./helpers/tsx.mjs";

const agreed = "I agree that delivery starts now & I lose <my> right.";

const item = (scene, name, price = 300) => ({ scene, name, price });

const order = (changes = {}) => ({
  id: "cmorder0000000000000000001",
  createdAt: new Date("2026-12-22T14:00:05Z"),
  consentAt: new Date("2026-12-22T13:58:00Z"),
  consentText: agreed,
  currency: "eur",
  total: 650,
  refundedAmount: 0,
  items: [
    item("cologne", "Cologne by Night", 300),
    item("cologne_day", "Cologne by Day", 350),
  ],
  ...changes,
});

const linksFor = (items) =>
  items.flatMap(({ scene }) =>
    ["1920x1080.mp4", "art.png"].map((suffix) => ({
      file: `${scene}/${scene}-${suffix}`,
      url: `https://shop.example/download/${scene}-${suffix}`,
      expiresAt: new Date("2026-12-29T14:00:05Z"),
    })),
  );

// Text and HTML of one mail, with plain spaces: the date formatter and the
// text conversion use other kinds of space.
async function mail(changes = {}, props = {}) {
  const { OrderEmail, textOptions } = await import("../emails/templates.tsx");
  const data = order(changes);
  const element = createElement(OrderEmail, {
    order: data,
    links: linksFor(data.items),
    renewed: false,
    renewUrl: "https://shop.example/help#new-links",
    installUrl: "https://shop.example/install",
    ...props,
  });
  const html = await render(element);
  const text = await render(element, {
    plainText: true,
    htmlToTextOptions: textOptions,
  });
  const plain = (value) => value.replace(/[^\S\n]+/g, " ");
  return { html: plain(html.replaceAll("<!-- -->", "")), text: plain(text) };
}

test("the mail states what was bought, when and at which price", async () => {
  const { html, text } = await mail();
  for (const body of [html, text]) {
    for (const part of [
      "cmorder0000000000000000001",
      "December 22, 2026 at 3:00 PM GMT+1",
      "Cologne by Night",
      "Cologne by Day",
      "€3.00",
      "€3.50",
      "€6.50",
    ])
      assert.ok(body.includes(part), part);
  }
  assert.match(text, /Cologne by Night +€3\.00/);
  assert.match(text, /Order total +€6\.50/);
});

test("the mail repeats the consent with its time", async () => {
  const { html, text } = await mail();
  assert.ok(text.includes("December 22, 2026 at 2:58 PM GMT+1"));
  assert.ok(text.includes(agreed));
  assert.ok(html.includes("December 22, 2026 at 2:58 PM GMT+1"));
  assert.ok(html.includes("now &amp; I lose &lt;my&gt; right."));
});

test("an order without a stored wording quotes nothing", async () => {
  const { text } = await mail({ consentText: null });
  assert.ok(!text.includes(agreed));
  assert.ok(!text.includes("“"));
  assert.match(text, /2:58 PM GMT\+1 you agreed to immediate delivery/);
});

test("the files follow their scene", async () => {
  const { html, text } = await mail();
  for (const body of [html, text]) {
    const at = [
      "Cologne by Night",
      "cologne-1920x1080.mp4",
      "cologne-art.png",
      "Cologne by Day",
      "cologne_day-1920x1080.mp4",
      "cologne_day-art.png",
      "Order total",
    ].map((part) => body.indexOf(part));
    assert.ok(at.every((value, index) => value > (at[index - 1] ?? -1)), `${at}`);
  }
});

test("names are escaped, and an item without one shows its scene", async () => {
  const long = "A".repeat(90);
  const items = [
    item("one", `<b>"Fire" & ${long}</b>`),
    item("old_scene", null, 350),
  ];
  const { html, text } = await mail({ items });
  assert.ok(!html.includes("<b>"));
  assert.ok(html.includes("&lt;b&gt;"));
  assert.ok(text.includes('<b>"Fire" &'));
  assert.match(text, /old_scene +€3\.50/);
  assert.ok(!text.includes("null"));
});

test("20 scenes are all listed once", async () => {
  const items = Array.from({ length: 20 }, (_, index) =>
    item(`scene${index}`, `Scene number ${index}.`),
  );
  const { html, text } = await mail({ items, total: 6000 });
  for (const { name, scene } of items) {
    assert.equal(text.split(name).length, 2, name);
    assert.equal(text.split(`/download/${scene}-art.png`).length, 2, scene);
  }
  assert.ok(text.includes("€60.00"));
  // Gmail cuts a message off at about 102 kB.
  assert.ok(Buffer.byteLength(html) < 90_000, `${Buffer.byteLength(html)}`);
});

// The first mail is retried with an idempotency key and must not change when
// a refund happens in between.
test("only a later mail names a refund", async () => {
  const changes = { refundedAmount: 300 };
  const first = await mail(changes);
  assert.ok(!first.text.includes("Refunded"));
  assert.equal(first.text, (await mail()).text);
  assert.equal(first.html, (await mail()).html);

  const later = await mail(changes, { renewed: true });
  assert.match(later.text, /Order total +€6\.50/);
  assert.match(later.text, /Refunded so far +€3\.00/);
  const full = await mail({}, { renewed: true });
  assert.ok(!full.text.includes("Refunded"));
});

test("the amounts are shown in the stored currency", async () => {
  const { text } = await mail({ currency: "usd" });
  assert.match(text, /Order total +\$6\.50/);
  assert.ok(!text.includes("€"));
});

test("a discounted order names the discount and the amounts add up", async () => {
  const { text } = await mail({
    total: 500,
    discount: 150,
    codeDiscount: 100,
    discountCode: "TIKTOK",
    discountPercent: 15,
    items: [
      item("cologne", "Cologne by Night", 240),
      item("cologne_day", "Cologne by Day", 260),
    ],
  });
  assert.match(text, /15% quantity discount, code TIKTOK/);
  assert.match(text, /\$|€1\.50/);
  assert.match(text, /€5\.00/);
});

const seller = {
  name: "Example <Studio>",
  address: ["1 Example Street", "00000 Example City"],
  contact: ["seller@example.test", "+00 000 000"],
};

test("the mail names the seller and the tax note when set", async () => {
  const { html, text } = await mail({}, { seller, taxNote: "Invented tax note." });
  for (const part of [
    "1 Example Street",
    "00000 Example City",
    "seller@example.test",
    "+00 000 000",
    "Invented tax note.",
  ]) {
    assert.ok(html.includes(part), part);
    assert.ok(text.includes(part), part);
  }
  assert.ok(text.includes("Example <Studio>"));
  assert.ok(html.includes("Example &lt;Studio&gt;"));
});

test("the mail appends the legal texts it is given", async () => {
  const legal = [
    {
      title: "Terms and Conditions",
      text: {
        version: "test-1",
        sections: [{ heading: "Invented heading", paragraphs: ["First.", "Second & last."] }],
      },
    },
  ];
  const { html, text } = await mail({}, { legal });
  for (const body of [html, text]) {
    const at = ["Order total", "test-1", "Invented heading", "First."].map(
      (part) => body.indexOf(part),
    );
    assert.ok(at.every((value, index) => value > (at[index - 1] ?? -1)), `${at}`);
  }
  assert.ok(text.includes("Second & last."));
  assert.ok(html.includes("Second &amp; last."));
});

test("without seller and texts the mail has neither", async () => {
  const { html, text } = await mail({}, { seller: undefined, taxNote: undefined, legal: [] });
  assert.equal(text, (await mail()).text);
  assert.equal(html, (await mail()).html);
  assert.ok(!/Seller|Terms and Conditions/.test(text));
});
