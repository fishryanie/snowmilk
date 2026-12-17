"use client";

import { Alert, Button, Card, DatePicker, Skeleton, Space, Tabs } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { FixedExpensesDrawer } from "@/components/expenses/fixed-expenses-drawer";
import { useApiQuery } from "@/hooks/use-api-data";
import { financeMonthRange, type FinanceMonthReport } from "@/lib/finance";
import { sourceCatalogUrl, type SourceCatalog } from "@/lib/finance-sources";
import { AddSource } from "./add-source";
import { ExpenseGroupActions } from "./expense-group-actions";
import { FinanceLedger } from "./finance-ledger";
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
  const catalog = useApiQuery<SourceCatalog>(sourceCatalogUrl);
  const query = useApiQuery<FinanceMonthReport>(`/api/finance/month?${new URLSearchParams({ month })}`);

  const sources = catalog.data?.sources ?? [];
  const entries = query.data?.entries ?? [];

  return (
    <div className="page-wrap">
      <PageHeader
        title="Nguồn thu chi"
        description="Quản lý nguồn thu, nhóm chi và giao dịch cá nhân theo tháng."
        actions={
          <Space wrap>
            <DatePicker aria-label="Chọn tháng" picker="month" value={dayjs(`${month}-01`)}
              format="MM/YYYY" allowClear={false} onChange={(date) => { if (date) setMonth(date.format("YYYY-MM")); }} />
            {month !== currentMonth ? <Button type="link" onClick={() => setMonth(currentMonth)}>Tháng này</Button> : null}
            <Button href="/sales">Chốt tiệm sữa</Button>
            <Button href="/expenses">Sổ chi phí</Button>
            <FixedExpensesDrawer />
          </Space>
        }
      />
      {query.error || catalog.error ? (
        <Alert type="error" showIcon title="Không tải được sổ thu chi" description={query.error?.message ?? catalog.error?.message}
          action={<Button onClick={() => { query.refresh(); catalog.refresh(); }}>Thử lại</Button>} />
      ) : query.data && catalog.data ? (
        <div className={styles.panel}>
          <div className={styles.branches}>
            {(["income", "expense"] as const).map((direction) => (
              <Card className="surface-card" key={direction} title={direction === "income" ? "Nguồn doanh thu" : "Nhóm chi phí"}>
                <ul className={styles.sourceList}>
                  {sources.filter((source) => source.direction === direction).map((source) => (
                    <li key={source.id}>
                      <strong>{source.name}</strong>
                      <span className={styles.sourceScope}>{source.scope === "personal" ? "Chỉ chủ tiệm" : "Tiệm"}</span>
                      {direction === "expense" && catalog.data?.canManage ? <ExpenseGroupActions group={source} /> : null}
                    </li>
                  ))}
                </ul>
                {catalog.data?.canManage ? <AddSource direction={direction} /> : null}
              </Card>
            ))}
          </div>
          <Card className="surface-card">
            <Tabs items={(["income", "expense"] as const).map((direction) => ({
              key: direction,
              label: direction === "income" ? "Doanh thu khác" : "Chi phí cá nhân",
              children: (
                <FinanceLedger
                  key={month}
                  direction={direction}
                  sources={sources.filter((source) => source.direction === direction &&
                    (direction === "income" || source.scope === "personal"))}
                  entries={entries.filter((entry) => entry.direction === direction)}
                  today={today}
                  periodEnd={financeMonthRange(month).to}
                />
              ),
            }))} />
          </Card>
          <MonthPlanning key={month} report={query.data} month={month} today={today} />
        </div>
      ) : (
        <Card className="surface-card"><Skeleton active /></Card>
      )}
    </div>
  );
}
