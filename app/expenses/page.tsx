"use client";

import { Alert, Select, Space } from "antd";
import { useState } from "react";
import { AddSource } from "@/components/finance/add-source";
import { useApiQuery } from "@/hooks/use-api-data";
import { sourceCatalogUrl, sourceOptions, type SourceCatalog } from "@/lib/finance-sources";
import { PageHeader } from "@/components/common/page-header";
import { ResourceManager, type ResourceField } from "@/components/common/resource-manager";
import { FixedExpensesDrawer } from "@/components/expenses/fixed-expenses-drawer";
import { apiFetch } from "@/lib/api-client";
import {
  DEFAULT_LEGACY_EXPENSE_PAYMENT_STATUS,
  DEFAULT_NEW_EXPENSE_PAYMENT_STATUS,
  EXPENSE_PAYMENT_STATUS_OPTIONS,
} from "@/lib/expense-payment-status";
import {
  DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
  PURCHASE_FUNDING_SOURCE_OPTIONS,
} from "@/lib/purchase-funding";
import {
  EXPENSE_CATEGORY_OPTIONS,
  isFacilityExpenseCategory,
  MILK_STERILIZATION_EXPENSE_CATEGORY,
  milkSterilizationDescription,
} from "@/lib/expense-categories";
import { expenseLogUrl } from "@/lib/finance";

function calculateSterilizationValues(
  changedValues: Record<string, unknown>,
  values: Record<string, unknown>,
) {
  const milkLiters = Number(values.milkLiters ?? 0);
  const milkUnitPrice = Number(values.milkUnitPrice ?? 0);
  const description = milkSterilizationDescription(
    milkLiters,
    milkUnitPrice,
  );
  if (Object.hasOwn(changedValues, "category") && values.financeSourceId === "operations" &&
    isFacilityExpenseCategory(String(values.category))) {
    return { financeSourceId: "facilities" };
  }
  if (values.category !== MILK_STERILIZATION_EXPENSE_CATEGORY) {
    return Object.hasOwn(changedValues, "category") &&
      values.description === description
      ? { description: "" }
      : {};
  }
  return {
    amount: milkLiters * milkUnitPrice,
    description,
    financeSourceId: "milk-purchases",
  };
}

type ExpenseSelectionRecord = Record<string, unknown> & {
  id?: string;
  _id?: string;
};

function canSelectExpense(record: ExpenseSelectionRecord) {
  return (record.financeScope == null || record.financeScope === "business") && record.financeSourceId !== "facilities";
}

async function settleSterilizationExpenses(records: ExpenseSelectionRecord[]) {
  const invalidRecord = records.find(
    (record) =>
      record.category !== MILK_STERILIZATION_EXPENSE_CATEGORY ||
      record.paymentStatus !== "unpaid",
  );
  if (invalidRecord) {
    throw new Error(
      "Chỉ chọn các khoản Tiệt trùng sữa đang ở trạng thái Chưa thanh toán.",
    );
  }
  const ids = records.flatMap((record) => {
    const id = record.id ?? record._id;
    return id ? [String(id)] : [];
  });
  const response = await apiFetch("/api/expenses/settle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  const body = (await response.json()) as {
    success: boolean;
    message: string;
    data?: { expenses?: ExpenseSelectionRecord[] };
  };
  if (!response.ok || !body.success) throw new Error(body.message);
  return {
    records: body.data?.expenses ?? [],
    message: body.message,
  };
}

const fields: ResourceField[] = [
  {
    key: "expenseDate",
    label: "Ngày",
    type: "date" as const,
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "financeSourceId",
    label: "Nhóm chi phí",
    type: "select",
    required: true,
    mobileTag: true,
    disabledWhenPresent: "sourcePurchaseId",
    disabledWhen: { field: "category", equals: MILK_STERILIZATION_EXPENSE_CATEGORY },
  },
  {
    key: "category",
    label: "Danh mục",
    type: "combobox" as const,
    options: [...EXPENSE_CATEGORY_OPTIONS],
    defaultValue: "Khác",
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "description",
    label: "Nội dung",
    disabledWhen: {
      field: "category",
      equals: MILK_STERILIZATION_EXPENSE_CATEGORY,
    },
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "provider",
    label: "Bên tiệt trùng",
    hiddenInTable: true,
    visibleWhen: {
      field: "category",
      equals: MILK_STERILIZATION_EXPENSE_CATEGORY,
    },
    disabledWhenPresent: "sourcePurchaseId",
  },
  {
    key: "milkLiters",
    label: "Số lít sữa",
    type: "number" as const,
    min: 0.01,
    precision: 2,
    step: 0.5,
    suffix: "lít",
    visibleWhen: {
      field: "category",
      equals: MILK_STERILIZATION_EXPENSE_CATEGORY,
    },
    hiddenInTable: true,
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "milkUnitPrice",
    label: "Giá mỗi lít sữa",
    type: "money" as const,
    min: 1,
    visibleWhen: {
      field: "category",
      equals: MILK_STERILIZATION_EXPENSE_CATEGORY,
    },
    hiddenInTable: true,
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "amount",
    label: "Tổng tiền",
    type: "money" as const,
    disabledWhen: {
      field: "category",
      equals: MILK_STERILIZATION_EXPENSE_CATEGORY,
    },
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "paidAt",
    label: "Ngày thanh toán",
    type: "date" as const,
    advanced: true,
    hiddenInTable: true,
    visibleWhen: { field: "paymentStatus", equals: "paid" },
    disabledWhenPresent: "paymentId",
  },
  {
    key: "paymentStatus",
    label: "Thanh toán",
    type: "radio" as const,
    options: EXPENSE_PAYMENT_STATUS_OPTIONS,
    defaultValue: DEFAULT_NEW_EXPENSE_PAYMENT_STATUS,
    legacyValue: DEFAULT_LEGACY_EXPENSE_PAYMENT_STATUS,
    mobilePriority: 1,
    required: true,
  },
  {
    key: "fundingSource",
    label: "Nguồn tiền",
    type: "select" as const,
    options: PURCHASE_FUNDING_SOURCE_OPTIONS,
    defaultValue: "sales_revenue",
    legacyValue: DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
    advanced: true,
    hiddenInTable: true,
  },
  {
    key: "note",
    label: "Ghi chú",
    type: "textarea" as const,
    formSpan: 12 as const,
    advanced: true,
    hiddenInTable: true,
  },
];

export default function ExpensesPage() {
  const catalog = useApiQuery<SourceCatalog>(sourceCatalogUrl);
  const [selected, setSelected] = useState<string>();
  const options = sourceOptions(catalog.data?.sources ?? [], "expense");
  const expenseFields = fields.map((field) => field.key === "financeSourceId"
    ? { ...field, options, defaultValue: selected ?? "operations" } : field);
  return (
    <div className="page-wrap">
      <PageHeader
        title="Sổ chi phí"
        description="Ghi chi phí theo nhóm. Phiếu nhập hàng và mua thiết bị đã được tự động tính vào tổng chi phí."
        actions={
          <Space wrap>
            <Select aria-label="Lọc nhóm chi phí" allowClear placeholder="Tất cả nhóm chi"
              style={{ minWidth: 180 }} options={options} value={selected} onChange={setSelected} />
            {catalog.data?.canManage ? (
              <>
                <AddSource direction="expense" onCreated={(source) => setSelected(source.id)} />
                <FixedExpensesDrawer />
              </>
            ) : null}
          </Space>
        }
      />
      {catalog.error ? <Alert type="error" showIcon title="Không tải được nhóm chi phí." /> : null}
      {catalog.data ? (
        <ResourceManager
          key={selected ?? "all"}
          resource="expenses"
          listUrl={selected ? expenseLogUrl + "&source=" + encodeURIComponent(selected) : expenseLogUrl}
          fields={expenseFields}
          matchesList={(record) => !selected || record.financeSourceId === selected}
          initialData={[]}
          fallbackLabel="Không tải được chi phí"
          addLabel="Thêm chi phí"
          editorColumns={2}
          selectionAmountField="amount"
          selectionModeLabel="Hóa đơn"
          selectionTitle="Hóa đơn chi phí"
          canSelectRecord={canSelectExpense}
          selectionPdfExportUrl="/api/export/expenses/pdf"
          selectionPdfFileName="hoa-don-chi-phi.pdf"
          selectionPdfLabel="Tạo hóa đơn PDF"
          selectionQuantityField="milkLiters"
          selectionQuantityLabel="Tổng sữa"
          selectionQuantitySuffix=" lít"
          selectionActionLabel="Đánh dấu đã thanh toán"
          selectionActionConfirmTitle="Xác nhận đã thanh toán toàn bộ các khoản tiệt trùng được chọn?"
          onSelectionAction={settleSterilizationExpenses}
          onEditorValuesChange={calculateSterilizationValues}
        />
      ) : null}
    </div>
  );
}
