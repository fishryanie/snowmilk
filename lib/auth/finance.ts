import "server-only";

import { assertAuthEnvironment, financeRequiresSession } from "@/lib/auth/config";
import { AuthorizationError, requirePermission } from "@/lib/auth/dal";

export async function requireFinanceAccess(request: Request) {
  const host = request.headers.get("host");
  const loopbackHost = !host || /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  if (loopbackHost && !financeRequiresSession(new URL(request.url))) return null;
  try {
    assertAuthEnvironment();
  } catch {
    throw new AuthorizationError("Cần cấu hình đăng nhập chủ tiệm để mở sổ thu chi.", 503);
  }
  return requirePermission(request.headers, "finance:write");
}

export async function canAccessPersonalExpenses(request: Request) {
  try {
    await requireFinanceAccess(request);
    return true;
  } catch (error) {
    if (error instanceof AuthorizationError) return false;
    throw error;
  }
}
