import { Button } from "antd";
import dayjs from "dayjs";
import { vietnamDateKey } from "@/lib/vietnam-date";

type DateRange = [string, string];
type Props = { range: DateRange | null } & (
  | { allowAll: true; onChange: (range: DateRange | null) => void }
  | { allowAll?: false; onChange: (range: DateRange) => void }
);

export function PeriodPresets(props: Props) {
  const { range } = props;
  const today = vietnamDateKey(new Date());
  const presets = [
    { label: "Hôm nay", from: today },
    { label: "7 ngày qua", from: dayjs(today).subtract(6, "day").format("YYYY-MM-DD") },
    { label: "Tháng này", from: today.slice(0, 7) + "-01" },
  ];
  const selected = range?.[1] === today ? presets.findLast((item) => item.from === range[0]) : null;

  return (
    <div className="period-presets" role="group" aria-label="Chọn nhanh khoảng ngày">
      {presets.map((preset) => (
        <Button key={preset.label} type="text" size="small" aria-pressed={selected === preset} onClick={() => props.onChange([preset.from, today])}>
          {preset.label}
        </Button>
      ))}
      {props.allowAll && <Button type="text" size="small" aria-pressed={!range} onClick={() => props.onChange(null)}>Tất cả</Button>}
    </div>
  );
}
