import { describe, expect, test } from "bun:test";
import { financeRequiresSession } from "@/lib/auth/config";
import {
  permissionForRequest,
  roleCan,
} from "@/lib/auth/permissions";

describe("RBAC", () => {
  test("viewer is read-only", () => {
    expect(roleCan("viewer", "reports:read")).toBe(true);
    expect(roleCan("viewer", "sales:close")).toBe(false);
  });

  test("staff can operate but cannot reopen or change catalog", () => {
    expect(roleCan("staff", "purchases:write")).toBe(true);
    expect(roleCan("staff", "finance:write")).toBe(false);
    expect(roleCan("staff", "sales:close")).toBe(true);
    expect(roleCan("staff", "sales:reopen")).toBe(false);
    expect(roleCan("staff", "catalog:write")).toBe(false);
  });

  test("owner can manage every permission", () => {
    expect(roleCan("owner", "team:manage")).toBe(true);
  });

  test("route policy protects high-risk transitions", () => {
    expect(
      permissionForRequest("/api/v2/sales-days/2026-08-12/reopen", "POST"),
    ).toBe("sales:reopen");
    expect(
      permissionForRequest("/api/v2/purchase-receipts", "POST"),
    ).toBe("purchases:write");
    expect(permissionForRequest("/api/purchases", "POST")).toBe(
      "purchases:write",
    );
    expect(permissionForRequest("/api/expenses", "POST")).toBe(
      "finance:write",
    );
    expect(permissionForRequest("/api/finance/sources", "PATCH")).toBe("finance:write");
    expect(permissionForRequest("/api/finance/sources", "DELETE")).toBe("finance:write");
  });
});


test("simple daily closing follows sales permissions", () => {
  expect(permissionForRequest("/api/sales", "GET")).toBe("sales:read");
  expect(permissionForRequest("/api/sales", "POST")).toBe("sales:close");
  expect(roleCan("staff", "sales:close")).toBe(true);
  expect(roleCan("viewer", "sales:close")).toBe(false);
});

test("the household ledger requires owner permissions", () => {
  const permission = permissionForRequest("/api/finance/transactions", "GET");
  expect(permissionForRequest("/finance", "GET")).toBe(permission);
  expect(permission).toBe("finance:write");
  expect(roleCan("owner", permission)).toBe(true);
  expect(roleCan("staff", permission)).toBe(false);
  expect(roleCan("viewer", permission)).toBe(false);
});

test("finance requires a session outside loopback development fixtures", () => {
  const url = new URL("http://127.0.0.1:3001/finance");
  const env = { NODE_ENV: "development", MONGODB_URI: "mongodb://127.0.0.1:27017/snowmilk" };
  expect(financeRequiresSession(url, env)).toBe(false);
  expect(financeRequiresSession(url, { ...env, NODE_ENV: "production" })).toBe(true);
  expect(financeRequiresSession(url, { ...env, AUTH_ENFORCEMENT: "enabled" })).toBe(true);
  expect(financeRequiresSession(url, { ...env, MONGODB_URI: "mongodb+srv://cluster.example/snowmilk" })).toBe(true);
  expect(financeRequiresSession(new URL("http://example.test/finance"), env)).toBe(true);
});
