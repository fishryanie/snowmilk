export const expenseEntriesUrl = "/api/expenses/entries";
export const expenseMonthUrl = (month: string) => `${expenseEntriesUrl}?month=${month}`;

export type ExpenseRow = {
  id: string;
  date: string;
  financeSourceId: string;
  description: string;
  amount: number;
  origin: "manual" | "sterilization" | "linked";
  unpaid?: boolean;
};

export type ExpenseMonth = {
  rows: ExpenseRow[];
  sources: { id: string; name: string }[];
};
