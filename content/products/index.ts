import { categories } from "@/lib/types";
import type { Product, Package, Category } from "@/lib/types";
import aurora from "./aurora.json";
import campfire from "./campfire.json";
import underwater from "./underwater.json";
import waves from "./waves.json";
import cologne from "./cologne.json";
import cologne_day from "./cologne_day.json";
import bielefeld from "./bielefeld.json";
import nyc from "./nyc.json";
import fc_koeln from "./fc_koeln.json";
import arminia from "./arminia.json";
export default [
  aurora,
  campfire,
  underwater,
  waves,
  cologne,
  cologne_day,
  bielefeld,
  nyc,
  fc_koeln,
  arminia,
].map((product): Product => {
  const category = product.category;
  if (!isCategory(category))
    throw new Error("Unbekannte Kategorie: " + category);
  const packages = product.packages.map((option): Package => {
    const id = option.id;
    if (id !== "desktop" && id !== "handy" && id !== "komplett")
      throw new Error("Unbekanntes Paket: " + id);
    if (!Number.isSafeInteger(option.price) || option.price <= 0)
      throw new Error("Ungültiger Preis: " + product.slug);
    return { ...option, id };
  });
  return { ...product, category, packages };
});
function isCategory(value: string): value is Category {
  return Object.hasOwn(categories, value);
}
