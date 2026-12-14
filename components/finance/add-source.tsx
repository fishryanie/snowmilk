"use client";

import { PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Form, Input, Modal, Radio } from "antd";
import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { FinanceDirection } from "@/lib/finance";
import { sourceCatalogUrl, type FinanceSource } from "@/lib/finance-sources";

export function AddSource({ direction, onCreated, personalOnly = false }: {
  direction: FinanceDirection;
  onCreated?: (source: FinanceSource) => void;
  personalOnly?: boolean;
}) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const label = direction === "income" ? "Thêm nguồn doanh thu" : "Thêm nhóm chi phí";

  async function save(values: Pick<FinanceSource, "scope" | "name">) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await apiFetch(sourceCatalogUrl, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, direction }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.message);
      onCreated?.(body.data);
      message.success(body.message);
      setOpen(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể tạo nguồn.");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }

  return (
    <>
      <Button icon={<PlusOutlined aria-hidden />} onClick={() => { setOpen(true); setError(""); }}>{label}</Button>
      <Modal open={open} title={label} destroyOnHidden footer={null}
        onCancel={() => { if (!saving) setOpen(false); }}>
        <Form layout="vertical" onFinish={save} initialValues={{ scope: personalOnly ? "personal" : "business" }} disabled={saving}>
          {error ? <Alert title={error} type="error" showIcon /> : null}
          <Form.Item name="name" label={direction === "income" ? "Tên nguồn thu" : "Tên nhóm chi"}
            rules={[{ required: true, whitespace: true, message: "Vui lòng nhập tên." }]}>
            <Input maxLength={80} placeholder={direction === "income" ? "Ví dụ, bán bánh" : "Ví dụ, quảng cáo"} />
          </Form.Item>
          <Form.Item name="scope" label="Phạm vi" hidden={personalOnly}>
            <Radio.Group options={[
              { value: "business", label: "Tiệm" },
              { value: "personal", label: "Cá nhân (chỉ chủ tiệm)" },
            ]} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving}>Lưu</Button>
        </Form>
      </Modal>
    </>
  );
}
