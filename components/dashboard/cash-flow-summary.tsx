"use client";

import { ArrowUpOutlined, ArrowRightOutlined, InfoCircleOutlined } from "@ant-design/icons";
import { App, Select, Skeleton, Tooltip } from "antd";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { OutlineIcon, type IconName } from "@/components/common/outline-icon";
import type { DailyValues } from "./daily-values";
import { saveFinanceRecord } from "@/components/finance/finance-client";
import { cashFlowSplit, type CashFlow, type FinanceDirection } from "@/lib/finance";
import { cashFlowsByExpenseGroup, type FinanceReport } from "@/lib/finance-report";
import { sourceCatalogUrl } from "@/lib/finance-sources";
import { formatNumber, formatVnd } from "@/lib/formatters";
import styles from "./cash-flow-summary.module.css";

const DailyAreaChart = dynamic(
  () => import("@/components/dashboard/daily-area-chart").then((module) => module.DailyAreaChart),
  { ssr: false, loading: () => <Skeleton active paragraph={{ rows: 5 }} /> },
);

function useSourceSelection(report: FinanceReport, direction: FinanceDirection) {
  const [selectedId, setSelectedId] = useState<string>();
  const sources = report.bySource.filter((source) => source.direction === direction);
  const selected = sources.find((source) => source.id === selectedId);
  return { direction, sources, selected, setSelectedId };
}

type SourceSelection = ReturnType<typeof useSourceSelection>;

function SelectedSource({ selection }: { selection: SourceSelection }) {
  const { selected, setSelectedId } = selection;
  if (!selected) return null;
  return (
    <button
      type="button"
      onClick={() => setSelectedId(undefined)}
      aria-label={`Bỏ chọn ${selected.name}`}
    >
      {selected.name} <span aria-hidden>×</span>
    </button>
  );
}

function Info({ title }: { title: string }) {
  return (
    <Tooltip trigger={["hover", "focus", "click"]} title={title}>
      <button className={styles.info} aria-label={title} type="button"><InfoCircleOutlined aria-hidden /></button>
    </Tooltip>
  );
}

function CashFlowComparison({ cashIn, cashOut }: CashFlow) {
  const { balance, spentPercent, remainingPercent } = cashFlowSplit({ cashIn, cashOut });
  const deficit = balance < 0;
  const spent = Math.min(100, spentPercent ?? (cashOut > 0 ? 100 : 0));
  const gap = Math.min(0.75, spent / 2, (100 - spent) / 2);
  const center = deficit ? "Chi vượt" : remainingPercent !== null ? formatNumber(remainingPercent) + "%" : "—";
  return (
    <section className={styles.comparison} aria-label="Đã chi và còn lại so với tiền vào">
      <div className={styles.panelTitle}>
        <h2>Dòng tiền trong kỳ</h2>
        <Info title="Tiền vào trừ số tiền đã thực trả trong kỳ. Khoản chưa thanh toán không tính vào số đã chi." />
      </div>
      <div className={styles.ring} aria-hidden="true">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="50" pathLength="100" stroke={cashIn || cashOut ? "var(--remaining)" : "var(--line)"} />
          {spent > 0 && (
            <circle cx="60" cy="60" r="50" pathLength="100" stroke={deficit ? "var(--danger)" : "var(--expense)"}
              strokeDasharray={`${spent - gap} 100`} strokeDashoffset={-gap / 2} />
          )}
          {gap > 0 && <circle cx="60" cy="60" r="50" pathLength="100" stroke="white"
            strokeDasharray={`${gap} ${spent - gap} ${gap} 100`} strokeDashoffset={gap / 2} />}
        </svg>
        <div>
          <strong className={deficit ? styles.overBudget : undefined}>{center}</strong>
          {!deficit && <span>Còn lại</span>}
        </div>
      </div>
      <dl aria-live="polite" aria-atomic="true">
        <div>
          <dt>Tiền vào</dt><dd>{formatVnd(cashIn)}</dd>
        </div>
        <div className={deficit ? styles.deficit : styles.spent}>
          <dt>Đã chi {spentPercent !== null && <span>{formatNumber(spentPercent)}%</span>}</dt>
          <dd>{formatVnd(cashOut)}</dd>
        </div>
        <div className={deficit ? styles.deficit : styles.remaining}>
          <dt>{deficit ? "Chi vượt" : "Còn lại"}{!deficit && remainingPercent !== null && <span>{formatNumber(remainingPercent)}%</span>}</dt>
          <dd>{formatVnd(Math.abs(balance))}</dd>
        </div>
      </dl>
    </section>
  );
}

type GroupFlow = ReturnType<typeof cashFlowsByExpenseGroup>[number];
const groupIcons: Record<string, IconName> = {
  "milk-purchases": "package",
  operations: "sales",
  facilities: "building",
};

function ExpenseGroupComparison({ group, canManage }: { group: GroupFlow; canManage: boolean }) {
  const { message } = App.useApp();
  const storageKey = `snowmilk:dashboard:income:${group.id}`;
  const [incomeId, setIncomeId] = useState(() => {
    if (canManage || typeof window === "undefined") return group.incomeId;
    try {
      return localStorage.getItem(storageKey) ?? group.incomeId;
    } catch {
      return group.incomeId;
    }
  });
  const [saving, setSaving] = useState(false);
  const selected = group.incomeOptions.find((source) => source.id === incomeId);
  const currentId = selected?.id ?? group.incomeId;

  async function changeIncome(nextId: string) {
    setIncomeId(nextId);
    setSaving(true);
    try {
      if (canManage) {
        await saveFinanceRecord(sourceCatalogUrl, "PATCH", { expenseId: group.id, incomeId: nextId || null });
      } else if (nextId === group.incomeId) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, nextId);
      }
      message.success(`Đã lưu nguồn thu cho ${group.name}.`);
    } catch (error) {
      setIncomeId(currentId);
      message.error(canManage && error instanceof Error ? error.message : "Không lưu được lựa chọn trên trình duyệt này.");
    } finally {
      setSaving(false);
    }
  }

  const cashIn = selected?.amount ?? group.cashIn;
  const { balance, spentPercent, remainingPercent } = cashFlowSplit({ cashIn, cashOut: group.cashOut });
  const deficit = balance < 0;
  return (
    <article className={styles.group} aria-label={group.name} data-deficit={deficit}>
      <h3>
        <span className={styles.groupIcon}><OutlineIcon name={groupIcons[group.id] ?? "person"} size={18} /></span>
        {group.name}
      </h3>
      <Select
        className={styles.select}
        aria-label={`Nguồn thu đối chiếu cho ${group.name}`}
        aria-busy={saving}
        value={currentId}
        loading={saving}
        disabled={saving || group.incomeOptions.length < 2}
        options={group.incomeOptions.map(({ id, name }) => ({ value: id, label: name }))}
        onChange={changeIncome}
        virtual={false}
      />
      <span className={styles.amount}><small>Tiền vào</small>{formatVnd(cashIn)}</span>
      <span className={styles.amount}><small>Đã chi</small>{formatVnd(group.cashOut)}</span>
      <div className={styles.ratio}>
        <small>Tỷ lệ chi</small>
        <span className={styles.track} aria-hidden="true">
          <span style={{ width: Math.min(spentPercent ?? (deficit ? 100 : 0), 100) + "%" }} />
        </span>
        {spentPercent === null ? "—" : formatNumber(spentPercent) + "%"}
      </div>
      <div className={styles.groupBalance}>
        <small>Còn lại</small>
        {formatVnd(balance)}
        {deficit ? <span>Chi vượt</span> : remainingPercent !== null && <span>{formatNumber(remainingPercent)}%</span>}
      </div>
    </article>
  );
}

function formatCashOutRatio(cashOut: number, cashIn: number) {
  const { spentPercent } = cashFlowSplit({ cashIn, cashOut });
  return spentPercent !== null ? formatNumber(spentPercent) + "%" : "—";
}

function SourceBreakdown({ selection, report }: {
  selection: SourceSelection;
  report: FinanceReport;
}) {
  const { direction, sources, selected, setSelectedId } = selection;
  const income = direction === "income";
  const title = income ? "Doanh thu theo nguồn" : "Chi phí theo nhóm";
  const label = income ? "Doanh thu" : "Chi phí";
  const total = income ? report.kpis.revenue : report.kpis.expenseTotal;
  return (
    <section className={styles.panel} aria-label={title} data-direction={direction}>
      <div className={styles.panelTitle}>
        <h2>{title}</h2>
        {selected ? <a href="#cash-flow">Xem biểu đồ <ArrowUpOutlined aria-hidden /></a> : null}
      </div>
      <table className={styles.table} aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{income ? "Nguồn thu" : "Nhóm chi"}</th>
            <th scope="col" className={styles.wideOnly}>Số khoản</th>
            <th scope="col">Tỷ trọng</th>
            {!income ? <th scope="col">Đã chi / tiền vào</th> : null}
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
                  <span className={styles.inlineCount}>{formatNumber(source.count)} khoản</span>
                  <span className={styles.track}><span style={{ width: share + "%" }} /></span>
                </th>
                <td className={styles.wideOnly}>{formatNumber(source.count)}</td>
                <td>{formatNumber(Math.round(share * 10) / 10)}%</td>
                {!income ? (
                  <td className={styles.cashRatio}>{formatCashOutRatio(source.cashOut, report.kpis.cashIn)}</td>
                ) : null}
                <td>{formatVnd(source.amount)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Tổng {label.toLocaleLowerCase("vi")}</th>
            <td className={styles.wideOnly} />
            <td />
            {!income ? (
              <td className={styles.cashRatio}>{formatCashOutRatio(report.kpis.cashOut, report.kpis.cashIn)}</td>
            ) : null}
            <td>{formatVnd(total)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

export function CashFlowSummary({ report, includePersonal, daily }: {
  report: FinanceReport;
  includePersonal: boolean;
  daily: DailyValues;
}) {
  const income = useSourceSelection(report, "income");
  const expense = useSourceSelection(report, "expense");
  const groups = cashFlowsByExpenseGroup(report.bySource);
  return (
    <div className={styles.summary} id="cash-flow">
      {income.selected || expense.selected ? (
        <div className={styles.filters}>
          Đang lọc biểu đồ
          <SelectedSource selection={income} />
          <SelectedSource selection={expense} />
        </div>
      ) : null}
      <div className={styles.charts}>
        <section className={styles.chart} aria-label="Thu chi theo ngày">
          <DailyAreaChart
            key={`${income.selected?.id}:${expense.selected?.id}`}
            daily={daily}
            income={income.selected}
            expense={expense.selected}
          />
        </section>
        <CashFlowComparison
          cashIn={income.selected?.amount ?? report.kpis.cashIn}
          cashOut={expense.selected?.cashOut ?? report.kpis.cashOut}
        />
      </div>
      {groups.length > 0 && (
        <section className={styles.details} aria-label="Dòng tiền theo nhóm chi">
          <div className={styles.panelTitle}>
            <h2>Dòng tiền theo nhóm chi</h2>
            <Info title={`Chọn nguồn thu làm mốc 100% cho từng nhóm. ${includePersonal
              ? "Lựa chọn được tự động lưu và đồng bộ giữa các thiết bị."
              : "Lựa chọn chỉ lưu trên trình duyệt này."}`} />
          </div>
          <div className={styles.columns} aria-hidden="true">
            <span>Nhóm chi</span><span>Nguồn đối chiếu</span><span>Tiền vào</span>
            <span>Đã chi</span><span>Tỷ lệ chi</span><span>Còn lại</span>
          </div>
          {groups.map((group) => (
            <ExpenseGroupComparison
              key={`${group.id}:${group.incomeId}:${includePersonal}`}
              group={group}
              canManage={includePersonal}
            />
          ))}
        </section>
      )}
      <div className={styles.sources}>
        <div className={styles.tools}>
          <span>Chọn tên nguồn thu hoặc nhóm chi để lọc hai biểu đồ.</span>
          {includePersonal ? (
            <Link href="/finance">Thêm nguồn và ghi giao dịch <ArrowRightOutlined aria-hidden /></Link>
          ) : (
            <Link href="/sign-in?next=%2Fdashboard">Đăng nhập chủ tiệm để thêm nguồn và xem số liệu cá nhân <ArrowRightOutlined aria-hidden /></Link>
          )}
        </div>
        <div className={styles.panels}>
          <SourceBreakdown selection={income} report={report} />
          <SourceBreakdown selection={expense} report={report} />
        </div>
      </div>
    </div>
  );
}
