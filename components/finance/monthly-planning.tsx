"use client";

import { Alert, App, Button, Card, DatePicker, Form, Input, InputNumber, Modal, Space } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRef, useState } from "react";
import {
  financeFundLabels, financeScopeLabels, fundMovementAmount,
  type FinanceFundMovement, type FinanceFundSummary, type FinanceScope,
} from "@/lib/finance";
import { formatVnd, formatVndInput, parseVndInput } from "@/lib/formatters";
import { saveFinanceRecord } from "./finance-client";
import styles from "./finance-workspace.module.css";

const amountRules = [{ type: "number" as const, required: true, min: 1, max: Number.MAX_SAFE_INTEGER, message: "Nhập số tiền hợp lệ." }];

function AmountInput(props: React.ComponentProps<typeof InputNumber<number>>) {
  return <InputNumber<number> {...props} min={1} max={Number.MAX_SAFE_INTEGER} precision={0}
    inputMode="numeric" formatter={formatVndInput} parser={parseVndInput} style={{ width: "100%" }} />;
}

export function SpendingLimit({ scope, month, limit, spent }: {
  scope: FinanceScope;
  month: string;
  limit: number | null;
  spent: number;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ limit: number }>();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const remaining = limit === null ? null : limit - spent;

  async function save(value: number | null) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      message.success(await saveFinanceRecord("/api/finance/month", "PUT", { month, scope, limit: value }));
      setOpen(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể lưu hạn mức.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Card className="surface-card" title={`Hạn mức ${financeScopeLabels[scope]}`}>
      <dl className={styles.breakdown}>
        <div><dt>Đã chi trong tháng</dt><dd>{formatVnd(spent)}</dd></div>
        <div><dt>Hạn mức tháng</dt><dd>{limit === null ? "Chưa đặt" : formatVnd(limit)}</dd></div>
        {remaining !== null ? <div>
          <dt>{remaining < 0 ? "Vượt hạn mức" : "Còn trong hạn mức"}</dt>
          <dd className={remaining < 0 ? styles.deficit : undefined}>{formatVnd(Math.abs(remaining))}</dd>
        </div> : null}
      </dl>
      <Button onClick={() => { setError(undefined); setOpen(true); }}>
        {limit === null ? "Đặt hạn mức" : "Sửa hạn mức"}
      </Button>
      {open ? (
        <Modal open title={`Hạn mức ${financeScopeLabels[scope]} · ${dayjs(month).format("MM/YYYY")}`}
          confirmLoading={saving} okText="Lưu hạn mức" cancelText="Hủy" onOk={form.submit}
          onCancel={() => { if (!saving) setOpen(false); }}>
          {error ? <Alert type="error" showIcon title={error} /> : null}
          <Form form={form} layout="vertical" disabled={saving} initialValues={{ limit }} onFinish={(values) => save(values.limit)}>
            <Form.Item name="limit" label="Hạn mức chi (₫)" rules={amountRules}><AmountInput /></Form.Item>
          </Form>
          {limit !== null ? <Button type="link" danger disabled={saving} onClick={() => void save(null)}>Bỏ hạn mức</Button> : null}
        </Modal>
      ) : null}
    </Card>
  );
}

type FundFormValues = { date: Dayjs; amount: number; note?: string };
type FundAction = { fund: FinanceFundSummary; direction: FinanceFundMovement["direction"]; id: string };

function FundMovementEditor({ action, today, onClose }: { action: FundAction; today: string; onClose: () => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm<FundFormValues>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const { fund, direction, id } = action;
  const label = direction === "deposit" ? "Trích tiền" : "Rút từ quỹ";

  async function save({ date, amount, note }: FundFormValues) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      message.success(await saveFinanceRecord("/api/finance/month", "POST", {
        id, direction, amount, note, date: date.format("YYYY-MM-DD"), scope: fund.scope, kind: fund.kind,
      }));
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể ghi giao dịch quỹ.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal open title={`${label} · ${financeFundLabels[fund.kind]} ${financeScopeLabels[fund.scope]}`}
      confirmLoading={saving} okText={label} cancelText="Hủy" onOk={form.submit}
      onCancel={() => { if (!saving) onClose(); }}>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Form form={form} layout="vertical" disabled={saving} initialValues={{ date: dayjs(today) }} onFinish={save}>
        <Form.Item name="date" label="Ngày chuyển" rules={[{ required: true, message: "Chọn ngày chuyển." }]}>
          <DatePicker format="DD/MM/YYYY" disabledDate={(date) => date.isAfter(dayjs(today), "day")} />
        </Form.Item>
        <Form.Item name="amount" label="Số tiền (₫)" rules={amountRules}><AmountInput /></Form.Item>
        <Form.Item name="note" label="Ghi chú"><Input.TextArea maxLength={500} autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
      </Form>
    </Modal>
  );
}

export function FinanceFunds({ funds, today }: { funds: FinanceFundSummary[]; today: string }) {
  const [action, setAction] = useState<FundAction | null>(null);

  return (
    <section className={styles.panel} aria-labelledby="finance-funds-title">
      <div>
        <h3 id="finance-funds-title">Dự phòng & tích góp</h3>
        <p className={styles.help}>Tiền chuyển vào hoặc rút khỏi quỹ là chuyển nội bộ. Các khoản này được theo dõi riêng với tiền thu và tiền chi.</p>
      </div>
      <div className={styles.branches}>
        {funds.map((fund) => (
          <Card className="surface-card" key={`${fund.scope}:${fund.kind}`} title={`${financeFundLabels[fund.kind]} · ${financeScopeLabels[fund.scope]}`}>
            <dl className={styles.breakdown}>
              <div><dt>Số dư cuối kỳ</dt><dd>{formatVnd(fund.balance)}</dd></div>
              <div><dt>Trích ròng trong tháng</dt><dd>{formatVnd(fund.netDeposited)}</dd></div>
            </dl>
            <Space wrap>
              <Button onClick={() => setAction({ fund, id: crypto.randomUUID(), direction: "deposit" })}>Trích tiền</Button>
              <Button type="text" onClick={() => setAction({ fund, id: crypto.randomUUID(), direction: "withdrawal" })}>Rút từ quỹ</Button>
            </Space>
            {fund.movements.length ? (
              <details className={styles.details}>
                <summary>Giao dịch quỹ trong tháng ({fund.movements.length})</summary>
                <ul className={styles.fundMovements}>
                  {fund.movements.map((movement) => (
                    <li key={movement.id}>
                      <span>{dayjs(movement.date).format("DD/MM")} · {movement.note || (movement.direction === "deposit" ? "Trích tiền" : "Rút tiền")}</span>
                      <strong>{formatVnd(fundMovementAmount(movement))}</strong>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </Card>
        ))}
      </div>
      {action ? <FundMovementEditor action={action} today={today} onClose={() => setAction(null)} /> : null}
    </section>
  );
}
