"use client";

import { Tabs } from "antd";
import { BatchCatalog } from "./batch-catalog";
import { PageHeader } from "@/components/common/page-header";
import { ResourceManager } from "@/components/common/resource-manager";
import { workbookIngredients } from "@/lib/workbook-snapshot";

const fields = [
  { key: "code", label: "Mã hàng hóa", editable: false },
  { key: "name", label: "Tên hàng", required: true },
  {
    key: "category",
    label: "Nhóm",
    type: "select" as const,
    options: ["Nguyên liệu", "Topping", "Bao bì", "Khác"],
    required: true,
  },
  { key: "purchaseUnit", label: "Đơn vị mua" },
  {
    key: "packageQuantity",
    label: "Quy cách/gói",
    type: "number" as const,
  },
  {
    key: "costUnit",
    label: "Đơn vị cost",
    hint:
      "Có thể sửa nhầm đơn vị ml ↔ g; số lượng trong các phiếu nhập cũ sẽ được giữ nguyên và đổi nhãn đơn vị.",
  },
  {
    key: "referencePackagePrice",
    label: "Giá tham khảo",
    type: "money" as const,
  },
  {
    key: "averageUnitCost",
    label: "Giá vốn BQ/đơn vị",
    type: "money" as const,
    editable: false,
  },
  {
    key: "purchaseSummary",
    label: "Đã nhập / Tổng tiền",
    type: "purchaseSummary" as const,
    editable: false,
    hiddenInEditor: true,
  },
  {
    key: "isActive",
    label: "Kích hoạt",
    type: "boolean" as const,
  },
  {
    key: "note",
    label: "Ghi chú",
    type: "textarea" as const,
    hiddenInTable: true,
  },
];

export function GoodsPage() {
  return (
    <div className="page-wrap goods-page">
      <PageHeader
        title="Danh mục hàng hóa"
        description="Quản lý nguyên liệu, bán thành phẩm, topping, bao bì và giá vốn."
      />
      <Tabs items={[
        {
          key: "goods",
          label: "Hàng mua",
          children: (
            <ResourceManager
              resource="ingredients"
              fields={fields}
              initialData={workbookIngredients}
              addLabel="Thêm hàng hóa"
              editorColumns={2}
            />
          ),
        },
        { key: "batches", label: "Bán thành phẩm", children: <BatchCatalog /> },
      ]} />
    </div>
  );
}
