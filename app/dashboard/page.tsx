"use client";

import {
  CalendarOutlined,
  InfoCircleOutlined,
  ShoppingCartOutlined,
  TrophyOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  DatePicker,
  Tooltip,
} from "antd";
import dayjs from "dayjs";
import { PageHeader } from "@/components/common/page-header";
import { PeriodPresets } from "@/components/common/period-presets";
import { type ReactNode, useId, useState } from "react";
import { OutlineIcon } from "@/components/common/outline-icon";
import { dailyValues } from "@/components/dashboard/daily-values";
import styles from "./dashboard.module.css";
import { RouteSkeleton } from "@/components/common/route-skeleton";
import { CashFlowSummary } from "@/components/dashboard/cash-flow-summary";
import { formatNumber, formatVnd } from "@/lib/formatters";
import { vietnamDateKey } from "@/lib/vietnam-date";
import type { FinanceReport } from "@/lib/finance-report";
import { useApiQuery } from "@/hooks/use-api-data";

const { RangePicker } = DatePicker;
type DashboardReport = FinanceReport & {
  includePersonal: boolean;
  kpis: { businessCashBalance: number; investmentTotal: number };
};

type MetricTitleProps = {
  description: string;
  formula: string;
  icon: ReactNode;
  label: string;
  note?: string;
};

function MetricTitle({
  description,
  formula,
  icon,
  label,
  note,
}: MetricTitleProps) {
  return (
    <span className={styles.metricTitle}>
      <span className={styles.icon}>{icon}</span>
      <span>{label}</span>
      <Tooltip
        arrow={{ pointAtCenter: true }}
        placement="top"
        styles={{ root: { maxWidth: 380 } }}
        title={
          <div className="metric-tooltip-content">
            <p>{description}</p>
            <div className="metric-tooltip-formula">
              <span>Công thức</span>
              <code>{formula}</code>
            </div>
            {note ? <p className="metric-tooltip-note">{note}</p> : null}
          </div>
        }
        trigger={["hover", "focus", "click"]}
      >
        <button
          type="button"
          className={styles.help}
          aria-label={`Giải thích và công thức ${label}`}
        >
          <InfoCircleOutlined aria-hidden />
        </button>
      </Tooltip>
    </span>
  );
}

type DateRange = [string, string];

function DateFilter({ range, onChange }: { range: DateRange; onChange: (range: DateRange) => void }) {
  return (
    <div className={styles.filters}>
      <PeriodPresets range={range} onChange={onChange} />
      <RangePicker
        allowClear={false}
        className={styles.range}
        value={[dayjs(range[0]), dayjs(range[1])]}
        format="DD/MM/YYYY"
        prefix={<CalendarOutlined aria-hidden />}
        suffixIcon={null}
        separator="–"
        aria-label="Khoảng ngày báo cáo"
        placeholder={["Từ ngày", "Đến ngày"]}
        onChange={(dates) => {
          if (dates?.[0] && dates[1]) onChange([dates[0].format("YYYY-MM-DD"), dates[1].format("YYYY-MM-DD")]);
        }}
      />
    </div>
  );
}

export default function DashboardPage() {
  const [range, setRange] = useState<DateRange>(() => {
    const today = vietnamDateKey(new Date());
    return [`${today.slice(0, 7)}-01`, today];
  });
  const url = `/api/reports/dashboard?from=${range[0]}&to=${range[1]}`;
  const { data, loading, refresh } = useApiQuery<DashboardReport>(url);

  return (
    <div className={`page-wrap ${styles.dashboard}`}>
      <PageHeader title="Tổng quan"
        description={data && (data.includePersonal ? "Bao gồm cả giao dịch cá nhân." : "Chỉ bao gồm giao dịch của tiệm.")}
        actions={<DateFilter range={range} onChange={setRange} />}
      />
      {loading ? <RouteSkeleton /> : !data ? (
        <Alert type="error" showIcon title="Không tải được số liệu thu chi"
          action={<Button onClick={refresh}>Thử lại</Button>} />
      ) : (
        <DashboardContent range={range} data={data} />
      )}
    </div>
  );
}

type Metric = MetricTitleProps & { value: number };

function DashboardContent({ range, data }: { range: DateRange; data: DashboardReport }) {
  const daily = dailyValues(data, range);
  const count = (direction: "income" | "expense") =>
    data.bySource.reduce((sum, source) => sum + (source.direction === direction ? source.count : 0), 0);
  const { balance, revenue } = data.kpis;
  const periodDays = Math.max(1, dayjs(range[1]).diff(dayjs(range[0]), "day") + 1);
  const kpis: (Metric & { tone: string; values: number[]; caption: string })[] = [
    {
      label: "Tổng doanh thu", value: data.kpis.revenue, icon: <OutlineIcon name="income" />,
      tone: "income", values: daily.map((row) => row.revenue), caption: formatNumber(count("income")) + " khoản thu",
      description: "Tất cả các nguồn thu trong kỳ bạn có quyền xem.",
      formula: "Doanh thu tiệm sữa + Các nguồn thu khác",
      note: "Bình quân mỗi ngày " + formatVnd(data.kpis.revenue / periodDays),
    },
    {
      label: "Tổng chi phí", value: data.kpis.expenseTotal, icon: <OutlineIcon name="expense" />,
      tone: "expense", values: daily.map((row) => row.expenseTotal), caption: formatNumber(count("expense")) + " khoản chi",
      description: "Ghi nhận theo ngày phát sinh, gồm cả khoản chưa thanh toán.",
      formula: "Nhập hàng + Mua thiết bị + Các khoản chi khác",
      note: "Bình quân mỗi ngày " + formatVnd(data.kpis.expenseTotal / periodDays),
    },
    {
      label: "Chênh lệch thu chi", value: data.kpis.balance, icon: <OutlineIcon name="finance" />,
      tone: balance < 0 ? "loss" : "balance", values: daily.map((row) => row.revenue - row.expenseTotal),
      caption: revenue > 0 ? formatNumber(Math.round(balance * 1000 / revenue) / 10) + "% doanh thu" : "Trong kỳ",
      description: "Chênh lệch trong kỳ sau khi tính toàn bộ chi phí phát sinh.",
      formula: "Tổng doanh thu − Tổng chi phí",
    },
  ];
  const cashMetrics: Metric[] = [
    {
      label: "Đã chi trong kỳ", value: data.kpis.cashOut, icon: <ShoppingCartOutlined />,
      description: "Tính theo ngày thanh toán, gồm cả khoản phát sinh từ kỳ trước.",
      formula: "Nhập hàng + Mua thiết bị + Khoản thực trả trong kỳ",
    },
    {
      label: "Chi phí kỳ này chưa trả", value: data.kpis.outstandingExpenseTotal, icon: <CalendarOutlined />,
      description: "Các khoản phát sinh trong kỳ còn nợ tại ngày kết thúc.",
      formula: "Chi phí chưa trả + Chi phí thanh toán sau kỳ",
    },
    {
      label: "Dòng tiền thuần", value: data.kpis.netCashFlow, icon: <WalletOutlined />,
      description: "Chênh lệch giữa tiền đã nhận và tiền đã trả trong kỳ.",
      formula: "Tổng doanh thu − Đã chi trong kỳ",
    },
    {
      label: "Doanh thu bình quân/ngày", value: data.kpis.revenue / periodDays, icon: <CalendarOutlined />,
      description: "Tính cả ngày không có doanh thu.",
      formula: "Tổng doanh thu ÷ " + formatNumber(periodDays) + " ngày",
    },
    {
      label: "Tiền bán sữa còn lại lũy kế", value: data.kpis.businessCashBalance, icon: <WalletOutlined />,
      description: "Chỉ tính nguồn tiền từ các bản chốt doanh thu tiệm sữa.",
      formula: "Tiền bán sữa − Các khoản đã trả từ tiền bán hàng",
    },
    {
      label: "Vốn đã đầu tư lũy kế", value: data.kpis.investmentTotal, icon: <TrophyOutlined />,
      description: "Vốn cá nhân đã bỏ ra để mua thiết bị và nhập hàng, kể cả phần đã thu hồi.",
      formula: "Vốn còn lại + Vốn đã thu hồi",
    },
  ];

  return (
    <>
      <section className={styles.kpis} aria-label="Thống kê tổng quan">
        {kpis.map((item) => (
          <article key={item.label} className={styles.kpi} data-tone={item.tone}>
            <MetricTitle {...item} />
            <strong>{formatVnd(item.value)}</strong>
            <span className={styles.caption}>{item.caption}</span>
            <Sparkline values={item.values} />
          </article>
        ))}
      </section>
      <CashFlowSummary daily={daily} report={data} includePersonal={data.includePersonal} />
      <section className={styles.cashMetrics} aria-labelledby="capital-title">
        <h2 id="capital-title">Dòng tiền và vốn</h2>
        <div>
          {cashMetrics.map((item) => (
            <article key={item.label}>
              <MetricTitle {...item} />
              <strong>{formatVnd(item.value)}</strong>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const id = useId();
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const spread = Math.max(...values) - min;
  const step = 108 / (values.length - 1);
  const y = (value: number) => spread ? 36 - ((value - min) / spread) * 32 : 24;
  const path = values.reduce((line, value, index) => {
    const x = index * step;
    const mid = x - step / 2;
    if (!index) return `M0 ${y(value)}`;
    return line + `C${mid} ${y(values[index - 1])} ${mid} ${y(value)} ${x} ${y(value)}`;
  }, "");

  return (
    <svg className={styles.sparkline} viewBox="0 0 108 46" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + "V46H0Z"} fill={`url(#${id})`} />
      <path d={path} stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
