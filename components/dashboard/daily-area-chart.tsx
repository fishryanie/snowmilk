"use client";

import {
  BarController, BarElement, CategoryScale, Chart as ChartJS,
  Filler, LinearScale, LineController, LineElement, PointElement, Tooltip,
  type ChartData, type ChartOptions, type ScriptableContext,
} from "chart.js";
import { color as chartColor } from "chart.js/helpers";
import dayjs from "dayjs";
import { Empty, theme } from "antd";
import { palette } from "@/lib/ui-theme";
import { Chart } from "react-chartjs-2";
import { useState } from "react";
import { OutlineIcon } from "@/components/common/outline-icon";
import { formatVnd } from "@/lib/formatters";
import type { SourceStats } from "@/lib/finance-report";
import type { DailyValues } from "./daily-values";
import styles from "./cash-flow-summary.module.css";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, BarController, LineController, Filler, Tooltip);

type Mode = "line" | "bar";
type DailyAreaChartProps = {
  daily: DailyValues;
  income?: SourceStats;
  expense?: SourceStats;
};

const compactNumber = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });

function seriesValues(daily: DailyValues, key: "revenue" | "expenseTotal", source?: SourceStats) {
  if (!source) return daily.map((row) => row[key]);
  const amounts = new Map(source.daily.map(({ date, amount }) => [date, amount]));
  return daily.map(({ date }) => amounts.get(date) ?? 0);
}

function areaFill(color: string) {
  const tint = chartColor(color);
  return ({ chart }: ScriptableContext<"line">) => {
    if (!chart.chartArea) return "transparent";
    const { top, bottom } = chart.chartArea;
    const gradient = chart.ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, tint.alpha(.24).rgbString());
    gradient.addColorStop(1, tint.alpha(.01).rgbString());
    return gradient;
  };
}

export function DailyAreaChart({ daily, income, expense }: DailyAreaChartProps) {
  const { token } = theme.useToken();
  const [mode, setMode] = useState<Mode>("line");
  const [solo, setSolo] = useState<string>();
  const series = [
    { key: "income", label: income?.name ?? "Doanh thu", color: token.colorPrimary, values: seriesValues(daily, "revenue", income) },
    { key: "expense", label: expense?.name ?? "Chi phí", color: palette.expense, values: seriesValues(daily, "expenseTotal", expense) },
  ];
  const visible = series.filter(({ key }) => !solo || solo === key);
  const data: ChartData<Mode> = {
    labels: daily.map(({ date }) => dayjs(date).format("DD/MM")),
    datasets: visible.map(({ label, values, color }) => ({
      label,
      data: values,
      ...(mode === "bar" ? {
        backgroundColor: color,
        maxBarThickness: 28,
        borderRadius: 5,
      } : {
        borderColor: color,
        backgroundColor: areaFill(color),
        borderWidth: 2.75,
        fill: true,
        pointBackgroundColor: color,
        pointBorderColor: palette.surface,
        pointBorderWidth: 1.5,
        pointHoverRadius: 5,
        pointRadius: daily.length < 3 ? 4 : 0,
        cubicInterpolationMode: "monotone" as const,
      }),
    })),
  };
  const options: ChartOptions<Mode> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { intersect: false, mode: "index" },
    color: palette.muted,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: palette.ink,
        padding: 12,
        usePointStyle: true,
        boxPadding: 5,
        callbacks: {
          title: (items) => dayjs(daily[items[0].dataIndex].date).format("DD/MM/YYYY"),
          label: (context) => `${context.dataset.label}: ${formatVnd(context.parsed.y)}`,
          labelColor: (context) => ({ backgroundColor: visible[context.datasetIndex].color, borderColor: "transparent" }),
        },
      },
    },
    scales: {
      x: {
        border: { display: false },
        grid: { display: false },
        ticks: { maxRotation: 0, maxTicksLimit: 9, padding: 10, color: palette.muted },
      },
      y: {
        beginAtZero: true,
        border: { display: false, dash: [4, 4] },
        grid: { color: palette.line, drawTicks: false },
        ticks: {
          maxTicksLimit: 6,
          color: palette.muted,
          padding: 10,
          callback: (value) => compactNumber.format(Number(value)),
        },
      },
    },
  };

  return (
    <>
      <div className={styles.panelTitle}>
        <h2>Thu chi theo ngày</h2>
        <div role="group" aria-label="Kiểu biểu đồ" className={styles.chartMode}>
          {(["line", "bar"] as const).map((name) => (
            <button type="button" key={name} aria-label={name === "line" ? "Biểu đồ đường" : "Biểu đồ cột"}
              aria-pressed={mode === name} onClick={() => setMode(name)}>
              <OutlineIcon name={name === "line" ? "line" : "bars"} size={17} />
            </button>
          ))}
        </div>
      </div>
      <div className={styles.legend} role="group" aria-label="Chọn dữ liệu hiển thị">
        {series.map(({ key, label, color }) => (
          <button type="button" key={key} aria-pressed={!solo || solo === key}
            onClick={() => setSolo(solo ? undefined : series.find((item) => item.key !== key)?.key)}>
            <span style={{ backgroundColor: color }} />{label}
          </button>
        ))}
      </div>
      <div className={styles.chartFrame}>
        {visible.some(({ values }) => values.some((value) => value !== 0)) ? (
          <Chart type={mode} aria-label={visible.map((item) => item.label).join(" và ") + " theo ngày"} role="img" data={data} options={options} />
        ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có giao dịch trong khoảng ngày này" />}
      </div>
    </>
  );
}
