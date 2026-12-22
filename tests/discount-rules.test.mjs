import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/discount-rules.ts");

const steps = [
  { quantity: 3, percent: 15 },
  { quantity: 5, percent: 25 },
];
const sum = (values) => values.reduce((total, value) => total + value, 0);

// Deterministic, so that a failure can be repeated.
function random(seed) {
  let state = seed;
  return (from, to) => {
    state = (state * 48271) % 2147483647;
    return from + (state % (to - from + 1));
  };
}

function randomSteps(next) {
  const result = [];
  let quantity = 1;
  let percent = 0;
  for (let i = next(0, 5); i > 0; i--) {
    quantity += next(1, 7);
    percent += next(1, 18);
    result.push({ quantity, percent });
  }
  return result;
}

test("without steps nothing changes", async () => {
  const { quote } = await load();
  const result = quote([300, 300, 300, 300, 300], []);
  assert.deepEqual(result.prices, [300, 300, 300, 300, 300]);
  assert.equal(result.discount, 0);
  assert.equal(result.percent, 0);
  assert.equal(result.total, 1500);
  assert.equal(result.next, null);
});

test("the highest reached step applies and the next one is named", async () => {
  const { quote } = await load();
  const of = (count) => quote(Array(count).fill(300), steps);
  assert.deepEqual(of(1).next, { missing: 2, percent: 15 });
  assert.equal(of(2).discount, 0);
  assert.deepEqual(of(3).prices, [255, 255, 255]);
  assert.equal(of(3).total, 765);
  assert.deepEqual(of(3).next, { missing: 2, percent: 25 });
  assert.equal(of(5).total, 1125);
  assert.equal(of(5).discount, 375);
  assert.equal(of(6).percent, 25);
  assert.equal(of(6).next, null);
  assert.equal(quote([], steps).total, 0);
});

test("a price is rounded in favour of the customer", async () => {
  const { quote } = await load();
  assert.deepEqual(quote([99, 101, 333], steps).prices, [84, 85, 283]);
});

test("quotes hold for any prices, quantities and steps", async () => {
  const { quote, parseSteps, minimumCharge } = await load();
  const next = random(11);
  for (let run = 0; run < 20000; run++) {
    const list = Array.from({ length: next(1, 40) }, () =>
      next(0, 9) ? next(1, 2000) : next(1, 3),
    );
    const given = randomSteps(next);
    assert.ok(parseSteps(given), JSON.stringify(given));
    const result = quote(list, given);
    const label = JSON.stringify({ list, given });
    assert.equal(result.subtotal, sum(list), label);
    assert.equal(result.total, sum(result.prices), label);
    assert.equal(result.discount, result.subtotal - result.total, label);
    result.prices.forEach((price, index) => {
      assert.ok(Number.isSafeInteger(price) && price >= 1, label);
      assert.ok(price <= list[index], label);
    });
    assert.ok(result.total >= Math.min(result.subtotal, minimumCharge), label);
    // Never less than the advertised percentage, unless a floor applies.
    if (result.total > minimumCharge && list.every((price) => price >= 100))
      assert.ok(
        result.total * 100 <= result.subtotal * (100 - result.percent),
        label,
      );
    if (result.next)
      assert.ok(result.next.missing > 0 && result.next.percent > result.percent);
  }
});

test("a code discount is split over the items to the cent", async () => {
  const { allocateDiscount } = await load();
  assert.deepEqual(allocateDiscount(100, [300, 300, 300]), [34, 33, 33]);
  assert.deepEqual(allocateDiscount(900, [300, 300, 300]), [300, 300, 300]);
  assert.deepEqual(allocateDiscount(0, [300]), [0]);
  const next = random(5);
  for (let run = 0; run < 20000; run++) {
    const weights = Array.from({ length: next(1, 40) }, () =>
      next(0, 5) ? next(1, 100000) : next(1, 3),
    );
    const amount = next(0, sum(weights));
    const shares = allocateDiscount(amount, weights);
    const label = JSON.stringify({ amount, weights });
    assert.equal(sum(shares), amount, label);
    shares.forEach((share, index) =>
      assert.ok(share >= 0 && share <= weights[index], label),
    );
  }
  assert.throws(() => allocateDiscount(301, [300]));
  assert.throws(() => allocateDiscount(-1, [300]));
  assert.throws(() => allocateDiscount(1.5, [300]));
});

test("steps are validated", async () => {
  const { parseSteps } = await load();
  assert.deepEqual(parseSteps([]), []);
  assert.deepEqual(parseSteps(steps), steps);
  for (const bad of [
    null,
    "3:15",
    [{ quantity: 1, percent: 10 }],
    [{ quantity: 41, percent: 10 }],
    [{ quantity: 3, percent: 0 }],
    [{ quantity: 3, percent: 91 }],
    [{ quantity: 3, percent: 1.5 }],
    [{ quantity: "3", percent: 15 }],
    [{ quantity: 3 }],
    [steps[1], steps[0]],
    [steps[0], { quantity: 4, percent: 15 }],
    [steps[0], steps[0]],
    Array.from({ length: 6 }, (_, i) => ({ quantity: i + 2, percent: i + 1 })),
  ])
    assert.equal(parseSteps(bad), null, JSON.stringify(bad));
});

test("only the reported discount is accepted, to the cent", async () => {
  const { quote, settlePayment } = await load();
  const next = random(23);
  for (let run = 0; run < 5000; run++) {
    const list = Array.from({ length: next(1, 40) }, () => next(1, 3000));
    const { prices, total } = quote(list, randomSteps(next));
    const lines = prices.map((price, i) => ({ price, listPrice: list[i] }));
    const code = next(0, 3) ? next(0, total) : total;
    const label = JSON.stringify({ list, prices, code });
    const settled = settlePayment(lines, total - code, code);
    assert.ok(settled, label);
    assert.equal(sum(settled.paid), total - code, label);
    assert.equal(settled.discount, sum(list) - (total - code), label);
    settled.paid.forEach((paid, i) =>
      assert.ok(paid >= 0 && paid <= prices[i], label),
    );
    for (const wrong of [total - code - 1, total - code + 1])
      assert.equal(settlePayment(lines, wrong, code), null, label);
  }
  const lines = [{ price: 300, listPrice: 300 }];
  assert.equal(settlePayment(lines, 301, -1), null);
  assert.equal(settlePayment(lines, -1, 301), null);
  assert.equal(settlePayment(lines, 299.5, 0.5), null);
  assert.equal(settlePayment(lines, 200, 0), null);
});
