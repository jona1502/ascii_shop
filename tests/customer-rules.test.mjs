import test from "node:test";
import assert from "node:assert/strict";

// Pure rules for the admin customer management.
const load = () => import("../lib/customer-rules.ts");

test("anonymized email is deleted-<id>@anonymized.invalid", async () => {
  const { anonymizedEmail, isAnonymizedEmail } = await load();
  assert.equal(
    anonymizedEmail("u_123"),
    "deleted-u_123@anonymized.invalid",
  );
  assert.equal(isAnonymizedEmail("deleted-u_123@anonymized.invalid", "u_123"), true);
  assert.equal(isAnonymizedEmail("DELETED-U_123@ANONYMIZED.INVALID", "u_123"), true);
  assert.equal(isAnonymizedEmail("a@example.com", "u_123"), false);
  assert.equal(isAnonymizedEmail("a@anonymized.invalid.example.com", "u_123"), false);
});

test("anonymized user data clears the profile and bans the account", async () => {
  const { anonymizedUserData } = await load();
  assert.deepEqual(anonymizedUserData("u_1"), {
    email: "deleted-u_1@anonymized.invalid",
    name: "",
    image: null,
    emailVerified: false,
    banned: true,
    banReason: "Anonymized",
    banExpires: null,
  });
});

test("admins cannot ban or anonymize themselves or another admin", async () => {
  const { guardTarget } = await load();
  const admin = { id: "a", role: "admin" };
  const customer = { id: "c", role: "user" };
  assert.equal(guardTarget("a", customer, "ban"), null);
  assert.equal(guardTarget("a", customer, "anonymize"), null);
  assert.match(guardTarget("a", admin, "ban"), /yourself/);
  assert.match(guardTarget("a", admin, "anonymize"), /yourself/);
  assert.match(guardTarget("a", { id: "b", role: "admin" }, "ban"), /admin/i);
});

test("an already anonymized account cannot be anonymized again", async () => {
  const { guardTarget } = await load();
  const gone = {
    id: "c",
    role: "user",
    email: "deleted-c@anonymized.invalid",
  };
  assert.match(guardTarget("a", gone, "anonymize"), /already/);
});

test("ban reason is optional, trimmed and capped", async () => {
  const { parseBanReason } = await load();
  assert.deepEqual(parseBanReason(undefined), { ok: true, value: null });
  assert.deepEqual(parseBanReason("   "), { ok: true, value: null });
  assert.deepEqual(parseBanReason(" chargebacks "), {
    ok: true,
    value: "chargebacks",
  });
  assert.equal(parseBanReason(5).ok, false);
  assert.equal(parseBanReason("x".repeat(501)).ok, false);
  assert.equal(parseBanReason("x".repeat(500)).ok, true);
});

test("page and search parameters are normalized", async () => {
  const { parsePage, parseSearch, pageCount, pageSize } = await load();
  assert.equal(parsePage(undefined), 1);
  assert.equal(parsePage("3"), 3);
  assert.equal(parsePage(["2", "9"]), 2);
  for (const bad of ["0", "-1", "abc", "1.5", "", "99999999999"])
    assert.equal(parsePage(bad), 1, bad);
  assert.equal(parseSearch(undefined), "");
  assert.equal(parseSearch("  a@b.c "), "a@b.c");
  assert.equal(parseSearch("x".repeat(300)).length, 100);
  assert.equal(pageCount(0), 1);
  assert.equal(pageCount(pageSize), 1);
  assert.equal(pageCount(pageSize + 1), 2);
});

test("total spent is net of refunds and never negative", async () => {
  const { netSpent, spentStatuses } = await load();
  assert.equal(netSpent(1000, 250), 750);
  assert.equal(netSpent(null, null), 0);
  assert.equal(netSpent(100, 500), 0);
  assert.ok(spentStatuses.includes("PAID"));
  assert.ok(spentStatuses.includes("PARTIALLY_REFUNDED"));
  assert.ok(!spentStatuses.includes("PENDING"));
});

const sample = () => ({
  user: {
    id: "u1",
    name: "Ann",
    email: "ann@example.com",
    emailVerified: true,
    role: "user",
    image: null,
    banned: false,
    banReason: null,
    banExpires: null,
    createdAt: new Date("2026-01-01T10:00:00Z"),
    updatedAt: new Date("2026-02-01T10:00:00Z"),
  },
  accounts: [
    {
      id: "acc1",
      providerId: "credential",
      accountId: "u1",
      password: "scrypt$hash",
      accessToken: "at",
      refreshToken: "rt",
      idToken: "it",
      createdAt: new Date("2026-01-01T10:00:00Z"),
    },
  ],
  sessions: [
    {
      id: "s1",
      token: "secret-token",
      ipAddress: "203.0.113.7",
      userAgent: "Firefox",
      impersonatedBy: null,
      createdAt: new Date("2026-03-01T10:00:00Z"),
      expiresAt: new Date("2026-03-08T10:00:00Z"),
    },
  ],
  orders: [
    {
      id: "o1",
      email: "ann@example.com",
      status: "PAID",
      total: 300,
      subtotal: 252,
      tax: 48,
      country: "DE",
      currency: "eur",
      refundedAmount: 0,
      stripeSessionId: "cs_1",
      paymentIntentId: "pi_1",
      note: "called about the download",
      consentAt: new Date("2026-03-02T10:00:00Z"),
      consentText: "I agree to immediate delivery.",
      createdAt: new Date("2026-03-02T10:00:00Z"),
      items: [
        {
          id: "i1",
          scene: "aurora",
          package: "komplett",
          name: "Northern Lights",
          price: 300,
          links: [
            {
              id: "l1",
              file: "aurora-1920x1080.mp4",
              createdAt: new Date("2026-03-02T10:00:00Z"),
              expiresAt: new Date("2026-03-09T10:00:00Z"),
            },
          ],
        },
      ],
    },
  ],
  emails: [
    {
      kind: "order",
      status: "sent",
      to: "ann@example.com",
      error: "internal detail",
      providerId: "re_1",
      createdAt: new Date("2026-03-02T10:01:00Z"),
    },
  ],
  downloads: [],
});

test("GDPR export contains the data but no secrets", async () => {
  const { shapeCustomerExport } = await load();
  const out = shapeCustomerExport(sample(), new Date("2026-12-20T00:00:00Z"));
  assert.equal(out.exportedAt, "2026-12-20T00:00:00.000Z");
  assert.equal(out.user.email, "ann@example.com");
  assert.equal(out.user.createdAt, "2026-01-01T10:00:00.000Z");
  assert.deepEqual(out.accounts, [
    { provider: "credential", createdAt: "2026-01-01T10:00:00.000Z" },
  ]);
  assert.equal(out.sessions[0].ipAddress, "203.0.113.7");
  assert.equal(out.sessions[0].impersonated, false);
  assert.equal(out.orders[0].items[0].downloadLinks[0].file, "aurora-1920x1080.mp4");
  assert.equal(out.orders[0].tax, 48);
  assert.equal(out.orders[0].consentText, "I agree to immediate delivery.");
  assert.deepEqual(out.emails, [
    { kind: "order", status: "sent", createdAt: "2026-03-02T10:01:00.000Z" },
  ]);

  const text = JSON.stringify(out);
  for (const secret of ["scrypt$hash", "secret-token", "\"at\"", "\"rt\"", "\"it\"", "internal detail"])
    assert.ok(!text.includes(secret), secret);
  assert.ok(!/password|token/i.test(text.replace(/"exportedAt"/g, "")));
});

test("GDPR export includes the internal order note", async () => {
  const { shapeCustomerExport } = await load();
  const out = shapeCustomerExport(sample(), new Date("2026-12-20T00:00:00Z"));
  assert.equal(out.orders[0].note, "called about the download");
});

test("GDPR export says what became of a declaration", async () => {
  const { shapeCustomerExport } = await load();
  const declaration = {
    createdAt: new Date("2026-12-22T14:00:00Z"),
    name: "Ann",
    email: "ann@example.com",
    orderNumber: "o1",
    items: "",
  };
  const out = shapeCustomerExport(
    {
      ...sample(),
      withdrawals: [
        {
          ...declaration,
          confirmationSentAt: new Date("2026-12-22T14:00:02Z"),
          handledAt: new Date("2026-12-23T09:00:00Z"),
        },
        { ...declaration, confirmationSentAt: null, handledAt: null },
      ],
    },
    new Date("2026-12-24T00:00:00Z"),
  );
  assert.deepEqual(
    out.withdrawals.map((w) => [w.confirmationSentAt, w.handledAt]),
    [
      ["2026-12-22T14:00:02.000Z", "2026-12-23T09:00:00.000Z"],
      [null, null],
    ],
  );
});

test("GDPR export copes with empty collections", async () => {
  const { shapeCustomerExport } = await load();
  const input = { ...sample(), accounts: [], sessions: [], orders: [], emails: [] };
  const out = shapeCustomerExport(input, new Date("2026-12-20T00:00:00Z"));
  assert.deepEqual(out.orders, []);
  assert.deepEqual(out.sessions, []);
});

test("an anonymized account cannot be unbanned, verified or sent a reset", async () => {
  const { guardTarget } = await load();
  const gone = { id: "c", role: "user", email: "deleted-c@anonymized.invalid" };
  for (const action of ["unban", "verify", "reset"])
    assert.match(guardTarget("a", gone, action), /anonymized/, action);
  const live = { id: "c", role: "user", email: "c@example.com" };
  for (const action of ["unban", "verify", "reset"])
    assert.equal(guardTarget("a", live, action), null, action);
  // These actions are harmless on an admin account, even on oneself.
  assert.equal(guardTarget("a", { id: "a", role: "admin", email: "a@x.y" }, "reset"), null);
});

test("customer id is read from the admin API path", async () => {
  const { customerIdFromPath } = await load();
  assert.equal(
    customerIdFromPath("/api/admin/customers/abc123/ban"),
    "abc123",
  );
  assert.equal(
    customerIdFromPath("/api/admin/customers/6e1a13f8-2106-4614-817f/export"),
    "6e1a13f8-2106-4614-817f",
  );
  assert.equal(customerIdFromPath("/api/admin/customers/"), null);
  assert.equal(customerIdFromPath("/api/admin/orders/abc/ban"), null);
  assert.equal(customerIdFromPath("/api/admin/customers/a%2Fb/ban"), null);
  assert.equal(customerIdFromPath("/api/admin/customers/a b/ban"), null);
  assert.equal(customerIdFromPath(`/api/admin/customers/${"a".repeat(65)}/ban`), null);
});

test("sessions can be revoked and data exported for any account", async () => {
  const { guardTarget } = await load();
  const gone = { id: "c", role: "user", email: "deleted-c@anonymized.invalid" };
  const admin = { id: "a", role: "admin", email: "a@x.y" };
  for (const action of ["revoke", "export"]) {
    assert.equal(guardTarget("a", gone, action), null, action);
    assert.equal(guardTarget("a", admin, action), null, action);
  }
});

test(
  "only the exact anonymized address of the user counts as anonymized",
  async () => {
    const { anonymizedEmail, isAnonymizedEmail } = await load();
    const own = anonymizedEmail("u_1");
    assert.equal(isAnonymizedEmail(own, "u_1"), true);
    assert.equal(isAnonymizedEmail(own.toUpperCase(), "u_1"), true);
    assert.equal(isAnonymizedEmail(own, "u_2"), false);
    assert.equal(isAnonymizedEmail("x@anonymized.invalid", "u_1"), false);
    assert.equal(isAnonymizedEmail("a@example.com", "u_1"), false);
  },
);

test(
  "an address on the anonymized domain does not lock a normal account",
  async () => {
    const { guardTarget } = await load();
    const other = { id: "c", role: "user", email: "deleted-zzz@anonymized.invalid" };
    assert.equal(guardTarget("a", other, "anonymize"), null);
    assert.equal(guardTarget("a", other, "verify"), null);
  },
);

test(
  "an anonymized account cannot be banned again",
  async () => {
    const { guardTarget } = await load();
    const gone = { id: "c", role: "user", email: "deleted-c@anonymized.invalid" };
    assert.match(guardTarget("a", gone, "ban"), /anonymized/);
    assert.equal(guardTarget("a", gone, "revoke"), null);
    assert.equal(guardTarget("a", gone, "export"), null);
  },
);

test("customer totals count the same orders as the reports", async () => {
  const { spentStatuses } = await load();
  const { isCounted } = await import("../lib/report.ts");
  for (const status of [
    "PENDING",
    "PAID",
    "PARTIALLY_REFUNDED",
    "REFUNDED",
    "DISPUTED",
  ])
    assert.equal(
      spentStatuses.includes(status),
      isCounted({ status }),
      status,
    );
});

test("GDPR export includes the download records", async () => {
  const { shapeCustomerExport } = await load();
  const input = {
    ...sample(),
    downloads: [
      {
        id: "e1",
        orderId: "o1",
        downloadLinkId: "l1",
        file: "aurora/aurora-1920x1080.mp4",
        result: "redirected",
        ipHash: "abc123",
        createdAt: new Date("2026-03-02T11:00:00Z"),
      },
    ],
  };
  const out = shapeCustomerExport(input, new Date("2026-12-20T00:00:00Z"));
  assert.deepEqual(out.downloads, [
    {
      orderId: "o1",
      file: "aurora/aurora-1920x1080.mp4",
      result: "redirected",
      ipHash: "abc123",
      createdAt: "2026-03-02T11:00:00.000Z",
    },
  ]);
});

test("only the customer's own declarations give their address away", async () => {
  const { ownDeclarationAddresses } = await load();
  const customer = {
    name: "Ann  Example",
    emails: ["ann@example.com", "Old@example.com"],
  };
  const declarations = [
    { name: "ann example", email: "ann.work@example.org" },
    { name: "A. E.", email: "old@example.com" },
    { name: "Mallory", email: "mallory@example.net" },
  ];
  assert.deepEqual(ownDeclarationAddresses(declarations, customer), [
    "ann.work@example.org",
    "old@example.com",
  ]);
  // An account without a name matches nobody by name.
  assert.deepEqual(
    ownDeclarationAddresses([{ name: "", email: "x@example.net" }], {
      name: "",
      emails: [],
    }),
    [],
  );
});

const figureOrder = (day, overrides = {}) => ({
  userId: "u1",
  status: "PAID",
  stripeSessionId: "cs_live_a",
  total: 1000,
  refundedAmount: 0,
  createdAt: new Date(`2026-03-${day}T12:00:00Z`),
  ...overrides,
});

test("key figures count what the customer list counts", async () => {
  const { customerFigures } = await load();
  const figures = customerFigures(
    "u1",
    [
      figureOrder("01"),
      figureOrder("03", { status: "PARTIALLY_REFUNDED", refundedAmount: 400 }),
      figureOrder("02", { status: "REFUNDED", refundedAmount: 1000 }),
      figureOrder("09", { status: "PENDING" }),
      figureOrder("08", { userId: null }),
    ],
    {},
  );
  assert.deepEqual(figures, {
    orders: 3,
    spent: 1600,
    lastOrder: new Date("2026-03-03T12:00:00Z"),
    uncounted: 2,
  });
});

test("test orders count only while the shop has no live key", async () => {
  const { customerFigures } = await load();
  const orders = [figureOrder("01", { stripeSessionId: "cs_test_a" })];
  assert.equal(customerFigures("u1", orders, {}).spent, 1000);
  assert.deepEqual(
    customerFigures("u1", orders, { STRIPE_SECRET_KEY: "sk_live_x" }),
    { orders: 0, spent: 0, lastOrder: null, uncounted: 1 },
  );
});

test("a customer without orders has empty figures", async () => {
  const { customerFigures } = await load();
  assert.deepEqual(customerFigures("u1", [], {}), {
    orders: 0,
    spent: 0,
    lastOrder: null,
    uncounted: 0,
  });
});

test("GDPR export includes custom orders with brief and chat", { todo: true }, async () => {
  const { shapeCustomerExport } = await load();
  const at = new Date("2026-12-30T10:00:00Z");
  const out = shapeCustomerExport(
    {
      ...sample(),
      customOrders: [
        {
          id: "c1",
          createdAt: at,
          motif: "pet",
          description: "My dog",
          screen: "",
          priceCents: 999,
          status: "PREVIEW",
          orderId: "o1",
          stripeSessionId: "cs_test_1",
          approvedAt: null,
          deliveredAt: null,
          messages: [
            {
              author: "CUSTOMER",
              body: "Bigger ears",
              createdAt: at,
              attachments: [
                { name: "dog.jpg", contentType: "image/jpeg", size: 5, key: "secret-key" },
              ],
            },
          ],
        },
      ],
    },
    at,
  );
  const time = "2026-12-30T10:00:00.000Z";
  assert.deepEqual(out.customOrders, [
    {
      id: "c1",
      createdAt: time,
      motif: "pet",
      description: "My dog",
      screen: "",
      priceCents: 999,
      status: "PREVIEW",
      orderId: "o1",
      stripeSessionId: "cs_test_1",
      approvedAt: null,
      deliveredAt: null,
      messages: [
        {
          author: "CUSTOMER",
          body: "Bigger ears",
          createdAt: time,
          attachments: [{ name: "dog.jpg", contentType: "image/jpeg", size: 5 }],
        },
      ],
    },
  ]);
  assert.deepEqual(shapeCustomerExport(sample(), at).customOrders, []);
});
