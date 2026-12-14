"use client";

import { Alert, Button, Card, Collapse, DatePicker, Skeleton, Space } from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import { useState } from "react";
import { FixedExpensesDrawer } from "@/components/expenses/fixed-expenses-drawer";
import { useApiQuery } from "@/hooks/use-api-data";
import { addCashFlows, financeMonthRange, type FinanceMonthReport } from "@/lib/finance";
import { formatVnd } from "@/lib/formatters";
import { HouseholdLedger } from "./household-ledger";
import { FinanceFunds, SpendingLimit } from "./monthly-planning";
import styles from "./finance-workspace.module.css";

function MonthSummary({ report }: { report: FinanceMonthReport }) {
  const { business, personal, family } = report.branches;
  const personalTotal = addCashFlows(personal, family);
  const rows = [
    { label: "Tiệm", flow: business },
    { label: "Cá nhân", flow: personalTotal },
    { label: "Tổng", flow: addCashFlows(business, personalTotal) },
  ];
  const pending = business.pending + personal.pending + family.pending;

  return (
    <section className={styles.summary}>
      <div tabIndex={0} role="region" aria-label="Tổng hợp thu chi" className={styles.tableScroll}>
        <table className={styles.summaryTable} aria-label="Thu, chi và còn lại theo nhóm">
          <thead>
            <tr><th scope="col">Tính cho</th><th scope="col">Thu</th><th scope="col">Đã chi</th><th scope="col">Còn lại</th></tr>
          </thead>
          <tbody>
            {rows.map(({ label, flow }) => {
              const balance = flow.cashIn - flow.cashOut;
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{formatVnd(flow.cashIn)}</td>
                  <td>{formatVnd(flow.cashOut)}</td>
                  <td className={balance < 0 ? styles.deficit : balance > 0 ? styles.surplus : undefined}>
                    {formatVnd(balance)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pending > 0 ? (
        <p className={styles.pending}>Chờ thanh toán cuối tháng <strong>{formatVnd(pending)}</strong></p>
      ) : null}
    </section>
  );
}

function BusinessBreakdown({ report }: { report: FinanceMonthReport }) {
  const { business, branches: { business: cashFlow } } = report;
  return (
    <dl className={styles.categoryList}>
      <div><dt><Link href="/purchases">Nhập hàng</Link></dt><dd>{formatVnd(business.purchaseTotal)}</dd></div>
      <div><dt><Link href="/expenses">Chi phí bán sữa đã trả</Link></dt><dd>{formatVnd(business.cashExpenseTotal)}</dd></div>
      <div><dt><Link href="/equipment">Máy móc và tài sản</Link></dt><dd>{formatVnd(business.equipmentTotal)}</dd></div>
      <div><dt><Link href="/payroll">Lương đã trả</Link></dt><dd>{formatVnd(business.payrollPaid)}</dd></div>
      <div><dt>Chi phí chờ thanh toán</dt><dd>{formatVnd(cashFlow.pending)}</dd></div>
      <div><dt>Quỹ vận hành</dt><dd>{formatVnd(business.reserveAllocated)}</dd></div>
    </dl>
  );
}

function MonthDetails({ report, month, today }: { report: FinanceMonthReport; month: string; today: string }) {
  const { business, personal, family } = report.branches;
  const funds = report.funds.filter((fund) => fund.scope === "personal" || fund.balance !== 0 || fund.movements.length > 0);
  return (
    <Collapse
      accordion
      items={[
        {
          key: "personal",
          label: "Sổ thu chi cá nhân",
          children: <HouseholdLedger key={month} entries={report.entries} today={today} periodEnd={financeMonthRange(month).to} />,
        },
        {
          key: "business",
          label: "Chi tiết chi phí tiệm",
          children: <BusinessBreakdown report={report} />,
        },
        {
          key: "planning",
          label: "Hạn mức và tiền để dành",
          children: (
            <div className={styles.panel}>
              <div className={styles.limitGrid}>
                <SpendingLimit key={`${month}:personal`} scope="personal" month={month} limit={report.budgets.personal}
                  spent={personal.cashOut + (report.budgets.family === null ? family.cashOut : 0)} />
                <SpendingLimit key={`${month}:business`} scope="business" month={month} limit={report.budgets.business} spent={business.cashOut} />
                {report.budgets.family !== null ? (
                  <SpendingLimit key={`${month}:family`} scope="family" month={month} limit={report.budgets.family} spent={family.cashOut} />
                ) : null}
              </div>
              <FinanceFunds key={month} funds={funds} today={today} />
            </div>
          ),
        },
      ]}
    />
  );
}

export function FinanceWorkspace({ today }: { today: string }) {
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const query = useApiQuery<FinanceMonthReport>(`/api/finance/month?${new URLSearchParams({ month })}`);

  return (
    <div className="page-wrap">
      <header className={styles.workspaceHeader}>
        <div className={styles.period}>
          <h1>Thu chi tháng</h1>
          <DatePicker aria-label="Chọn tháng" picker="month" value={dayjs(`${month}-01`)}
            format="MM/YYYY" allowClear={false} onChange={(date) => { if (date) setMonth(date.format("YYYY-MM")); }} />
          {month !== currentMonth ? <Button type="link" onClick={() => setMonth(currentMonth)}>Tháng này</Button> : null}
        </div>
        <Space wrap>
          <Button type="primary" href="/expenses">Chi phí bán sữa</Button>
          <FixedExpensesDrawer />
        </Space>
      </header>
      {query.error ? (
        <Alert type="error" showIcon title="Không tải được số liệu thu chi" description={query.error.message}
          action={<Button onClick={query.refresh}>Thử lại</Button>} />
      ) : query.data ? (
        <div className={styles.panel}>
          <MonthSummary report={query.data} />
          <MonthDetails report={query.data} month={month} today={today} />
        </div>
      ) : (
        <Card className="surface-card"><Skeleton active /></Card>
      )}
    </div>
  );
}
