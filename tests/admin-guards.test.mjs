import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("..", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const filesNamed = (folder, name) =>
  readdirSync(new URL(folder, root), { recursive: true })
    .filter((path) => path === name || path.endsWith(`/${name}`))
    .map((path) => `${folder}${path}`);

test("every admin page calls the shared guard", () => {
  const pages = filesNamed("app/admin/", "page.tsx");
  assert.ok(pages.length > 0);
  for (const page of pages)
    assert.match(read(page), /await requireAdmin\(\)/, page);
});

test("every admin API handler goes through adminRoute", () => {
  const routes = filesNamed("app/api/admin/", "route.ts");
  assert.ok(routes.length > 0);
  for (const route of routes) {
    const source = read(route);
    const handlers = source.match(/^export .*\b(GET|POST|PUT|PATCH|DELETE)\b.*$/gm);
    assert.ok(handlers, route);
    for (const handler of handlers)
      assert.match(handler, /= adminRoute\(/, `${route}: ${handler}`);
  }
});

test("the shared guard looks at the second factor of the session", () => {
  assert.match(read("lib/admin.ts"), /adminAccess\(/);
  assert.match(read("lib/admin-action.ts"), /adminAccess\(/);
});

test("sensitive admin actions ask for a fresh code", () => {
  for (const route of [
    "app/api/admin/customers/[id]/anonymize/route.ts",
    "app/api/admin/customers/[id]/export/route.ts",
    "app/api/admin/exports/[kind]/route.ts",
  ])
    assert.match(read(route), /freshCode: true/, route);
});

test("a refund asks for a fresh code", { todo: true }, () => {
  assert.match(read("app/api/admin/orders/[id]/refund/route.ts"), /freshCode: true/);
});
