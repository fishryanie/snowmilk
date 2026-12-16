import type { FinanceReport } from "@/lib/finance-report";

export function dailyValues(report: FinanceReport, range: [string, string]) {
  const start = Date.parse(range[0]);
  const count = 1 + (Date.parse(range[1]) - start) / 86400000;
  // Bound multi-year queries by the dates present in the report.
  if (count > 1096) return report.daily;
  const rows = new Map(report.daily.map((row) => [row.date, row]));
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start + index * 86400000).toISOString().slice(0, 10);
    return rows.get(date) ?? { date, revenue: 0, expenseTotal: 0 };
  });
}

export type DailyValues = ReturnType<typeof dailyValues>;
