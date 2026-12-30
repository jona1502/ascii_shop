import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const scene = (slug, extra = {}) => ({
  id: slug,
  slug,
  name: "Custom wallpaper",
  description: "Private.",
  status: "DRAFT",
  price: 999,
  featured: false,
  sortOrder: 0,
  groupName: null,
  variantLabel: null,
  category: { slug: "nature" },
  primary: null,
  customOrderId: null,
  _count: { files: 1 },
  ...extra,
});

const fake = fakeDb({
  product: [scene("custom_c1", { customOrderId: "c1" }), scene("aurora")],
  productFile: [],
});
// lib/db.ts takes this client instead of making its own.
globalThis.prisma = fake.db;

const service = () => import("../lib/catalog-admin-service.ts");
const audit = async () => {};
const refused = (promise, message) =>
  assert.rejects(promise, (error) => {
    assert.match(error.message, message);
    return true;
  });

test("a private package is never for sale or featured", { todo: true }, async () => {
  const { updateScene } = await service();
  for (const change of [
    { status: "LIVE" },
    { status: "COMING_SOON" },
    { featured: true },
  ])
    await refused(updateScene("custom_c1", change, audit), /private package/);
});

test("a private package is in no variant group", { todo: true }, async () => {
  const { updateScene } = await service();
  await refused(
    updateScene("custom_c1", { primary: "aurora", variantLabel: "Night" }, audit),
    /private package/,
  );
  await refused(
    updateScene("aurora", { primary: "custom_c1", variantLabel: "Night" }, audit),
    /private package|variant/,
  );
});

test("no scene is created under the name of an order", { todo: true }, async () => {
  const { createScene } = await service();
  const body = {
    slug: "custom_c2",
    name: "X",
    description: "Y.",
    category: "nature",
    price: "3",
    status: "DRAFT",
    featured: false,
    sortOrder: "",
    groupName: "",
    variantLabel: "",
    primary: "",
  };
  await refused(createScene(body, audit), /reserved for custom orders/);
});

test("an uploaded package of an order is not offered for import", { todo: true }, async () => {
  const { importName, importKey } = await import("../lib/scene-import.ts");
  assert.equal(importName(importKey("custom_c2")), null);
  assert.equal(importName(importKey("aurora")), "aurora");
});
