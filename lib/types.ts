export const categories = {
  nature: "Nature",
  cities: "Cities",
  football: "Football",
} as const;
export type Category = keyof typeof categories;
export type Package = {
  id: "komplett";
  name: string;
  price: number;
  files: string[];
};
export type Variant = { slug: string; label: string };
export type Product = {
  slug: string;
  name: string;
  description: string;
  category: Category;
  available: boolean;
  /** Set by the admin; drives the hero link and the Popular list on the home page. */
  featured?: boolean;
  packages: Package[];
  /** Name shown for the whole variant group, e.g. on listing cards. */
  groupName?: string;
  /** Set on the primary product: all scenes of the group, primary included. */
  variants?: Variant[];
  /** Set on a non-primary scene: slug of the primary product of its group. */
  variantOf?: string;
};
export type CartEntry = { scene: string; package: string };
export type SignedLink = { file: string; url: string; expiresAt: Date };
