"use client";

import { DeleteOutlined, EditOutlined, LeftOutlined, PlusOutlined, RightOutlined, SearchOutlined } from "@ant-design/icons";
import { Alert, App, Button, Checkbox, DatePicker, Empty, Form, Input, InputNumber, Modal, Pagination, Popconfirm, Select, Skeleton, Tag } from "antd";
import datePickerLocale from "antd/es/date-picker/locale/vi_VN";
import dayjs, { type Dayjs } from "dayjs";
import "dayjs/locale/vi";
import { useRef, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { SourceModal } from "@/components/finance/add-source";
import { saveFinanceRecord } from "@/components/finance/finance-client";
import { useApiQuery } from "@/hooks/use-api-data";
import { expenseEntriesUrl, expenseMonthUrl, type ExpenseMonth, type ExpenseRow } from "@/lib/expense-list";
import { formatVnd, formatVndInput, parseVndInput } from "@/lib/formatters";
import styles from "./expense-list.module.css";

const colors: Record<string, string> = {
  "milk-purchases": "blue", operations: "cyan", facilities: "orange", personal: "purple",
};
const pageSize = 25;
type Values = { date: Dayjs; financeSourceId: string; description: string; amount: number };

export function ExpenseList({ today }: { today: string }) {
  const { message } = App.useApp();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [sourceId, setSourceId] = useState<string>();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useApiQuery<ExpenseMonth>(expenseMonthUrl(month), { refreshIntervalMs: 0 });
  const sources = query.data?.sources ?? [];
  const options = sources.map(({ id, name }) => ({ value: id, label: name }));
  const names = new Map(sources.map(({ id, name }) => [id, name]));
  const term = search.trim().toLocaleLowerCase("vi");
  const rows = (query.data?.rows ?? []).filter(row =>
    (!sourceId || row.financeSourceId === sourceId) && (!term || row.description.toLocaleLowerCase("vi").includes(term)),
  );
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const currentPage = Math.min(page, Math.ceil(rows.length / pageSize) || 1);
  const offset = (currentPage - 1) * pageSize;

  const [form] = Form.useForm<Values>();
  const [editor, setEditor] = useState<ExpenseRow | "new" | null>(null);
  const [selectOpen, setSelectOpen] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const editing = editor === "new" ? null : editor;
  const first = dayjs(`${month}-01`);

  function changeMonth(next: Dayjs) {
    setMonth(next.format("YYYY-MM"));
    setPage(1);
  }

  function openEditor(row?: ExpenseRow) {
    setError("");
    setEditor(row ?? "new");
    form.resetFields();
    form.setFieldsValue({
      date: row ? dayjs(row.date) : month === currentMonth ? dayjs(today) : first,
      financeSourceId: row?.financeSourceId ?? sourceId ?? "operations",
      description: row?.description,
      amount: row?.amount,
    });
  }

  async function save(values: Values) {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await saveFinanceRecord(expenseEntriesUrl, editing ? "PATCH" : "POST", {
        ...values, date: values.date.format("YYYY-MM-DD"), id: editing?.id,
      });
      setEditor(null);
      if (sourceId) setSourceId(values.financeSourceId);
      setSearch("");
      changeMonth(values.date);
      message.success(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu chi phí.");
    } finally {
      setSaving(false);
      submitting.current = false;
    }
  }

  async function remove(row: ExpenseRow) {
    try {
      await saveFinanceRecord(`/api/expenses/${row.id}`, "DELETE");
      message.success("Đã xóa chi phí.");
    } catch (cause) {
      message.error(cause instanceof Error ? cause.message : "Không thể xóa chi phí.");
    }
  }

  async function settle(row: ExpenseRow) {
    try {
      message.success(await saveFinanceRecord("/api/expenses/settle", "POST", { ids: [row.id] }));
    } catch (cause) {
      message.error(cause instanceof Error ? cause.message : "Không thể thanh toán.");
    }
  }

  function typeTag(id: string) {
    return <Tag color={colors[id] ?? "geekblue"}>{names.get(id) ?? "Chưa phân loại"}</Tag>;
  }

  return (
    <div className={`page-wrap ${styles.page}`}>
      <PageHeader title="Chi phí" actions={
        <Button type="primary" icon={<PlusOutlined aria-hidden />} disabled={!query.data} onClick={() => openEditor()}>
          Thêm chi phí
        </Button>
      } />
      <section className={styles.panel} aria-label="Danh sách chi phí">
        <div className={styles.toolbar}>
          <div className={styles.month}>
            <Button type="text" icon={<LeftOutlined />} aria-label="Tháng trước" onClick={() => changeMonth(first.subtract(1, "month"))} />
            <DatePicker picker="month" aria-label="Chọn tháng" locale={datePickerLocale} allowClear={false}
              value={first} onChange={date => { if (date) changeMonth(date); }} format="[Tháng] MM/YYYY" />
            <Button type="text" icon={<RightOutlined />} aria-label="Tháng sau" onClick={() => changeMonth(first.add(1, "month"))} />
          </div>
          <div className={styles.filters}>
            <Select className={styles.filter} aria-label="Lọc phân loại" placeholder="Tất cả phân loại" allowClear
              options={options} value={sourceId} onChange={id => { setSourceId(id); setPage(1); }} />
            <Input className={styles.search} placeholder="Tìm nội dung" aria-label="Tìm nội dung" allowClear
              prefix={<SearchOutlined />} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
          </div>
          {query.data && !query.error ? (
            <div className={styles.summary} aria-live="polite">
              <span>{rows.length} khoản chi</span>
              <strong>{formatVnd(total)}</strong>
            </div>
          ) : null}
        </div>
        {query.error ? (
          <Alert type="error" showIcon title="Không tải được chi phí" description={query.error.message}
            action={<Button onClick={query.refresh}>Thử lại</Button>} />
        ) : query.loading ? (
          <div className={styles.loading}><Skeleton active paragraph={{ rows: 6 }} /></div>
        ) : !rows.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={sourceId || term ? "Không có khoản chi phù hợp" : "Chưa có chi phí trong tháng này"} />
        ) : (
          <table className={styles.table}>
            <thead><tr>
              <th>Ngày</th><th>Phân loại</th><th>Nội dung</th><th>Số tiền</th><th aria-label="Thao tác" />
            </tr></thead>
            <tbody>
              {rows.slice(offset, offset + pageSize).map(row => (
                <tr key={`${row.origin}-${row.id}`}>
                  <td className={styles.date}>{dayjs(row.date).format("DD/MM/YYYY")}</td>
                  <td className={styles.type}>{typeTag(row.financeSourceId)}</td>
                  <td className={styles.description}>
                    {row.description}
                    {row.unpaid ? <Tag color="orange">Chưa thanh toán</Tag> : null}
                  </td>
                  <td className={styles.amount}>{formatVnd(row.amount)}</td>
                  <td className={styles.actions}>
                    {row.origin === "manual" ? (
                      <>
                        <Button type="text" icon={<EditOutlined />} aria-label={`Sửa ${row.description}`} onClick={() => openEditor(row)} />
                        <Popconfirm title="Xóa khoản chi này?" description={row.description} okText="Xóa" cancelText="Hủy"
                          okButtonProps={{ danger: true }} onConfirm={() => remove(row)}>
                          <Button type="text" danger icon={<DeleteOutlined />} aria-label={`Xóa ${row.description}`} />
                        </Popconfirm>
                      </>
                    ) : row.origin === "sterilization" && row.unpaid ? (
                      <Popconfirm title="Đã thanh toán khoản này?" okText="Xác nhận" cancelText="Hủy" onConfirm={() => settle(row)}>
                        <Button type="link" size="small">Thanh toán</Button>
                      </Popconfirm>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length > pageSize && !query.error ? (
          <Pagination className={styles.pagination} current={currentPage} onChange={setPage} total={rows.length}
            pageSize={pageSize} showSizeChanger={false} showLessItems />
        ) : null}
      </section>
      <Modal forceRender={!!query.data} title={editing ? "Sửa chi phí" : "Thêm chi phí"} open={editor !== null}
        okText="Lưu" cancelText="Hủy" confirmLoading={saving} cancelButtonProps={{ disabled: saving }}
        onCancel={() => { if (!saving) setEditor(null); }} onOk={() => form.submit()}>
        <Form form={form} layout="vertical" onFinish={save} disabled={saving}>
          <Form.Item name="date" label="Ngày" rules={[{ required: true, message: "Chọn ngày chi." }]}>
            <DatePicker locale={datePickerLocale} format="DD/MM/YYYY" style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="financeSourceId" label="Phân loại" rules={[{ required: true, message: "Chọn loại chi phí." }]}>
            <Select options={options} open={selectOpen} onOpenChange={setSelectOpen}
              optionRender={option => typeTag(option.data.value)}
              popupRender={menu => (
                <>
                  {menu}
                  <div className={styles.addType} onMouseDown={event => event.preventDefault()}>
                    <Button block type="text" icon={<PlusOutlined aria-hidden />}
                      onClick={() => { setSelectOpen(false); setAddingType(true); }}>Thêm loại</Button>
                  </div>
                </>
              )} />
          </Form.Item>
          <Form.Item name="description" label="Nội dung" rules={[{ required: true, whitespace: true, message: "Nhập nội dung chi." }]}>
            <Input maxLength={500} placeholder="Ví dụ, tiền điện tháng này" />
          </Form.Item>
          <Form.Item name="amount" label="Số tiền" rules={[{ required: true, type: "integer", min: 1, message: "Nhập số tiền lớn hơn 0." }]}>
            <InputNumber min={1} max={Number.MAX_SAFE_INTEGER} precision={0} step={1000} inputMode="numeric"
              formatter={formatVndInput} parser={parseVndInput} style={{ width: "100%" }} />
          </Form.Item>
          {editing?.unpaid ? (
            <Form.Item name="markPaid" valuePropName="checked" preserve={false}>
              <Checkbox>Đã thanh toán hôm nay</Checkbox>
            </Form.Item>
          ) : null}
          {error ? <Alert type="error" showIcon title={error} /> : null}
        </Form>
      </Modal>
      {addingType ? <SourceModal direction="expense" onClose={() => setAddingType(false)} onCreated={source => {
        void query.mutate(current => {
          if (!current || current.sources.some(item => item.id === source.id)) return current;
          return { ...current, sources: [...current.sources, source] };
        }, { revalidate: false });
        form.setFieldValue("financeSourceId", source.id);
      }} /> : null}
    </div>
  );
}
