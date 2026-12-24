import { prefetchApiData } from "@/lib/api-client";
import { financeMonthRange } from "@/lib/finance";
import { expenseMonthUrl } from "@/lib/expense-list";
import { vietnamDateKey } from "@/lib/vietnam-date";

/** Keep these keys identical to the initial queries used by each workspace. */
export function routeDataUrls(path: string, v2 = false, now = new Date()): string[] {
  const date = vietnamDateKey(now);
  const monthStart = `${date.slice(0, 7)}-01`;
  const dashboard = `/api/reports/dashboard?from=${monthStart}&to=${date}`;
  switch (path) {
    case "/dashboard": return [dashboard];
    case "/income": return [`/api/sales?limit=50&${new URLSearchParams(financeMonthRange(date.slice(0, 7)))}`];
    case "/products": return ["/api/product-onboarding"];
    case "/ingredients": return ["/api/ingredients?limit=500"];
    case "/purchases": return v2
      ? ["/api/v2/catalog/purchase-items", "/api/v2/purchase-receipts"]
      : [`/api/purchases?limit=500&from=${date}&to=${date}`, "/api/ingredients?limit=500"];
    case "/expenses": return [expenseMonthUrl(date.slice(0, 7))];
    case "/divestments": return ["/api/divestment-claims?v=0"];
    case "/reports": return [dashboard];
    case "/storefront/orders": return ["/api/storefront-admin/orders?"];
    case "/storefront/products": return ["/api/storefront-admin/catalog"];
    case "/storefront/settings": return ["/api/storefront-admin/settings"];
    default: return [];
  }
}

export function prefetchRouteData(path: string, v2 = false) {
  for (const url of routeDataUrls(path, v2)) prefetchApiData(url);
}
