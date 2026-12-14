import { isExpensePaid, type ExpensePaymentStatus } from "@/lib/expense-payment-status";

export const householdScopes = ["personal", "family"] as const;
export const financeScopes = ["business", ...householdScopes] as const;
export const financeDirections = ["income", "expense"] as const;

export type FinanceScope = (typeof financeScopes)[number];
export type HouseholdScope = (typeof householdScopes)[number];
export type FinanceDirection = (typeof financeDirections)[number];

export const financeScopeLabels = {
  business: "Tiệm",
  personal: "Cá nhân",
  family: "Cá nhân (sổ cũ)",
} satisfies Record<FinanceScope, string>;

// Older expense documents belong to the business ledger until reclassified.
export const businessExpenseFilter = { financeScope: { $in: ["business", null] } };
export const householdEntryFilter = { financeScope: { $in: [...householdScopes] } };

export const expenseLogUrl = "/api/expenses?view=log";
export const expenseScopes = ["business", "personal"] as const;
export const expenseScopeOptions = [
  { value: "business", label: "Tiệm", color: "default" },
  { value: "personal", label: "Cá nhân", color: "purple" },
] as const;

export const expenseLogFilter = {
  financeScope: { $in: [...financeScopes, null] },
  financeDirection: { $ne: "income" },
};

export type FinanceEntry = {
  id: string;
  date: string;
  paidDate?: string;
  scope: HouseholdScope;
  direction: FinanceDirection;
  category: string;
  description: string;
  amount: number;
  paymentStatus: ExpensePaymentStatus;
  note: string;
};

export type CashFlow = { cashIn: number; cashOut: number };

export const spendingCategories = [
  "Điện", "Nước", "Đi chợ", "Ăn uống", "Mua sắm", "Dịch vụ", "Đi lại", "Tiêu dùng tự do", "Khác",
] as const;

export const incomeCategories = ["Lương", "Công việc khác", "Thu nhập khác"] as const;
export const financeFundKinds = ["reserve", "savings"] as const;
export type FinanceFundKind = (typeof financeFundKinds)[number];
export const financeFundLabels: Record<FinanceFundKind, string> = {
  reserve: "Quỹ dự phòng",
  savings: "Tích góp",
};

export type SpendingLine = { category: string; amount: number };
export type FinanceBranch = CashFlow & { pending: number; spending: SpendingLine[] };
export type FinanceBudgets = Record<FinanceScope, number | null>;
export type FinanceFundMovement = {
  id: string;
  date: string;
  direction: "deposit" | "withdrawal";
  amount: number;
  note: string;
};
export type FinanceFundSummary = {
  scope: HouseholdScope;
  kind: FinanceFundKind;
  balance: number;
  netDeposited: number;
  movements: FinanceFundMovement[];
};
export type FinanceMonthReport = {
  branches: Record<FinanceScope, FinanceBranch>;
  entries: FinanceEntry[];
  budgets: FinanceBudgets;
  funds: FinanceFundSummary[];
  business: {
    purchaseTotal: number;
    equipmentTotal: number;
    cashExpenseTotal: number;
    payrollPaid: number;
    reserveAllocated: number;
    salesDays: number;
  };
};

export function financeMonthRange(month: string) {
  const [year, number] = month.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return { from: `${month}-01`, to: `${month}-${days[number - 1]}` };
}

export function fundMovementAmount({ direction, amount }: FinanceFundMovement) {
  return direction === "deposit" ? amount : -amount;
}

export function fundHasNonNegativeBalance(movements: FinanceFundMovement[]) {
  const byDay = new Map<string, number>();
  for (const movement of movements) {
    byDay.set(movement.date, (byDay.get(movement.date) ?? 0) + fundMovementAmount(movement));
  }
  let balance = 0;
  return [...byDay.keys()].sort().every((date) => {
    balance += byDay.get(date) ?? 0;
    return balance >= 0;
  });
}

export function cashFlowBalance({ cashIn, cashOut }: CashFlow) {
  const amount = cashIn - cashOut;
  return { amount, rate: cashIn > 0 ? amount / cashIn : null };
}

export function addCashFlows(first: CashFlow, second: CashFlow): CashFlow {
  return { cashIn: first.cashIn + second.cashIn, cashOut: first.cashOut + second.cashOut };
}

export function summarizeHousehold(entries: FinanceEntry[]) {
  const totals: Record<HouseholdScope, CashFlow> = {
    personal: { cashIn: 0, cashOut: 0 },
    family: { cashIn: 0, cashOut: 0 },
  };
  for (const entry of entries) {
    if (entry.direction === "income") totals[entry.scope].cashIn += entry.amount;
    else if (isExpensePaid(entry)) totals[entry.scope].cashOut += entry.amount;
  }
  return totals;
}
