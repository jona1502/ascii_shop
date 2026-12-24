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

/** The code behind a promotion code id, such as "promo_WELCOME". */
const promotion = /^\/v1\/promotion_codes\/promo_([A-Za-z0-9]+)$/;

listen(ports.stripe, async (request, response) => {
  const code = promotion.exec(request.url)?.[1];
  if (code && request.method === "GET" && request.headers.host === hosts.stripe)
    return json(response, 200, {
      id: `promo_${code}`,
      object: "promotion_code",
      code,
    });
  if (
    request.headers.host !== hosts.stripe ||
    request.method !== "POST" ||
    request.url !== "/v1/checkout/sessions"
  )
    return unexpected(response, "stripe", request);
  const params = Object.fromEntries(
    new URLSearchParams((await body(request)).toString()),
  );
  const id = newId("cs_test");
  sessions.push({ id, params });
  json(response, 200, {
    id,
    object: "checkout.session",
    url: `https://${hosts.checkout}/c/pay/${id}`,
  });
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
    response.writeHead(200, {
      "content-type": stored.type,
      "content-length": stored.data.length,
    });
    response.end(request.method === "GET" ? stored.data : undefined);
  } else unexpected(response, "r2", request);
});

listen(ports.control, async (request, response) => {
  const url = new URL(request.url, "http://control");
  if (url.pathname === "/sessions") return json(response, 200, sessions);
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
