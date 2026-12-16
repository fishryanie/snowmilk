import { apiFetch } from "@/lib/api-client";

export async function saveFinanceRecord(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", payload?: unknown) {
  const response = await apiFetch(url, {
    method,
    ...(payload === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) {
    throw new Error(body?.message ?? "Không thể lưu giao dịch.");
  }
  return String(body.message);
}
