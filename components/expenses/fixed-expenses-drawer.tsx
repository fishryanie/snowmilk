"use client";

import { App, Alert, Button, DatePicker, Divider, Drawer, Flex, Form, Input, InputNumber, Popconfirm, Select, Skeleton, Typography } from "antd";
import type { Dayjs } from "dayjs";
import { useRef, useState } from "react";
import { useApiQuery } from "@/hooks/use-api-data";
import { apiFetch } from "@/lib/api-client";
import { sourceCatalogUrl, sourceOptions, type SourceCatalog } from "@/lib/finance-sources";
import type { FixedExpenseRecord } from "@/lib/fixed-expenses";
import { formatVnd, formatVndInput, parseVndInput } from "@/lib/formatters";
import { vietnamDateKey } from "@/lib/vietnam-date";

type FixedExpenseForm = Pick<FixedExpenseRecord, "description" | "amount" | "financeSourceId"> & {
  firstDate: Dayjs;
};

const fixedExpensesUrl = "/api/expenses/fixed";

async function saveChange(url: string, init: RequestInit) {
  const response = await apiFetch(url, init);
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  if (!response.ok) throw new Error(body?.message ?? "Không thể lưu thay đổi.");
  return body?.message;
}

export function FixedExpensesDrawer() {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [form] = Form.useForm<FixedExpenseForm>();
  const catalog = useApiQuery<SourceCatalog>(open ? sourceCatalogUrl : null);
  const options = sourceOptions(catalog.data?.sources ?? [], "expense");
  const schedules = useApiQuery<FixedExpenseRecord[]>(open ? fixedExpensesUrl : null);

  async function addSchedule(values: FixedExpenseForm) {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    try {
      const result = await saveChange(fixedExpensesUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, firstDate: values.firstDate.format("YYYY-MM-DD") }),
      });
      form.resetFields();
      message.success(result);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể thêm chi phí cố định.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  async function stopSchedule(id: string) {
    try {
      message.success(await saveChange(`${fixedExpensesUrl}/${id}`, { method: "DELETE" }));
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể dừng chi phí cố định.");
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Chi phí cố định</Button>
      <Drawer
        title="Chi phí cố định"
        open={open}
        onClose={() => setOpen(false)}
        placement="right"
        destroyOnHidden
      >
        {schedules.error ? (
          <Alert type="error" showIcon title={schedules.error.message} />
        ) : schedules.loading ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <>
            <Typography.Paragraph>
              Khoản chi được ghi tự động hằng tháng theo ngày đã chọn.
            </Typography.Paragraph>
            <Form
              form={form}
              name="fixed-expense"
              aria-label="Thêm chi phí cố định"
              layout="vertical"
              initialValues={{ financeSourceId: "operations" }}
              onFinish={addSchedule}
              scrollToFirstError
            >
              <Form.Item
                name="description"
                label="Nội dung"
                rules={[{ required: true, whitespace: true, message: "Nhập nội dung khoản chi." }]}
              >
                <Input maxLength={200} placeholder="Ví dụ tiền thuê mặt bằng" />
              </Form.Item>
              <Form.Item
                name="amount"
                label="Số tiền"
                rules={[{ required: true, type: "integer", min: 1, message: "Nhập số tiền lớn hơn 0." }]}
              >
                <InputNumber
                  min={1}
                  precision={0}
                  formatter={formatVndInput}
                  parser={parseVndInput}
                  inputMode="numeric"
                  style={{ width: "100%" }}
                />
              </Form.Item>
              <Form.Item name="financeSourceId" label="Nhóm chi phí" rules={[{ required: true }]}>
                <Select options={options} loading={catalog.loading} />
              </Form.Item>
              <Form.Item
                name="firstDate"
                label="Ngày ghi đầu tiên"
                rules={[{ required: true, message: "Chọn ngày ghi đầu tiên." }]}
              >
                <DatePicker
                  format="DD/MM/YYYY"
                  disabledDate={(date) => date.format("YYYY-MM-DD") < vietnamDateKey(new Date())}
                  style={{ width: "100%" }}
                />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={saving}>Thêm khoản cố định</Button>
            </Form>
            {schedules.data?.length ? (
              <>
                <Divider />
                <Typography.Title level={5}>Đang lặp hằng tháng</Typography.Title>
                <Flex vertical gap={14}>
                  {schedules.data.map((schedule) => (
                    <Flex key={schedule._id} align="center" justify="space-between" gap={12}>
                      <Flex vertical>
                        <Typography.Text strong>{schedule.description}</Typography.Text>
                        <Typography.Text>
                          {formatVnd(schedule.amount)} · {options.find((option) => option.value === schedule.financeSourceId)?.label}
                        </Typography.Text>
                        <Typography.Text type="secondary">
                          Lần tới {schedule.nextDate.split("-").reverse().join("/")}
                        </Typography.Text>
                      </Flex>
                      <Popconfirm
                        title="Dừng ghi khoản cố định này?"
                        okText="Dừng"
                        cancelText="Hủy"
                        onConfirm={() => stopSchedule(schedule._id)}
                      >
                        <Button type="text" danger>Dừng</Button>
                      </Popconfirm>
                    </Flex>
                  ))}
                </Flex>
              </>
            ) : null}
          </>
        )}
      </Drawer>
    </>
  );
}
