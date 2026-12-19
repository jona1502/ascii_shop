export const categories = {
  nature: "Nature",
  cities: "Cities",
  football: "Football",
} as const;
export type Category = keyof typeof categories;
export type Package = {
  id: "desktop" | "handy" | "komplett";
  name: string;
  price: number;
  files: string[];
};
export type Product = {
  slug: string;
  name: string;
  description: string;
  category: Category;
  available: boolean;
  packages: Package[];
};
export type CartEntry = { scene: string; package: string };
export type SignedLink = { file: string; url: string; expiresAt: Date };
