"use client";

import { Alert, Button, Card, DatePicker, Skeleton, Space } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import { FixedExpensesDrawer } from "@/components/expenses/fixed-expenses-drawer";
import { useApiQuery } from "@/hooks/use-api-data";
import { financeMonthRange, type FinanceMonthReport } from "@/lib/finance";
import { HouseholdLedger } from "./household-ledger";
import { FinanceFunds, SpendingLimit } from "./monthly-planning";
import styles from "./finance-workspace.module.css";

function MonthPlanning({ report, month, today }: {
  report: FinanceMonthReport;
  month: string;
  today: string;
}) {
  const funds = report.funds.filter((fund) =>
    fund.scope === "personal" || fund.balance !== 0 || fund.movements.length > 0,
  );

  return (
    <details className={styles.planning}>
      <summary>Hạn mức và tiền để dành</summary>
      <div className={styles.panel}>
        <div className={styles.limitGrid}>
          <SpendingLimit scope="personal" month={month} limit={report.budgets.personal} />
          <SpendingLimit scope="business" month={month} limit={report.budgets.business} />
          {report.budgets.family !== null ? (
            <SpendingLimit scope="family" month={month} limit={report.budgets.family} />
          ) : null}
        </div>
        <FinanceFunds funds={funds} today={today} />
      </div>
    </details>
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
        <Alert type="error" showIcon title="Không tải được sổ thu chi" description={query.error.message}
          action={<Button onClick={query.refresh}>Thử lại</Button>} />
      ) : query.data ? (
        <div className={styles.panel}>
          <Card className="surface-card" title="Sổ thu chi cá nhân">
            <HouseholdLedger key={month} entries={query.data.entries} today={today} periodEnd={financeMonthRange(month).to} />
          </Card>
          <MonthPlanning key={month} report={query.data} month={month} today={today} />
        </div>
      ) : (
        <Card className="surface-card"><Skeleton active /></Card>
      )}
    </div>
  );
}
