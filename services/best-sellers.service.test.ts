import { expect, test } from "bun:test";
import { createSellerLoader } from "./best-sellers.service";

test("concurrent loads share a catalog read until expiry or scope change", async () => {
  let reads = 0;
  const load = createSellerLoader(async () => {
    reads++;
    return [];
  });
  const [a, b] = await Promise.all([load("shop", 0), load("shop", 1)]);
  expect(a).toBe(b);
  expect(await load("shop", 59999)).toBe(a);
  expect(reads).toBe(1);
  expect(await load("shop", 60000)).not.toBe(a);
  await load("another", 60001);
  expect(reads).toBe(3);
});

test("catalog failures can be retried immediately", async () => {
  let reads = 0;
  const load = createSellerLoader(async () => {
    if (!reads++) throw new Error("offline");
    return [];
  });
  await expect(load("shop")).rejects.toThrow("offline");
  expect((await load("shop"))([]).bestSellers).toEqual([]);
});
