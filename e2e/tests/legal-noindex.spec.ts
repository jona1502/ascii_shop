// The pages that name the seller, a private person, stay out of search engines.
// They are read without a browser, as a crawler sees them first.
import type { APIRequestContext } from "@playwright/test";
import { createScene } from "../support/database";
import { expect, test } from "../support/fixtures";

const legalPages = ["/imprint", "/privacy", "/terms", "/withdrawal"];

async function robotsTags(request: APIRequestContext, path: string) {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  return (await response.text()).match(/<meta name="robots"[^>]*>/g) ?? [];
}

for (const path of legalPages) {
  test(`${path} is reachable, linked and not indexed`, async ({
    page,
    request,
  }) => {
    expect(await robotsTags(request, path)).toEqual([
      '<meta name="robots" content="noindex"/>',
    ]);
    await page.goto("/");
    await expect(
      page.getByRole("contentinfo").locator(`a[href="${path}"]`),
    ).toBeVisible();
  });
}

test("the legal pages are not listed and not blocked for crawlers", async ({
  request,
}) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const robots = await (await request.get("/robots.txt")).text();
  const blocked = [...robots.matchAll(/^Disallow:\s*(\S+)/gim)].map(
    ([, prefix]) => prefix,
  );
  for (const path of legalPages) {
    expect(sitemap).not.toContain(`${path}</loc>`);
    // A crawler that may not fetch a page never sees its noindex.
    expect(blocked.filter((prefix) => path.startsWith(prefix))).toEqual([]);
  }
});

test("the home page and a product page stay indexable", async ({ request }) => {
  const scene = await createScene();
  for (const path of ["/", `/product/${scene.slug}`])
    expect((await robotsTags(request, path)).join(), path).not.toContain(
      "noindex",
    );
});
