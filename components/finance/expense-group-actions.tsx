"use client";

import { DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { Alert, App, Button, Form, Input, Modal, Popconfirm, Space, Tooltip } from "antd";
import { useState } from "react";
import { defaultSources, sourceCatalogUrl, type FinanceSource } from "@/lib/finance-sources";
import { saveFinanceRecord } from "./finance-client";
import styles from "./finance-workspace.module.css";

export function ExpenseGroupActions({ group }: { group: FinanceSource }) {
  const { message } = App.useApp();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form] = Form.useForm<{ name: string }>();
  const builtin = defaultSources.some((source) => source.id === group.id);

  async function rename({ name }: { name: string }) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      message.success(await saveFinanceRecord(sourceCatalogUrl, "PATCH", { expenseId: group.id, name }));
      setEditing(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể đổi tên nhóm.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    try {
      message.success(await saveFinanceRecord(sourceCatalogUrl, "DELETE", { expenseId: group.id }));
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể xóa nhóm.");
    }
  }

  return (
    <Space size={0} className={styles.entryActions}>
      <Tooltip title="Đổi tên">
        <Button type="text" icon={<EditOutlined />} aria-label={`Đổi tên nhóm ${group.name}`}
          onClick={() => { setError(""); setEditing(true); }} />
      </Tooltip>
      {builtin ? (
        <Tooltip title="Nhóm mặc định dùng để tự động phân loại chi phí nên không thể xóa.">
          <span><Button type="text" disabled icon={<DeleteOutlined />} aria-label={`Không thể xóa nhóm mặc định ${group.name}`} /></span>
        </Tooltip>
      ) : (
        <Popconfirm title={`Xóa nhóm “${group.name}”?`} okText="Xóa" okButtonProps={{ danger: true }}
          cancelText="Hủy" onConfirm={remove}>
          <Button type="text" danger icon={<DeleteOutlined />} aria-label={`Xóa nhóm ${group.name}`} />
        </Popconfirm>
      )}
      {editing ? (
        <Modal open title="Đổi tên nhóm chi phí" okText="Lưu" cancelText="Hủy" confirmLoading={saving}
          onOk={form.submit} onCancel={() => { if (!saving) setEditing(false); }}>
          {error ? <Alert type="error" showIcon title={error} /> : null}
          <Form form={form} layout="vertical" initialValues={{ name: group.name }} disabled={saving}
            clearOnDestroy onFinish={rename}>
            <Form.Item name="name" label="Tên nhóm chi phí"
              rules={[{ required: true, whitespace: true, message: "Vui lòng nhập tên nhóm." }]}>
              <Input maxLength={80} autoFocus />
            </Form.Item>
          </Form>
        </Modal>
      ) : null}
    </Space>
  );
}
