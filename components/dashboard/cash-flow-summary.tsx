"use client";

import Link from "next/link";
import { useApiQuery } from "@/hooks/use-api-data";
import { addCashFlows, type CashFlow } from "@/lib/finance";
import { formatVnd } from "@/lib/formatters";
import styles from "./cash-flow-summary.module.css";

export function CashFlowSummary({ from, to, business }: {
  from: string;
  to: string;
  business: CashFlow | null;
}) {
  const query = useApiQuery<{ personal: CashFlow | null }>(
    `/api/finance/cash-flow?${new URLSearchParams({ from, to })}`,
  );
  const personal = query.data?.personal ?? null;
  const rows = [
    { label: "Tiệm", flow: business },
    { label: "Cá nhân", flow: personal },
    { label: "Tổng", flow: business && personal ? addCashFlows(business, personal) : null },
  ];

  return (
    <section className={styles.summary} aria-labelledby="dashboard-cash-flow-title">
      <h2 id="dashboard-cash-flow-title">Thu chi theo kỳ</h2>
      <div
        role="region"
        aria-label="Bảng thu chi của tiệm và cá nhân"
        className={styles.scroll}
        tabIndex={0}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Tính cho</th>
              <th scope="col">Thu</th>
              <th scope="col">Đã chi</th>
              <th scope="col">Còn lại</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, flow }) => {
              const balance = flow ? flow.cashIn - flow.cashOut : null;
              const balanceStyle = balance === null || balance === 0
                ? undefined
                : balance < 0 ? styles.negative : styles.positive;
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{flow ? formatVnd(flow.cashIn) : "—"}</td>
                  <td>{flow ? formatVnd(flow.cashOut) : "—"}</td>
                  <td className={balanceStyle}>{balance === null ? "—" : formatVnd(balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {query.data?.personal === null ? (
        <div className={styles.note}>
          <Link href="/sign-in?next=%2Fdashboard">Đăng nhập chủ tiệm để xem Cá nhân và Tổng</Link>
        </div>
      ) : query.error ? (
        <p className={styles.note} role="status">Không tải được thu chi cá nhân.</p>
      ) : query.loading ? (
        <p className={styles.note} role="status">Đang tải thu chi cá nhân…</p>
      ) : null}
    </section>
  );
}
