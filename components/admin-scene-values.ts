import type { SceneStatus } from "@/lib/catalog-admin";

// Not in the "use client" form file: a server component cannot read plain
// values (only components) from a client module.

export type SceneFormValues = {
  slug: string;
  name: string;
  description: string;
  category: string;
  /** EUR as typed, e.g. "3.00". */
  price: string;
  status: SceneStatus;
  featured: boolean;
  sortOrder: string;
  groupName: string;
  variantLabel: string;
  primary: string;
};

export const emptyScene: SceneFormValues = {
  slug: "",
  name: "",
  description: "",
  category: "",
  price: "",
  status: "DRAFT",
  featured: false,
  sortOrder: "",
  groupName: "",
  variantLabel: "",
  primary: "",
};
