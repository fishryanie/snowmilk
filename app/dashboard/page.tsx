"use client";

import {
  CalendarOutlined,
  DollarOutlined,
  ExclamationCircleOutlined,
  ShoppingCartOutlined,
  TrophyOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  DatePicker,
  Statistic,
  Tooltip,
} from "antd";
import dayjs from "dayjs";
import { type ReactNode, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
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
    <span className="kpi-statistic-title">
      {icon}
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
          className="metric-help-button"
          aria-label={`Giải thích và công thức ${label}`}
        >
          <ExclamationCircleOutlined aria-hidden />
        </button>
      </Tooltip>
    </span>
  );
}

export default function DashboardPage() {
  const [range, setRange] = useState<[string, string]>(() => {
    const today = vietnamDateKey(new Date());
    return [`${today.slice(0, 7)}-01`, today];
  });
  const url = `/api/reports/dashboard?from=${range[0]}&to=${range[1]}`;
  const { data, loading, refresh } = useApiQuery<DashboardReport>(url);
  const periodDays = Math.max(1, dayjs(range[1]).diff(dayjs(range[0]), "day") + 1);
  const kpis: (MetricTitleProps & { value: number; color?: string })[] = data ? [
    {
      label: "Tổng doanh thu", value: data.kpis.revenue, icon: <DollarOutlined />,
      description: "Tất cả các nguồn thu trong kỳ bạn có quyền xem.",
      formula: "Doanh thu tiệm sữa + Các nguồn thu khác",
      note: "Bình quân mỗi ngày " + formatVnd(data.kpis.revenue / periodDays),
    },
    {
      label: "Tổng chi phí", value: data.kpis.expenseTotal, icon: <ShoppingCartOutlined />,
      description: "Ghi nhận theo ngày phát sinh, gồm cả khoản chưa thanh toán.",
      formula: "Nhập hàng + Mua thiết bị + Các khoản chi khác",
      note: "Bình quân mỗi ngày " + formatVnd(data.kpis.expenseTotal / periodDays),
    },
    {
      label: "Chênh lệch thu chi", value: data.kpis.balance, icon: <WalletOutlined />,
      color: data.kpis.balance < 0 ? "var(--danger)" : "var(--success)",
      description: "Chênh lệch trong kỳ sau khi tính toàn bộ chi phí phát sinh.",
      formula: "Tổng doanh thu − Tổng chi phí",
    },
  ] : [];
  const cashMetrics: (MetricTitleProps & { value: number })[] = data ? [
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
  ] : [];

  if (loading) return <RouteSkeleton />;

  return (
    <div className="page-wrap dashboard-page">
      <PageHeader
        title="Tổng quan"
        description={data?.includePersonal ? "Bao gồm cả giao dịch cá nhân." : "Số liệu của tiệm, chưa bao gồm giao dịch cá nhân."}
        actions={
          <RangePicker
            value={[dayjs(range[0]), dayjs(range[1])]}
            format="DD/MM/YYYY"
            onChange={(dates) => {
              if (dates?.[0] && dates[1]) {
                setRange([
                  dates[0].format("YYYY-MM-DD"),
                  dates[1].format("YYYY-MM-DD"),
                ]);
              }
            }}
          />
        }
      />
      {!data ? (
        <Alert type="error" showIcon title="Không tải được số liệu thu chi"
          action={<Button onClick={refresh}>Thử lại</Button>} />
      ) : (
        <>
          <MetricGrid metrics={kpis} label="Thống kê tổng quan" />
          <CashFlowSummary range={range} report={data} includePersonal={data.includePersonal} />
          <MetricGrid metrics={cashMetrics} label="Dòng tiền và vốn" />
        </>
      )}
    </div>
  );
}

function MetricGrid({ metrics, label }: {
  metrics: (MetricTitleProps & { value: number; color?: string })[];
  label: string;
}) {
  return (
    <section className="dashboard-kpi-grid" aria-label={label}>
      {metrics.map((item) => (
        <div key={item.label} className="dashboard-metric">
          <Statistic
            title={
              <MetricTitle
                description={item.description}
                formula={item.formula}
                icon={item.icon}
                label={item.label}
                note={item.note}
              />
            }
            value={item.value}
            formatter={(value) => formatVnd(Number(value))}
            styles={
              item.color
                ? { content: { color: item.color } }
                : undefined
            }
          />
        </div>
      ))}
    </section>
  );
}
