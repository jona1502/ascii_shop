// Local stand-ins for Stripe, Resend and R2, one port each, plus a control port
// for the tests. Everything is kept in memory.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname } from "node:path";
import { hosts, ports, violationsFile } from "../env.ts";

mkdirSync(dirname(violationsFile), { recursive: true });
writeFileSync(violationsFile, "");

/** Parameters of every Checkout Session the shop asked for. */
const sessions = [];
const mails = [];
const objects = new Map();
let nextId = 0;
const newId = (prefix) =>
  `${prefix}_${Date.now().toString(36)}${(nextId++).toString(36)}`;

async function body(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function json(response, status, data) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(data));
}

function unexpected(response, service, request) {
  const host = request.headers["x-e2e-host"] ?? request.headers.host;
  appendFileSync(
    violationsFile,
    `${service} stand-in: ${request.method} ${host}${request.url}\n`,
  );
  json(response, 404, { error: "Unknown request to a stand-in." });
}

function listen(port, handler) {
  createServer((request, response) => {
    Promise.resolve(handler(request, response)).catch((error) => {
      console.error("[stand-in]", error);
      json(response, 500, { error: "Stand-in failed." });
    });
  }).listen(port, "127.0.0.1");
}

// Coupons and promotion codes as far as the admin and the banner use them.
const coupons = new Map();
const codes = new Map();
/** Answers by Idempotency-Key, replayed like Stripe does. */
const replies = new Map();
/** Status that every coupon and promotion code request fails with, or 0. */
let discountFailure = 0;
/** Coupon and promotion code requests so far. */
let discountCalls = 0;

const failureTypes = { 403: "invalid_request_error", 500: "api_error" };

async function discounts(request, response) {
  const url = new URL(request.url, `https://${hosts.stripe}`);
  const match = /^\/v1\/(coupons|promotion_codes)(?:\/([A-Za-z0-9_-]+))?$/.exec(
    url.pathname,
  );
  if (!match) return false;
  const [, kind, id] = match;
  const form = Object.fromEntries(
    new URLSearchParams((await body(request)).toString()),
  );
  discountCalls++;
  const refuse = (status, message, code) =>
    json(response, status, {
      error: {
        type: failureTypes[status] ?? "invalid_request_error",
        message,
        code,
      },
    });
  const page = (all) => {
    const after = url.searchParams.get("starting_after");
    const from = after ? all.findIndex((entry) => entry.id === after) + 1 : 0;
    const limit = Number(url.searchParams.get("limit") ?? 10);
    return {
      object: "list",
      data: all.slice(from, from + limit),
      has_more: from + limit < all.length,
    };
  };
  if (discountFailure) {
    refuse(discountFailure, "Invented failure that names rk_test_secret.");
    return true;
  }
  const key = request.headers["idempotency-key"];
  if (request.method === "POST" && replies.has(key)) {
    json(response, 200, replies.get(key));
    return true;
  }
  const reply = (data) => {
    if (request.method === "POST" && key) replies.set(key, data);
    json(response, 200, data);
    return true;
  };
  const expanded = (code) => ({
    ...code,
    promotion: { type: "coupon", coupon: coupons.get(code.promotion.coupon) ?? null },
  });
  const metadata = () =>
    Object.fromEntries(
      Object.entries(form).flatMap(([field, value]) => {
        const name = /^metadata\[(.+)\]$/.exec(field)?.[1];
        return name ? [[name, value]] : [];
      }),
    );
  const number = (name) => (form[name] ? Number(form[name]) : null);

  if (kind === "coupons" && request.method === "POST" && !id) {
    if (form.id && coupons.has(form.id)) {
      refuse(400, "Coupon already exists.", "resource_already_exists");
      return true;
    }
    const coupon = {
      id: form.id ?? newId("co"),
      name: form.name ?? null,
      metadata: metadata(),
      object: "coupon",
      valid: true,
      percent_off: number("percent_off"),
      amount_off: null,
      currency: null,
      duration: form.duration,
      max_redemptions: null,
      redeem_by: null,
      times_redeemed: 0,
    };
    coupon.max_redemptions = number("max_redemptions");
    coupon.redeem_by = number("redeem_by");
    coupons.set(coupon.id, coupon);
    return reply(coupon);
  }
  if (kind === "coupons" && request.method === "DELETE" && coupons.delete(id))
    return reply({ id, object: "coupon", deleted: true });
  if (kind === "coupons") {
    if (request.method === "GET" && !id)
      return reply(page([...coupons.values()].reverse()));
    const coupon = coupons.get(id);
    if (!coupon) {
      refuse(404, `No such coupon: '${id}'`, "resource_missing");
      return true;
    }
    if (request.method === "POST") Object.assign(coupon.metadata, metadata());
    return reply(coupon);
  }
  if (request.method === "GET" && !id) {
    const wanted = url.searchParams.get("code")?.toUpperCase();
    const all = [...codes.values()]
      .reverse()
      .filter((code) => !wanted || code.code === wanted)
      .filter((code) => url.searchParams.get("active") !== "true" || code.active);
    const result = page(all);
    return reply({ ...result, data: result.data.map(expanded) });
  }
  if (request.method === "POST" && !id) {
    if ([...codes.values()].some((code) => code.active && code.code === form.code)) {
      refuse(400, "An active promotion code with this code already exists.");
      return true;
    }
    const code = {
      id: `promo_${newId("e2e").replace("_", "")}`,
      object: "promotion_code",
      code: form.code,
      active: true,
      customer: null,
      expires_at: number("expires_at"),
      max_redemptions: number("max_redemptions"),
      times_redeemed: 0,
      restrictions: {
        first_time_transaction:
          form["restrictions[first_time_transaction]"] === "true",
      },
      promotion: { type: form["promotion[type]"], coupon: form["promotion[coupon]"] },
    };
    codes.set(code.id, code);
    return reply(code);
  }
  const code = codes.get(id);
  if (!code) return false;
  if (request.method === "POST") code.active = form.active === "true";
  return reply(expanded(code));
}

/** Creating, listing and expiring Checkout Sessions. */
async function checkoutSessions(request, response) {
  const url = new URL(request.url, `https://${hosts.stripe}`);
  const state = ({ id, status, metadata, created }) => ({
    id,
    object: "checkout.session",
    status,
    metadata,
    created,
  });
  const expire = /^\/v1\/checkout\/sessions\/(\w+)\/expire$/.exec(
    url.pathname,
  )?.[1];
  if (expire && request.method === "POST") {
    const session = sessions.find((entry) => entry.id === expire);
    if (session?.status !== "open") {
      json(response, 400, {
        error: { type: "invalid_request_error", message: "Not open." },
      });
      return true;
    }
    session.status = "expired";
    json(response, 200, state(session));
    return true;
  }
  const one = /^\/v1\/checkout\/sessions\/(cs_\w+)$/.exec(url.pathname)?.[1];
  if (one && request.method === "GET") {
    const session = sessions.find((entry) => entry.id === one);
    if (session) json(response, 200, state(session));
    else
      json(response, 404, {
        error: { type: "invalid_request_error", code: "resource_missing" },
      });
    return true;
  }
  if (url.pathname !== "/v1/checkout/sessions") return false;
  if (request.method === "GET") {
    const since = Number(url.searchParams.get("created[gte]") ?? 0);
    json(response, 200, {
      object: "list",
      data: sessions
        .filter((entry) => entry.created >= since)
        .reverse()
        .slice(0, 100)
        .map(state),
      has_more: false,
    });
    return true;
  }
  if (request.method !== "POST") return false;
  const params = Object.fromEntries(
    new URLSearchParams((await body(request)).toString()),
  );
  const coupon = coupons.get(params["discounts[0][coupon]"]);
  if (params["discounts[0][coupon]"] && !coupon) {
    json(response, 400, {
      error: { type: "invalid_request_error", message: "No such coupon." },
    });
    return true;
  }
  const subtotal = Object.entries(params)
    .filter(([name]) => name.endsWith("[price_data][unit_amount]"))
    .reduce((sum, [, value]) => sum + Number(value), 0);
  const session = {
    id: newId("cs_test"),
    params,
    status: "open",
    created: Math.floor(Date.now() / 1000),
    metadata: Object.fromEntries(
      Object.entries(params).flatMap(([field, value]) => {
        const name = /^metadata\[(.+)\]$/.exec(field)?.[1];
        return name ? [[name, value]] : [];
      }),
    ),
  };
  sessions.push(session);
  json(response, 200, {
    ...state(session),
    amount_total:
      subtotal - Math.round((subtotal * (coupon?.percent_off ?? 0)) / 100),
    url: `https://${hosts.checkout}/c/pay/${session.id}`,
  });
  return true;
}

/** The code behind a promotion code id, such as "promo_WELCOME". */
const promotion = /^\/v1\/promotion_codes\/promo_([A-Za-z0-9]+)$/;

listen(ports.stripe, async (request, response) => {
  if (
    request.headers.host === hosts.stripe &&
    /^\/v1\/(coupons|promotion_codes\b(?!\/promo_(?!e2e)))/.test(request.url) &&
    (await discounts(request, response))
  )
    return;
  // The health page only checks that the key is accepted.
  if (
    request.headers.host === hosts.stripe &&
    request.method === "GET" &&
    request.url === "/v1/balance"
  )
    return json(response, 200, { object: "balance" });
  const code = promotion.exec(request.url)?.[1];
  if (code && request.method === "GET" && request.headers.host === hosts.stripe)
    return json(response, 200, {
      id: `promo_${code}`,
      object: "promotion_code",
      code,
    });
  if (
    request.headers.host === hosts.stripe &&
    (await checkoutSessions(request, response))
  )
    return;
  return unexpected(response, "stripe", request);
});

listen(ports.resend, async (request, response) => {
  if (
    request.headers["x-e2e-host"] !== hosts.resend ||
    request.method !== "POST" ||
    request.url !== "/emails"
  )
    return unexpected(response, "resend", request);
  const mail = JSON.parse((await body(request)).toString());
  mails.push(mail);
  json(response, 200, { id: newId("mail") });
});

/** ListObjectsV2, always in one page. */
function list(response, prefix) {
  const escape = (text) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  const contents = [...objects.keys()]
    .filter((key) => key.startsWith(prefix))
    .sort()
    .map((key) => `<Contents><Key>${escape(key)}</Key></Contents>`);
  response.writeHead(200, { "content-type": "application/xml" });
  response.end(
    `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><IsTruncated>false</IsTruncated>${contents.join("")}</ListBucketResult>`,
  );
}

// Virtual-hosted S3: the bucket is in the host name, the key is the path.
listen(ports.r2, async (request, response) => {
  const url = new URL(request.url, `https://${hosts.r2}`);
  const key = decodeURIComponent(url.pathname.slice(1));
  const host = request.headers["x-e2e-host"] ?? request.headers.host;
  const signed =
    url.searchParams.has("X-Amz-Signature") ||
    request.headers.authorization?.startsWith("AWS4-HMAC-SHA256");
  const listing =
    request.method === "GET" && url.searchParams.get("list-type") === "2";
  // HeadBucket of the health page.
  if (host === hosts.r2 && !key && request.method === "HEAD" && signed)
    return response.writeHead(200).end();
  if (host !== hosts.r2 || (!key && !listing) || !signed)
    return unexpected(response, "r2", request);
  if (listing) return list(response, url.searchParams.get("prefix") ?? "");
  const stored = objects.get(key);
  if (request.method === "PUT") {
    const data = await body(request);
    objects.set(key, { data, type: request.headers["content-type"] });
    response.writeHead(200, { etag: '"e2e"' }).end();
  } else if (request.method === "DELETE") {
    objects.delete(key);
    response.writeHead(204).end();
  } else if (request.method === "HEAD" || request.method === "GET") {
    if (!stored) return response.writeHead(404).end();
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = Math.min(Number(range?.[2] || Infinity), stored.data.length - 1);
    const data = stored.data.subarray(start, end + 1);
    response.writeHead(range ? 206 : 200, {
      "content-type": stored.type,
      "content-length": data.length,
      ...(range && {
        "content-range": `bytes ${start}-${end}/${stored.data.length}`,
      }),
    });
    response.end(request.method === "GET" ? data : undefined);
  } else unexpected(response, "r2", request);
});

listen(ports.control, async (request, response) => {
  const url = new URL(request.url, "http://control");
  if (url.pathname === "/sessions") return json(response, 200, sessions);
  if (url.pathname === "/discounts")
    return json(response, 200, {
      calls: discountCalls,
      coupons: [...coupons.values()],
      codes: [...codes.values()],
    });
  if (url.pathname === "/discounts/failure" && request.method === "PUT") {
    discountFailure = Number(url.searchParams.get("status"));
    return response.writeHead(204).end();
  }
  // A payment or an expiry, as Stripe would record it.
  if (url.pathname === "/sessions/status" && request.method === "PUT") {
    const session = sessions.find(
      (entry) => entry.id === url.searchParams.get("id"),
    );
    session.status = url.searchParams.get("status");
    return response.writeHead(204).end();
  }
  if (url.pathname === "/discounts/coupon" && request.method === "PUT") {
    const coupon = coupons.get(url.searchParams.get("id"));
    Object.assign(coupon, JSON.parse((await body(request)).toString()));
    return response.writeHead(204).end();
  }
  // What happens in Stripe without the shop: a redemption or an expiry.
  if (url.pathname === "/discounts/code" && request.method === "PUT") {
    const code = codes.get(url.searchParams.get("id"));
    Object.assign(code, JSON.parse((await body(request)).toString()));
    return response.writeHead(204).end();
  }
  if (url.pathname === "/mails")
    return json(
      response,
      200,
      mails.filter((mail) =>
        [mail.to].flat().includes(url.searchParams.get("to")),
      ),
    );
  if (url.pathname === "/objects" && request.method === "PUT") {
    objects.set(url.searchParams.get("key"), {
      data: await body(request),
      type: request.headers["content-type"],
    });
    return response.writeHead(204).end();
  }
  if (url.pathname === "/") return json(response, 200, { ready: true });
  json(response, 404, { error: "Unknown control request." });
});
