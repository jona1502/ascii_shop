// Preloaded into the server under test (node --import), so the shop code needs
// no setting that could point a production server somewhere else. It sends the
// hosts of Stripe, Resend and R2 to the local stand-ins and refuses every other
// connection that would leave this machine. Only e2e/serve.mjs loads it; the
// Docker image does not contain this folder's caller.
import { appendFileSync } from "node:fs";
import https from "node:https";
import net from "node:net";
import { syncBuiltinESMExports } from "node:module";
import { hosts, ports, violationsFile } from "../env.ts";

const targets = new Map([
  [hosts.stripe, ports.stripe],
  [hosts.resend, ports.resend],
  [hosts.r2, ports.r2],
]);
const loopback = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "::"]);

function violation(text) {
  appendFileSync(violationsFile, `server: ${text}\n`);
  console.error(`[e2e] unexpected outgoing request: ${text}`);
}

// node:https (Stripe, AWS SDK): hand the agent a plain socket to the stand-in.
// The request keeps its Host header, so the stand-in sees the real host name.
const createConnection = https.Agent.prototype.createConnection;
https.Agent.prototype.createConnection = function (options, ...rest) {
  const port = targets.get(options.host ?? options.hostname);
  if (port) return net.connect({ host: "127.0.0.1", port });
  return createConnection.call(this, options, ...rest);
};

// fetch (Resend).
const realFetch = globalThis.fetch;
globalThis.fetch = function (input, init) {
  const url = new URL(input instanceof Request ? input.url : input);
  const port = targets.get(url.hostname);
  if (!port) return realFetch(input, init);
  const local = `http://127.0.0.1:${port}${url.pathname}${url.search}`;
  const request = new Request(input, init);
  request.headers.set("x-e2e-host", url.hostname);
  return realFetch(local, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
    duplex: "half",
  });
};

// The safety net below both: any TCP connection that leaves the machine.
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  // net.connect() passes its normalised arguments as one array.
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options =
    typeof first === "object"
      ? first
      : typeof first === "number"
        ? { host: typeof args[1] === "string" ? args[1] : undefined, port: first }
        : { path: first };
  const host = options.host ?? "localhost";
  if (options.path || loopback.has(host)) return connect.apply(this, args);
  violation(`${host}:${options.port}`);
  process.nextTick(() =>
    this.destroy(new Error(`e2e: outgoing connection to ${host} refused`)),
  );
  return this;
};

syncBuiltinESMExports();
