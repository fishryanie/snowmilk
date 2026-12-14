"use client";

import { Skeleton } from "antd";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { FinanceDirection } from "@/lib/finance";
import type { FinanceReport } from "@/lib/finance-report";
import { formatNumber, formatVnd } from "@/lib/formatters";
import styles from "./cash-flow-summary.module.css";

const DailyAreaChart = dynamic(
  () => import("@/components/dashboard/daily-area-chart").then((module) => module.DailyAreaChart),
  { ssr: false, loading: () => <Skeleton active paragraph={{ rows: 5 }} /> },
);

function SourceBreakdown({ direction, report, dates }: {
  direction: FinanceDirection;
  report: FinanceReport;
  dates: string[];
}) {
  const income = direction === "income";
  const title = income ? "Doanh thu theo nguồn" : "Chi phí theo nhóm";
  const label = income ? "Doanh thu" : "Chi phí";
  const total = income ? report.kpis.revenue : report.kpis.expenseTotal;
  const [selectedId, setSelectedId] = useState<string>();
  const sources = report.bySource.filter((source) => source.direction === direction);
  const selected = sources.find((source) => source.id === selectedId);
  const amounts = selected
    ? new Map(selected.daily.map(({ date, amount }) => [date, amount]))
    : new Map(report.daily.map((row) => [row.date, income ? row.revenue : row.expenseTotal]));
  const points = dates.map((date) => ({ date, value: amounts.get(date) ?? 0 }));
  const name = selected?.name ?? label;
  return (
    <section className={styles.panel} aria-label={title} data-direction={direction}>
      <h2>{title}</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{income ? "Nguồn thu" : "Nhóm chi"}</th>
            <th scope="col">Số khoản</th>
            <th scope="col">Tỷ trọng</th>
            <th scope="col">Số tiền</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((source) => {
            const share = total > 0 ? 100 * source.amount / total : 0;
            const active = selected?.id === source.id;
            return (
              <tr key={source.id} className={active ? styles.active : undefined}>
                <th scope="row">
                  <button type="button" aria-pressed={active} onClick={() => setSelectedId(active ? undefined : source.id)}>
                    {source.name}
                  </button>
                  <span className={styles.track}><span style={{ width: share + "%" }} /></span>
                </th>
                <td>{formatNumber(source.count)}</td>
                <td>{formatNumber(Math.round(share * 10) / 10)}%</td>
                <td>{formatVnd(source.amount)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>Tổng {label.toLocaleLowerCase("vi")}</th>
            <td>{formatVnd(total)}</td>
          </tr>
        </tfoot>
      </table>
      <div className={styles.chart}>
        <div className={styles.chartTitle}>
          <h3>{name} theo ngày</h3>
          {selected ? <button type="button" onClick={() => setSelectedId(undefined)}>Xem tất cả</button> : null}
        </div>
        <DailyAreaChart
          ariaLabel={name + " theo ngày"}
          color={income ? "#0862c0" : "#b45a27"}
          fillColor={income ? "rgba(8,98,192,0.14)" : "rgba(180,90,39,0.13)"}
          label={name}
          points={points.some((point) => point.value > 0) ? points : []}
        />
      </div>
    </section>
  );
}

export function CashFlowSummary({ report, includePersonal, range }: {
  report: FinanceReport;
  includePersonal: boolean;
  range: [string, string];
}) {
  const dates = useMemo(() => {
    const start = Date.parse(range[0]);
    const count = 1 + (Date.parse(range[1]) - start) / 86400000;
    // Keep a multi-year query bounded by the actual data.
    if (count > 1096) return report.daily.map((row) => row.date);
    return Array.from({ length: count }, (_, index) => new Date(start + index * 86400000).toISOString().slice(0, 10));
  }, [range, report.daily]);
  return (
    <div className={styles.summary}>
      <div className={styles.tools}>
        <span>Chọn tên nguồn thu hoặc nhóm chi để xem biểu đồ riêng.</span>
        {includePersonal ? (
          <Link href="/finance">Thêm nguồn và ghi giao dịch</Link>
        ) : (
          <Link href="/sign-in?next=%2Fdashboard">Đăng nhập chủ tiệm để thêm nguồn và xem số liệu cá nhân</Link>
        )}
      </div>
      <div className={styles.panels}>
        <SourceBreakdown direction="income" report={report} dates={dates} />
        <SourceBreakdown direction="expense" report={report} dates={dates} />
      </div>
    </div>
  );
}
