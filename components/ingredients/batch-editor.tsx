"use client";

import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Form, Input, InputNumber, Modal, Select, Space, Typography } from "antd";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { batchUpdateOrder, calculateBatch, type BatchLine, type BatchSource } from "@/lib/calculations/batch";
import { compatibleUnitOptions } from "@/lib/calculations/units";
import { formatNumber, formatVnd } from "@/lib/formatters";
import { BATCH_CATEGORY } from "@/lib/ingredient-code";

export type BatchIngredient = BatchSource & {
  id?: string;
  _id?: string;
  name: string;
  category?: string;
  code: string;
  isActive?: boolean;
  components?: BatchLine[];
};

type BatchForm = {
  name: string;
  costUnit: string;
  yieldQuantity?: number | null;
  components: BatchLine[];
  note?: string;
};

export type BatchRecord = BatchIngredient & BatchForm & {
  yieldEstimated?: boolean;
  batchCost?: number;
};

export function BatchEditor({ ingredients, batch, productCount, onClose, onSaved }: {
  ingredients: BatchIngredient[];
  batch?: BatchRecord;
  productCount?: number;
  onClose: () => void;
  onSaved: (record: BatchRecord) => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<BatchForm>();
  const [saving, setSaving] = useState(false);
  const values = Form.useWatch([], form);
  const blocked = new Set(batch ? batchUpdateOrder([batch.id ?? batch._id], ingredients) : []);
  const sources = new Map(ingredients.filter(item =>
    (item.category === "Nguyên liệu" || item.category === BATCH_CATEGORY) &&
    item.isActive && item.costUnit && !blocked.has(String(item.id ?? item._id)),
  ).map(item => [String(item.id ?? item._id), item]));
  const lines = values?.components ?? [];
  let preview;
  let error = "";
  if (values?.costUnit && lines.length && lines.every(line => line?.ingredientId && line.quantity)) {
    try {
      preview = calculateBatch(lines, values.yieldQuantity, sources, values.costUnit);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Kiểm tra lại công thức.";
    }
  }

  const estimate = preview?.yieldEstimated && preview.yieldQuantity
    ? `Ước tính ${formatNumber(preview.yieldQuantity)} ${values.costUnit}`
    : "";
  const missingYield = preview?.yieldQuantity === null;

  async function save(input: BatchForm) {
    if (error || saving) return;
    setSaving(true);
    try {
      const response = await apiFetch(batch ? `/api/ingredients/${batch.id ?? batch._id}` : "/api/ingredients", {
        method: batch ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, category: BATCH_CATEGORY }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.message || "Không thể lưu bán thành phẩm.");
      message.success(`Đã lưu ${body.data.name} · ${body.data.code}`);
      onSaved(body.data);
    } catch (cause) {
      message.error(cause instanceof Error ? cause.message : "Không thể lưu bán thành phẩm.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open width={810} zIndex={1200} title={batch ? `Sửa bán thành phẩm · ${batch.code}` : "Thêm bán thành phẩm"}
      onCancel={onClose} onOk={() => form.submit()} confirmLoading={saving}
      okText="Lưu bán thành phẩm" cancelText="Hủy" okButtonProps={{ disabled: !sources.size || !!error }}>
      <Form form={form} layout="vertical" onFinish={save} initialValues={batch ? {
        ...batch, yieldQuantity: batch.yieldEstimated ? null : batch.yieldQuantity,
      } : { costUnit: "ml", components: [{ unit: "ml" }] }}>
        <Form.Item label="Tên bán thành phẩm" name="name" rules={[{ required: true, whitespace: true, message: "Nhập tên bán thành phẩm" }]}>
          <Input maxLength={120} placeholder="Ví dụ như Sữa nền Snowmilk" />
        </Form.Item>
        <Typography.Title level={5}>Thành phần cho một mẻ</Typography.Title>
        {!sources.size && <Alert type="info" showIcon title="Thêm nguyên liệu có đơn vị tính trong danh mục hàng hóa trước khi lập công thức." />}
        <Form.List name="components">
          {(fields, { add, remove }) => (
            <Space orientation="vertical" size={10} style={{ width: "100%", marginBottom: 16 }}>
              {fields.map(({ key, name }) => {
                const source = sources.get(lines[name]?.ingredientId);
                return (
                  <div className="product-recipe-row" key={key}>
                    <Form.Item name={[name, "ingredientId"]} rules={[{ required: true, message: "Chọn thành phần" }]}>
                      <Select placeholder="Nguyên liệu hoặc bán thành phẩm" showSearch={{ optionFilterProp: "label" }}
                        options={[...sources].map(([value, item]) => ({
                          value, label: `${item.name} · ${item.code} · ${formatNumber(item.averageUnitCost)} ₫/${item.costUnit}`,
                          disabled: lines.some((line, index) => index !== name && line?.ingredientId === value),
                        }))}
                        onChange={id => {
                          const unit = compatibleUnitOptions(sources.get(id)?.costUnit ?? "g")[0].value;
                          form.setFieldValue(["components", name, "unit"], unit);
                          if (!batch && !form.isFieldTouched("costUnit") && values?.yieldQuantity == null &&
                              !lines.some(line => line?.ingredientId) && (unit === "g" || unit === "ml")) {
                            form.setFieldValue("costUnit", unit);
                          }
                        }}
                      />
                    </Form.Item>
                    <Form.Item name={[name, "quantity"]} rules={[{ required: true, type: "number", min: 0.001, message: "Nhập lượng dùng" }]}>
                      <InputNumber min={0.001} aria-label="Lượng dùng mỗi mẻ" placeholder="Lượng/mẻ" style={{ width: "100%" }} />
                    </Form.Item>
                    <Form.Item name={[name, "unit"]}>
                      <Select aria-label="Đơn vị nguyên liệu" options={compatibleUnitOptions(source?.costUnit ?? "ml")} />
                    </Form.Item>
                    <Button type="text" danger disabled={fields.length === 1} icon={<MinusCircleOutlined />}
                      aria-label="Xóa nguyên liệu khỏi mẻ" onClick={() => remove(name)} />
                  </div>
                );
              })}
              <Button block type="dashed" icon={<PlusOutlined />} onClick={() => add({ unit: "ml" })}>
                Thêm thành phần vào mẻ
              </Button>
            </Space>
          )}
        </Form.List>
        <div className="product-onboarding-grid">
          <Form.Item name="yieldQuantity" label="Sản lượng sau nấu (tùy chọn)"
            rules={[{ type: "number", min: 0.001, message: "Sản lượng phải lớn hơn 0" }]}>
            <InputNumber min={0.001} placeholder="Để trống để tự ước tính" style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="costUnit" label="Đơn vị sau nấu">
            <Select options={["ml", "lít", "g", "kg"].map(value => ({ value, label: value }))} />
          </Form.Item>
        </div>
        <Alert type={error ? "error" : missingYield || preview?.hasCostWarning ? "warning" : "info"} showIcon
          title={error || (preview
            ? [estimate, `Giá vốn mỗi mẻ ${formatVnd(preview.batchCost)}`,
              !missingYield && `${formatNumber(preview.averageUnitCost)} ₫/${values.costUnit}`].filter(Boolean).join(" · ")
            : "Để trống sản lượng nếu bạn chưa cân hoặc đo sau khi nấu.")}
          description={<>
            {missingYield && <div>Chưa có nguyên liệu quy đổi được sang {values.costUnit}. Bạn vẫn có thể lưu mẻ. Đổi đơn vị hoặc nhập sản lượng để tính giá vốn mỗi đơn vị.</div>}
            {estimate && <div>Chỉ cộng lượng nguyên liệu tính bằng {["g", "kg"].includes(values.costUnit) ? "g và kg" : "ml và lít"}, chưa trừ hao hụt khi nấu. Giá vốn gồm tất cả nguyên liệu.</div>}
            {preview?.hasCostWarning && <div>Có nguyên liệu chưa có giá vốn. Chi phí đang tạm tính.</div>}
          </>} />
        {!!productCount && (
          <Typography.Paragraph style={{ marginTop: 12 }}>
            Khi lưu, hệ thống sẽ tính lại giá vốn cho <strong>{productCount} sản phẩm</strong> và giữ nguyên giá bán.
          </Typography.Paragraph>
        )}
        <Form.Item name="note" label="Ghi chú" style={{ marginTop: 16 }}>
          <Input.TextArea rows={2} placeholder="Cách nấu, thời gian ủ…" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
