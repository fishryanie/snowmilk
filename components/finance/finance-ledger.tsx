"use client";

import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, AutoComplete, Button, DatePicker, Form, Input, InputNumber, Modal, Pagination, Popconfirm, Radio, Select, Space, Tag } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRef, useState } from "react";
import {
  spendingCategories,
  type FinanceDirection, type FinanceEntry,
} from "@/lib/finance";
import type { ExpensePaymentStatus } from "@/lib/expense-payment-status";
import { formatVnd, formatVndInput, parseVndInput } from "@/lib/formatters";
import { sourceOptions, type FinanceSource } from "@/lib/finance-sources";
import { AddSource } from "./add-source";
import { saveFinanceRecord } from "./finance-client";
import styles from "./finance-workspace.module.css";

const paymentOptions = [
  { value: "paid", label: "Đã trả" },
  { value: "unpaid", label: "Chưa trả" },
];

type EntryFormValues = {
  date: Dayjs;
  paidDate?: Dayjs;
  financeSourceId: string;
  category: string;
  description: string;
  amount: number;
  paymentStatus: ExpensePaymentStatus;
  note?: string;
};

function entryFormDefaults(entry: FinanceEntry | undefined, direction: FinanceDirection, today: string) {
  if (entry) {
    return {
      ...entry,
      date: dayjs(entry.date),
      paidDate: entry.paymentStatus === "paid" ? dayjs(entry.paidDate ?? entry.date) : undefined,
    };
  }
  return { date: dayjs(today), paidDate: dayjs(today), category: "Khác", financeSourceId: direction === "expense" ? "personal" : undefined, direction, paymentStatus: "paid" };
}

function EntryEditor({ entry, direction, today, onClose, sources, periodEnd }: {
  periodEnd: string;
  sources: FinanceSource[];
  entry?: FinanceEntry;
  direction: FinanceDirection;
  today: string;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<EntryFormValues>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const savingRef = useRef(false);
  const options = sourceOptions(sources, direction);
  const paymentStatus = Form.useWatch("paymentStatus", form) ?? entry?.paymentStatus ?? "paid";
  const showPaidDate = direction === "expense" && paymentStatus === "paid";
  const categoryOptions = spendingCategories.map((value) => ({ value }));

  async function save(values: EntryFormValues) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const { date, paidDate, ...fields } = values;
      const response = await saveFinanceRecord(
        entry ? `/api/finance/transactions/${entry.id}` : "/api/finance/transactions",
        entry ? "PUT" : "POST",
        {
          ...fields,
          direction,
          category: direction === "income" ? entry?.category ?? "Doanh thu" : fields.category,
          paymentStatus: direction === "income" ? "paid" : fields.paymentStatus,
          date: date.format("YYYY-MM-DD"),
          paidDate: showPaidDate ? paidDate?.format("YYYY-MM-DD") : undefined,
        },
      );
      message.success(response);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể lưu giao dịch.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={entry ? "Sửa giao dịch" : direction === "income" ? "Ghi doanh thu khác" : "Ghi chi phí cá nhân"}
      okText="Lưu giao dịch"
      cancelText="Hủy"
      confirmLoading={saving}
      onOk={form.submit}
      onCancel={() => { if (!saving) onClose(); }}
    >
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Form<EntryFormValues>
        form={form}
        layout="vertical"
        disabled={saving}
        scrollToFirstError={{ focus: true }}
        initialValues={entryFormDefaults(entry, direction, periodEnd < today ? periodEnd : today)}
        onFinish={save}
      >
        <Form.Item name="financeSourceId" label={direction === "income" ? "Nguồn doanh thu" : "Nhóm chi phí cá nhân"}
          rules={[{ required: true, message: "Chọn nguồn giao dịch." }]}
          extra={<AddSource direction={direction} personalOnly={direction === "expense"}
            onCreated={(source) => form.setFieldValue("financeSourceId", source.id)} />}>
          <Select options={options} placeholder={options.length ? "Chọn nguồn" : "Thêm nguồn đầu tiên bên dưới"} />
        </Form.Item>
        <Form.Item name="date" label={direction === "income" ? "Ngày nhận tiền" : "Ngày phát sinh"} rules={[{ required: true, message: "Chọn ngày giao dịch." }]}>
          <DatePicker format="DD/MM/YYYY" disabledDate={(date) => direction === "income" && date.isAfter(dayjs(today), "day")} />
        </Form.Item>
        {direction === "expense" ? <Form.Item name="category" label="Danh mục" rules={[{ required: true, whitespace: true, message: "Nhập danh mục." }]}>
          <AutoComplete
            options={categoryOptions}
            filterOption={(value, option) => String(option?.value).toLocaleLowerCase("vi").includes(value.toLocaleLowerCase("vi"))}
          >
            <Input maxLength={120} />
          </AutoComplete>
        </Form.Item> : null}
        <Form.Item name="description" label="Nội dung" rules={[{ required: true, whitespace: true, message: "Nhập nội dung." }]}>
          <Input maxLength={500} />
        </Form.Item>
        <Form.Item name="amount" label="Số tiền (₫)" rules={[
          { required: true, type: "number", min: 1, max: Number.MAX_SAFE_INTEGER, message: "Nhập số tiền hợp lệ." },
        ]}>
          <InputNumber min={1} max={Number.MAX_SAFE_INTEGER} precision={0} inputMode="numeric"
            formatter={formatVndInput} parser={parseVndInput} style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item name="paymentStatus" label="Thanh toán" hidden={direction === "income"}>
          <Radio.Group options={paymentOptions} onChange={(event) => {
            if (event.target.value === "paid" && !form.getFieldValue("paidDate")) form.setFieldValue("paidDate", dayjs(today));
          }} />
        </Form.Item>
        {showPaidDate ? (
          <Form.Item name="paidDate" label="Ngày thực trả" rules={[{ required: true, message: "Chọn ngày thực trả." }]}>
            <DatePicker format="DD/MM/YYYY" disabledDate={(date) => date.isAfter(dayjs(today), "day")} />
          </Form.Item>
        ) : null}
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea maxLength={1000} autoSize={{ minRows: 2, maxRows: 4 }} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

const statusOptions = [
  { value: "all", label: "Mọi loại" },
  { value: "paid", label: "Chi đã trả" },
  { value: "pending", label: "Chi chờ trả" },
] as const;
const pageSize = 10;

function entryStatus(entry: FinanceEntry, periodEnd: string) {
  if (entry.direction === "income") return "income";
  return entry.paymentStatus === "paid" && (entry.paidDate ?? entry.date) <= periodEnd ? "paid" : "pending";
}

export function FinanceLedger({ entries, today, periodEnd, sources, direction }: {
  direction: FinanceDirection;
  entries: FinanceEntry[]; today: string; periodEnd: string; sources: FinanceSource[];
}) {
  const names = new Map(sources.map((source) => [source.id, source.name]));
  const [selectedSourceId, setSourceId] = useState<string>();
  const sourceId = selectedSourceId && names.has(selectedSourceId) ? selectedSourceId : undefined;
  const { message } = App.useApp();
  const [status, setStatus] = useState<(typeof statusOptions)[number]["value"]>("all");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<FinanceEntry | FinanceDirection | null>(null);
  const [page, setPage] = useState(1);
  const query = search.trim().toLocaleLowerCase("vi");
  const filtered = entries.filter((entry) =>
    (!sourceId || entry.financeSourceId === sourceId) &&
    (status === "all" || entryStatus(entry, periodEnd) === status) &&
    [names.get(entry.financeSourceId) ?? "", entry.category, entry.description, entry.note].some((value) => value.toLocaleLowerCase("vi").includes(query)),
  );
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));

  async function remove(entry: FinanceEntry) {
    try {
      message.success(await saveFinanceRecord(`/api/finance/transactions/${entry.id}`, "DELETE"));
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể xóa giao dịch.");
    }
  }

  return (
    <>
      <div className={styles.ledgerTools}>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditor(direction)}>
          {direction === "income" ? "Ghi doanh thu khác" : "Ghi chi phí cá nhân"}
        </Button>
        <Input.Search aria-label="Tìm giao dịch" placeholder="Tìm nội dung hoặc danh mục" allowClear value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <div className={styles.filters}>
          <Select aria-label="Lọc theo nguồn" allowClear placeholder="Mọi nguồn" value={sourceId}
            options={sourceOptions(sources, direction)}
            onChange={(value) => { setSourceId(value); setPage(1); }} />
          {direction === "expense" ? (
            <Select aria-label="Lọc trạng thái thanh toán" value={status} options={[...statusOptions]}
              onChange={(value) => { setStatus(value); setPage(1); }} />
          ) : null}
        </div>
      </div>
      {filtered.length ? (
        <ul className={styles.entryList}>
          {filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize).map((entry) => {
            const state = entryStatus(entry, periodEnd);
            return (
              <li key={entry.id} className={styles.entry}>
                <div>
                  <strong>{entry.description}</strong>
                  <p>{names.get(entry.financeSourceId)}{entry.category !== "Doanh thu" ? " · " + entry.category : ""} · {dayjs(entry.date).format("DD/MM/YYYY")}</p>
                  {entry.direction === "expense" && entry.paidDate && entry.paidDate !== entry.date ? (
                    <p>Ngày thực trả {dayjs(entry.paidDate).format("DD/MM/YYYY")}</p>
                  ) : null}
                </div>
                <div className={styles.entryAmount}>
                  <strong>{formatVnd(entry.amount)}</strong>
                  <Tag color={state === "pending" ? "orange" : state === "income" ? "green" : "default"}>
                    {state === "income" ? "Thu" : state === "paid" ? "Chi đã trả" : "Chờ trả cuối kỳ"}
                  </Tag>
                </div>
                <Space size={4} className={styles.entryActions}>
                  <Button type="text" icon={<EditOutlined />} onClick={() => setEditor(entry)} aria-label={`Sửa ${entry.description}`} />
                  <Popconfirm title="Xóa giao dịch này?" okText="Xóa" cancelText="Hủy" onConfirm={() => remove(entry)}>
                    <Button type="text" danger icon={<DeleteOutlined />} aria-label={`Xóa ${entry.description}`} />
                  </Popconfirm>
                </Space>
              </li>
            );
          })}
        </ul>
      ) : <p>Chưa có giao dịch phù hợp.</p>}
      {filtered.length > pageSize ? (
        <Pagination current={visiblePage} total={filtered.length} pageSize={pageSize} showSizeChanger={false} onChange={setPage} />
      ) : null}
      {editor ? (
        <EntryEditor
          sources={sources}
          periodEnd={periodEnd}
          entry={typeof editor === "string" ? undefined : editor}
          direction={typeof editor === "string" ? editor : editor.direction}
          today={today}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </>
  );
}
