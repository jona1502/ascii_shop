import { categories } from "@/lib/types";
import type { Product, Package, Category } from "@/lib/types";
import aurora from "./aurora.json";
import campfire from "./campfire.json";
import underwater from "./underwater.json";
import cologne from "./cologne.json";
import cologne_day from "./cologne_day.json";
import bielefeld from "./bielefeld.json";
import nyc from "./nyc.json";
import fc_koeln from "./fc_koeln.json";
import arminia from "./arminia.json";
import order from "./order.json";
const scenes = {
  aurora,
  campfire,
  underwater,
  cologne,
  cologne_day,
  bielefeld,
  nyc,
  fc_koeln,
  arminia,
};
const catalog = order.map((slug) => {
  const scene = scenes[slug as keyof typeof scenes];
  if (!scene) throw new Error("Scene missing in order.json: " + slug);
  return scene;
}).map((product): Product => {
  const category = product.category;
  if (!isCategory(category)) throw new Error("Unknown category: " + category);
  if (product.packages.length !== 1)
    throw new Error("Exactly one package required: " + product.slug);
  const packages = product.packages.map((option): Package => {
    const id = option.id;
    if (id !== "komplett")
      throw new Error("Unknown package: " + id);
    if (!Number.isSafeInteger(option.price) || option.price <= 0)
      throw new Error("Invalid price: " + product.slug);
    return { ...option, id };
  });
  return { ...product, category, packages };
});
for (const product of catalog) {
  for (const { slug } of product.variants ?? [])
    if (!catalog.some((other) => other.slug === slug))
      throw new Error("Unknown variant: " + slug);
  if (product.variantOf && !catalog.some((p) => p.slug === product.variantOf))
    throw new Error("Unknown variant group: " + product.variantOf);
}
export default catalog;
function isCategory(value: string): value is Category {
  return Object.hasOwn(categories, value);
}
