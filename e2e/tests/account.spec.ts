import { confirmByMail, signIn, signUp } from "../support/auth";
import { createScene, db, newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";
import { addToCart, cartLink, openCart } from "../support/shop";

test("sign up, confirm by mail, sign in and keep both carts", async ({
  page,
  context,
}) => {
  const [saved, picked] = [await createScene(), await createScene()];
  const customer = newCustomer();

  // Put into the cart as a guest, before there is an account.
  await addToCart(page, picked.slug);
  await signUp(page, customer);
  await confirmByMail(page, customer);

  // Something the account already had in its cart.
  const user = await db.user.findUniqueOrThrow({
    where: { email: customer.email },
  });
  expect(user.emailVerified).toBe(true);
  await db.cart.create({
    data: {
      userId: user.id,
      items: { create: { scene: saved.slug, package: "komplett" } },
    },
  });

  await signIn(page, customer);
  await expect(cartLink(page, 2)).toBeVisible();
  await openCart(page, 2);
  for (const scene of [saved, picked])
    await expect(page.getByRole("link", { name: scene.name })).toBeVisible();

  // Moved into the account, not only shown next to it.
  const items = await db.cartItem.findMany({
    where: { cart: { userId: user.id } },
  });
  expect(items.map(({ scene }) => scene).sort()).toEqual(
    [saved.slug, picked.slug].sort(),
  );
  const cookies = await context.cookies();
  expect(cookies.map(({ name }) => name)).not.toContain("shop-cart");
});
