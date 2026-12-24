import dayjs, { type ConfigType } from "dayjs";
import { vietnamDateKey } from "@/lib/vietnam-date";

const marginFormat = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export const formatGrossMargin = (ratio: number | null) =>
  ratio === null ? "—" : marginFormat.format(ratio);

export const marginBands = [
  { below: 0.4, label: "Lời ít · dưới 40%", color: "#a54506" },
  { below: 0.5, label: "Lời vừa · 40% đến dưới 50%", color: "#1261a3" },
  { below: Infinity, label: "Lời nhiều · từ 50%", color: "#08734d" },
] as const;

export function grossMarginBand(ratio: number | null) {
  if (ratio === null || ratio <= 0) return undefined;
  return marginBands.find(band => ratio < band.below);
}

export const formatVnd = (value: number | null | undefined) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value ?? 0);

export const formatNumber = (value: number | null | undefined) =>
  new Intl.NumberFormat("vi-VN").format(value ?? 0);

export const formatVndInput = (
  value: string | number | null | undefined,
) => {
  if (value == null || value === "") return "";
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? `${new Intl.NumberFormat("vi-VN", {
        maximumFractionDigits: 0,
      }).format(numericValue)} ₫`
    : "";
};

export const parseVndInput = (value: string | undefined) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? Number(digits) : 0;
};

export const formatDate = (value: ConfigType) => {
  if (!value) return "—";
  const date = dayjs(value);
  if (!date.isValid()) return "—";
  return vietnamDateKey(date.toDate()).split("-").reverse().join("/");
};

export const toDateInput = (value: ConfigType) =>
  value ? dayjs(value).format("YYYY-MM-DD") : "";
