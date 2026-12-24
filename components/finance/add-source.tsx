"use client";

import { Alert, App, Button, Form, Input, Modal, Radio } from "antd";
import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { FinanceDirection } from "@/lib/finance";
import { sourceCatalogUrl, type FinanceSource } from "@/lib/finance-sources";

type SourceProps = {
  direction: FinanceDirection;
  onCreated: (source: FinanceSource) => void;
  onClose: () => void;
};

export function SourceModal({ direction, onCreated, onClose }: SourceProps) {
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const label = direction === "income" ? "Thêm loại thu nhập" : "Thêm loại chi phí";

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
      onCreated(body.data);
      message.success(body.message);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể tạo nguồn.");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }

  return (
    <Modal open title={label} footer={null} onCancel={() => { if (!saving) onClose(); }}>
      <Form layout="vertical" onFinish={save} initialValues={{ scope: "business" }} disabled={saving}>
        {error ? <Alert title={error} type="error" showIcon /> : null}
        <Form.Item name="name" label="Tên loại"
          rules={[{ required: true, whitespace: true, message: "Vui lòng nhập tên." }]}>
          <Input maxLength={80} placeholder={direction === "income" ? "Ví dụ, bán bánh" : "Ví dụ, quảng cáo"} />
        </Form.Item>
        <Form.Item name="scope" label="Phạm vi">
          <Radio.Group options={[
            { value: "business", label: "Tiệm" },
            { value: "personal", label: "Cá nhân" },
          ]} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={saving}>Lưu</Button>
      </Form>
    </Modal>
  );
}
