import { connection } from "next/server";
import { ExpenseList } from "@/components/expenses/expense-list";
import { vietnamDateKey } from "@/lib/vietnam-date";

export default async function ExpensesPage() {
  await connection();
  return <ExpenseList today={vietnamDateKey(new Date())} />;
}
