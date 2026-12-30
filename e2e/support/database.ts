// Test data straight into the throwaway database. Each test makes its own.
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { databaseURL } from "../env.ts";
import { storeObject } from "./standins";

export const db = new PrismaClient({ datasourceUrl: databaseURL });

export const unique = () => randomBytes(5).toString("hex");

export const newCustomer = () => {
  const id = unique();
  return {
    name: `Customer ${id}`,
    email: `customer-${id}@example.test`,
    password: `password-${id}`,
  };
};

/** A live scene with two files in storage. */
export async function createScene() {
  const id = unique();
  const scene = {
    slug: `e2e_${id}`,
    name: `Test scene ${id}`,
    price: 450,
    priceText: "€4.50",
    files: ["desktop.mp4", "still.png"],
  };
  const category = await db.category.findUniqueOrThrow({
    where: { slug: "nature" },
  });
  await db.product.create({
    data: {
      slug: scene.slug,
      name: scene.name,
      description: "Made by a browser test.",
      categoryId: category.id,
      status: "LIVE",
      price: scene.price,
      sortOrder: 1000,
      files: {
        create: scene.files.map((key, sortOrder) => ({ key, sortOrder })),
      },
    },
  });
  for (const file of scene.files)
    await storeObject(
      `${scene.slug}/${file}`,
      `content of ${scene.slug}/${file}`,
      file.endsWith(".mp4") ? "video/mp4" : "image/png",
    );
  return scene;
}

/** An admin of its own, so tests share no account and no second factor. */
export async function createAdmin() {
  const admin = newCustomer();
  const id = randomUUID();
  await db.user.create({
    data: {
      id,
      name: admin.name,
      email: admin.email,
      emailVerified: true,
      role: "admin",
      accounts: {
        create: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          password: await hashPassword(admin.password),
        },
      },
    },
  });
  return admin;
}

export async function setShopSettings(settings: {
  maintenanceMode?: boolean;
  checkoutEnabled?: boolean;
  withdrawalFunction?: boolean;
  newOrderMail?: boolean;
  quantityDiscounts?: { quantity: number; percent: number }[];
  promotionCodes?: boolean;
  promoBanner?: boolean;
  promoText?: string;
  promoCode?: string;
  customOrders?: boolean;
  customOrderLimit?: number;
}) {
  for (const [key, value] of Object.entries(settings))
    await db.setting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
}

export const openShop = () =>
  setShopSettings({
    maintenanceMode: false,
    checkoutEnabled: true,
    withdrawalFunction: false,
    quantityDiscounts: [],
    promotionCodes: false,
    promoBanner: false,
    promoText: "",
    promoCode: "",
    customOrders: false,
    customOrderLimit: 5,
  });
