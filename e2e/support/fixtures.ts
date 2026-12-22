// Every test runs with a guarded browser: only the shop itself is reachable,
// and any other request of browser or server fails the test.
import { randomInt } from "node:crypto";
import { test as base, expect } from "@playwright/test";
import { baseURL, hosts, ports } from "../env.ts";
import { db, openShop } from "./database";
import { addViolation, readViolations } from "./violations";

export const test = base.extend<{ guard: void }>({
  // Sign-in limits count per client address. An own one per test keeps the
  // tests from running into each other's limit.
  extraHTTPHeaders: async ({}, provide) => {
    await provide({
      "cf-connecting-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`,
    });
  },
  guard: [
    async ({ context }, provide) => {
      const seen = readViolations().length;
      await openShop();
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === new URL(baseURL).origin) return route.continue();
        if (url.hostname === hosts.checkout)
          return route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><title>Checkout stand-in</title><h1>Checkout stand-in</h1>",
          });
        // Direct uploads of the admin to the private bucket.
        if (url.hostname === hosts.r2) {
          const upload = request.postDataBuffer();
          const response = await fetch(
            `http://127.0.0.1:${ports.r2}${url.pathname}${url.search}`,
            {
              method: request.method(),
              headers: {
                "x-e2e-host": url.hostname,
                "content-type": request.headers()["content-type"] ?? "",
              },
              body: upload && new Uint8Array(upload),
            },
          );
          return route.fulfill({
            status: response.status,
            headers: { "access-control-allow-origin": "*" },
          });
        }
        addViolation(`browser: ${request.method()} ${url.href}`);
        return route.abort();
      });
      await provide();
      await openShop();
      expect(readViolations().slice(seen), "unexpected outgoing requests").toEqual(
        [],
      );
    },
    { auto: true },
  ],
});

test.afterAll(() => db.$disconnect());

export { expect };
