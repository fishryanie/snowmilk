"use client";

import { FolderOutlined, PlusOutlined } from "@ant-design/icons";
import { App, Button, Empty, Form, Input, Modal, Popconfirm, Tooltip } from "antd";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { normalizeProductGroupName } from "@/lib/product-groups";

type Group = { name: string; count: number };
type Change =
  | { action: "create"; name: string }
  | { action: "rename"; name: string; previous: string }
  | { action: "delete"; previous: string };

export function ProductGroups({ names, products, onView, onChanged }: {
  names: string[];
  products: { groupName?: string }[];
  onView: (name: string) => void;
  onChanged: (previous: string, next?: string) => void;
}) {
  const { message } = App.useApp();
  const [editing, setEditing] = useState<Group | null>(null);
  const [saving, setSaving] = useState(false);
  const counts = new Map<string, number>();
  for (const product of products) {
    const name = normalizeProductGroupName(product.groupName);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  async function save(change: Change) {
    if (saving) return;
    setSaving(true);
    try {
      const response = await apiFetch("/api/product-onboarding/groups", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Không thể cập nhật nhóm.");
      if (change.action !== "create") {
        onChanged(change.previous, change.action === "rename" ? change.name : undefined);
      }
      setEditing(null);
      message.success(change.action === "delete" ? "Đã xóa nhóm" : change.action === "create"
        ? "Đã thêm nhóm" : result.data.affected ? `Đã đổi tên nhóm cho ${result.data.affected} sản phẩm` : "Đã đổi tên nhóm");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể lưu nhóm.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="catalog product-groups" aria-label="Danh sách nhóm sản phẩm">
      <div className="product-settings-bar">
        <strong>{names.length} nhóm · {products.length} sản phẩm</strong>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({ name: "", count: 0 })}>
          Thêm nhóm
        </Button>
      </div>
      {!names.length && <Empty description="Chưa có nhóm sản phẩm" />}
      {names.map(name => {
        const count = counts.get(name) ?? 0;
        return (
          <div className="product-group-row" key={name}>
            <FolderOutlined aria-hidden />
            <div>
              <strong>{name}</strong>
              {count ? (
                <button type="button" onClick={() => onView(name)} aria-label={`Xem ${count} sản phẩm nhóm ${name}`}>
                  {count} sản phẩm →
                </button>
              ) : <span>Chưa có sản phẩm</span>}
            </div>
            <div className="product-group-actions">
              <Button size="small" disabled={saving} onClick={() => setEditing({ name, count })}>Đổi tên</Button>
              {count ? (
                <Tooltip title="Chuyển hết sản phẩm sang nhóm khác trước khi xóa.">
                  <span><Button size="small" disabled>Xóa</Button></span>
                </Tooltip>
              ) : (
                <Popconfirm title={`Xóa nhóm “${name}”?`} okText="Xóa" cancelText="Hủy"
                  okButtonProps={{ danger: true }} onConfirm={() => save({ action: "delete", previous: name })}>
                  <Button size="small" danger disabled={saving}>Xóa</Button>
                </Popconfirm>
              )}
            </div>
          </div>
        );
      })}
      {editing && (
        <Modal open title={editing.name ? "Đổi tên nhóm" : "Thêm nhóm sản phẩm"}
          confirmLoading={saving} okText="Lưu nhóm" cancelText="Hủy" onCancel={() => !saving && setEditing(null)}
          okButtonProps={{ htmlType: "submit", form: "product-group-form" }}>
          <Form id="product-group-form" layout="vertical" disabled={saving} initialValues={{ name: editing.name }}
            onFinish={({ name }) => {
              const next = normalizeProductGroupName(name);
              if (editing.name === next) return setEditing(null);
              return save(editing.name ? { action: "rename", previous: editing.name, name: next } : { action: "create", name: next });
            }}>
            <Form.Item name="name" label="Tên nhóm" rules={[{ required: true, whitespace: true, message: "Nhập tên nhóm" }]}
              extra={editing.count ? `Tên nhóm sẽ đổi trên ${editing.count} sản phẩm. Các món dùng tên nhóm làm phân loại online cũng sẽ hiển thị tên mới.` : undefined}>
              <Input placeholder="Ví dụ như Trà trái cây" maxLength={80} />
            </Form.Item>
          </Form>
        </Modal>
      )}
    </section>
  );
}
