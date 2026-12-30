// A customer with a paid custom order, without going through the checkout.
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db, newCustomer, unique } from "./database";

export async function createCustomer() {
  const customer = newCustomer();
  const id = randomUUID();
  await db.user.create({
    data: {
      id,
      name: customer.name,
      email: customer.email,
      emailVerified: true,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          password: await hashPassword(customer.password),
        },
      },
    },
  });
  return { ...customer, id };
}

/** A paid custom order in work, as the payment would leave it. */
export async function createCustomOrder(user: { id: string; email: string }) {
  const order = await db.order.create({
    data: {
      stripeSessionId: `cs_test_custom_${unique()}`,
      email: user.email,
      userId: user.id,
      total: 999,
      status: "PAID",
      country: "DE",
      consentAt: new Date(),
    },
  });
  const custom = await db.customOrder.create({
    data: {
      userId: user.id,
      orderId: order.id,
      motif: "city",
      description: "Hamburg harbour at night,\nwith the cranes.",
      screen: "2560x1440",
      priceCents: 999,
      status: "IN_PROGRESS",
    },
  });
  await db.orderItem.create({
    data: {
      orderId: order.id,
      scene: `custom_${custom.id}`,
      package: "komplett",
      name: "Custom wallpaper",
      price: 999,
    },
  });
  return custom;
}
