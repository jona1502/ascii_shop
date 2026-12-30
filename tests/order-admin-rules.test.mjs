import test from "node:test";
import assert from "node:assert/strict";

// Pure rules for the admin order management.
const load = () => import("../lib/order-admin-rules.ts");

const none = {
  q: "",
  status: null,
  country: null,
  from: null,
  to: null,
  mail: null,
};

test("no parameters mean no filter and page 1", async () => {
  const { parseOrderFilter, isFiltered, buildOrderWhere } = await load();
  const { filter, page } = parseOrderFilter({});
  assert.deepEqual(filter, none);
  assert.equal(page, 1);
  assert.equal(isFiltered(filter), false);
  assert.deepEqual(buildOrderWhere(filter), {});
});

test("valid parameters are read, the first of repeated ones wins", async () => {
  const { parseOrderFilter, isFiltered } = await load();
  const { filter, page } = parseOrderFilter({
    q: ["  ann@example.com ", "other"],
    status: "PAID",
    country: "de",
    from: "2026-12-01",
    to: "2026-12-31",
    mail: "unsent",
    page: "3",
  });
  assert.deepEqual(filter, {
    q: "ann@example.com",
    status: "PAID",
    country: "DE",
    from: "2026-12-01",
    to: "2026-12-31",
    mail: "unsent",
  });
  assert.equal(page, 3);
  assert.equal(isFiltered(filter), true);
});

test("invalid values are ignored, never an error", async () => {
  const { parseOrderFilter } = await load();
  const { filter, page } = parseOrderFilter({
    q: "a\u0000b",
    status: "toString",
    country: "Germany",
    from: "2026-02-30",
    to: "tomorrow",
    mail: "sent",
    page: "-1",
  });
  assert.deepEqual(filter, none);
  assert.equal(page, 1);
});

test("a reversed date range is ignored", async () => {
  const { parseOrderFilter } = await load();
  const { filter } = parseOrderFilter({ from: "2026-12-02", to: "2026-12-01" });
  assert.equal(filter.from, null);
  assert.equal(filter.to, null);
});

test("unknown is a country filter of its own", async () => {
  const { parseOrderFilter, buildOrderWhere } = await load();
  const { filter } = parseOrderFilter({ country: "unknown" });
  assert.equal(filter.country, "unknown");
  assert.deepEqual(buildOrderWhere(filter), { AND: [{ country: null }] });
});

test("search matches the email or an exact id", async () => {
  const { buildOrderWhere } = await load();
  assert.deepEqual(buildOrderWhere({ ...none, q: "pi1" }), {
    AND: [
      {
        OR: [
          { email: { contains: "pi1", mode: "insensitive" } },
          { id: "pi1" },
          { stripeSessionId: "pi1" },
          { paymentIntentId: "pi1" },
        ],
      },
    ],
  });
});

test("search wildcards are taken literally in the email", async () => {
  const { buildOrderWhere } = await load();
  const [email, id] = buildOrderWhere({ ...none, q: "a_b%c\\d" }).AND[0].OR;
  assert.equal(email.email.contains, "a\\_b\\%c\\\\d");
  assert.equal(id.id, "a_b%c\\d");
});

test("dates are inclusive Berlin days and either end may be open", async () => {
  const { buildOrderWhere } = await load();
  const range = (from, to) =>
    buildOrderWhere({ ...none, from, to }).AND[0].createdAt;
  // Summer time starts on 2026-03-29, so that day is 23 hours long.
  assert.deepEqual(range("2026-03-29", "2026-03-29"), {
    gte: new Date("2026-03-28T23:00:00Z"),
    lt: new Date("2026-03-29T22:00:00Z"),
  });
  assert.deepEqual(range("2026-12-01", null), {
    gte: new Date("2026-11-30T23:00:00Z"),
  });
  assert.deepEqual(range(null, "2026-12-01"), {
    lt: new Date("2026-12-01T23:00:00Z"),
  });
});

test("mail not sent means downloadable without mailedAt and keeps the status filter", async () => {
  const { buildOrderWhere } = await load();
  assert.deepEqual(
    buildOrderWhere({ ...none, status: "REFUNDED", mail: "unsent" }),
    {
      AND: [
        { status: "REFUNDED" },
        {
          status: { in: ["PAID", "PARTIALLY_REFUNDED"] },
          mailedAt: null,
          AND: [
            {
              NOT: {
                email: {
                  endsWith: "@anonymized.invalid",
                  mode: "insensitive",
                },
              },
            },
            {
              NOT: {
                customOrder: { is: { status: { not: "DELIVERED" } } },
              },
            },
          ],
        },
      ],
    },
  );
});

test("page links keep every filter", async () => {
  const { orderListHref } = await load();
  assert.equal(orderListHref(none, 1), "/admin/orders");
  assert.equal(
    orderListHref(
      {
        q: "a&b",
        status: "PAID",
        country: "unknown",
        from: "2026-12-01",
        to: "2026-12-31",
        mail: "unsent",
      },
      2,
    ),
    "/admin/orders?q=a%26b&status=PAID&country=unknown&from=2026-12-01&to=2026-12-31&mail=unsent&page=2",
  );
});

test("country codes get a readable name, missing ones are Unknown", async () => {
  const { countryLabel } = await load();
  assert.equal(countryLabel("DE"), "Germany (DE)");
  assert.equal(countryLabel(null), "Unknown");
});

test("the Stripe link needs a payment intent and follows the test mode", async () => {
  const { stripePaymentUrl } = await load();
  assert.equal(stripePaymentUrl("cs_test_1", null), null);
  assert.equal(
    stripePaymentUrl("cs_test_1", "pi_1"),
    "https://dashboard.stripe.com/test/payments/pi_1",
  );
  assert.equal(
    stripePaymentUrl("cs_live_1", "pi_2"),
    "https://dashboard.stripe.com/payments/pi_2",
  );
});

test("order id is read from the admin API path", async () => {
  const { orderIdFromPath, isOrderId } = await load();
  assert.equal(orderIdFromPath("/api/admin/orders/abc123/note"), "abc123");
  assert.equal(orderIdFromPath("/api/admin/orders/"), null);
  assert.equal(orderIdFromPath("/api/admin/customers/abc/note"), null);
  assert.equal(orderIdFromPath("/api/admin/orders/a%2Fb/note"), null);
  assert.equal(orderIdFromPath(`/api/admin/orders/${"a".repeat(65)}/note`), null);
  assert.equal(isOrderId("abc_1-2"), true);
  assert.equal(isOrderId("a b"), false);
});

test("mails and links are only for orders with downloads", async () => {
  const { paidBlocker, mailBlocker } = await load();
  const email = "a@example.com";
  assert.equal(paidBlocker({ status: "PARTIALLY_REFUNDED" }), null);
  assert.equal(mailBlocker({ status: "PARTIALLY_REFUNDED", email }), null);
  for (const status of ["PENDING", "REFUNDED", "DISPUTED"]) {
    assert.match(paidBlocker({ status }), /paid/i, status);
    assert.match(mailBlocker({ status, email }), /paid/i, status);
  }
  assert.equal(paidBlocker({ status: "PAID" }), null);
  assert.equal(mailBlocker({ status: "PAID", email }), null);
});

test("no mail goes to an anonymized address", async () => {
  const { mailBlocker } = await load();
  assert.match(
    mailBlocker({ status: "PAID", email: "Deleted-u1@Anonymized.invalid" }),
    /anonymized/,
  );
});

test("a note is trimmed, capped at 2000 characters and empty clears it", async () => {
  const { parseNote } = await load();
  assert.deepEqual(parseNote("  call back \r\nlater "), {
    ok: true,
    value: "call back \nlater",
  });
  assert.deepEqual(parseNote("   "), { ok: true, value: null });
  assert.deepEqual(parseNote(""), { ok: true, value: null });
  assert.equal(parseNote("x".repeat(2000)).ok, true);
  assert.equal(parseNote("x".repeat(2001)).ok, false);
  for (const bad of [undefined, null, 5, "a\u0000b"])
    assert.equal(parseNote(bad).ok, false);
});

const paidOrder = {
  status: "PAID",
  stripeSessionId: "cs_live_1",
  email: "old@example.com",
  userId: null,
};

test("an address can be corrected on a paid guest order only", async () => {
  const { changeEmailBlocker } = await load();
  assert.equal(changeEmailBlocker(paidOrder, {}), null);
  for (const [changes, reason] of [
    [{ status: "REFUNDED" }, /paid/i],
    [{ stripeSessionId: "cs_test_1" }, /test mode/],
    [{ email: "deleted-u1@anonymized.invalid" }, /anonymized/],
    [{ userId: "u1" }, /account/],
  ])
    assert.match(
      changeEmailBlocker(
        { ...paidOrder, ...changes },
        { STRIPE_SECRET_KEY: "sk_live_x" },
      ),
      reason,
    );
});

test("a corrected address is one plain address, stored in lower case", async () => {
  const { parseEmailChange } = await load();
  const parse = (email) =>
    parseEmailChange({ email, confirmed: true }, "Old@example.com");
  assert.deepEqual(parse("  New.O'Neil+x@Example.com "), {
    ok: true,
    value: "new.o'neil+x@example.com",
  });
  for (const email of [
    undefined,
    7,
    "",
    "new",
    "new@example",
    "a@example.com,b@example.com",
    "a@example.com b@example.com",
    "Name <a@example.com>",
    "a@example.com\0",
    "a@anonymized.invalid",
    `${"a".repeat(250)}@example.com`,
    "old@EXAMPLE.com",
  ])
    assert.equal(parse(email).ok, false, String(email));
});

test("the admin has to confirm having checked the buyer", async () => {
  const { parseEmailChange } = await load();
  for (const confirmed of [undefined, false, "true", 1])
    assert.equal(
      parseEmailChange({ email: "new@example.com", confirmed }, "o@example.com")
        .ok,
      false,
    );
});
