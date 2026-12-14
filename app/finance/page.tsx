import type { Metadata } from "next";
import { connection } from "next/server";
import { FinanceWorkspace } from "@/components/finance/finance-workspace";
import { vietnamDateKey } from "@/lib/vietnam-date";

export const metadata: Metadata = { title: "Quản lý thu chi" };

export default async function FinancePage() {
  await connection();
  const today = vietnamDateKey(new Date());
  return <FinanceWorkspace today={today} />;
}
