import { expect, test } from "bun:test";
import { isSameOrigin } from "./request-origin";

test("browser writes match the public host and protocol, including the port", () => {
  const request = (headers: Record<string, string>) =>
    new Request("http://localhost:3107/api", { headers, method: "POST" });

  expect(isSameOrigin(request({ host: "127.0.0.1:3107", origin: "http://127.0.0.1:3107" }))).toBe(true);
  const proxy = { host: "shop.example", "x-forwarded-proto": "https" };
  expect(isSameOrigin(request({ ...proxy, origin: "https://shop.example" }))).toBe(true);
  for (const origin of ["http://shop.example", "https://shop.example:3001", "https://other.example", "null"]) {
    expect(isSameOrigin(request({ ...proxy, origin }))).toBe(false);
  }
  expect(isSameOrigin(request(proxy))).toBe(false);
});
