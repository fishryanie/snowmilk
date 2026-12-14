"use client";

import Link from "next/link";
import { Space } from "antd";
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
  MILK_STERILIZATION_EXPENSE_CATEGORY,
  milkSterilizationDescription,
} from "@/lib/expense-categories";
import { expenseLogUrl, expenseScopeOptions } from "@/lib/finance";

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
  if (values.category !== MILK_STERILIZATION_EXPENSE_CATEGORY) {
    return Object.hasOwn(changedValues, "category") &&
      values.description === description
      ? { description: "" }
      : {};
  }
  return {
    amount: milkLiters * milkUnitPrice,
    description,
    financeScope: "business",
  };
}

type ExpenseSelectionRecord = Record<string, unknown> & {
  id?: string;
  _id?: string;
};

function canSelectExpense(record: ExpenseSelectionRecord) {
  return record.financeScope == null || record.financeScope === "business";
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
    key: "category",
    label: "Nhóm chi phí",
    type: "combobox" as const,
    options: [...EXPENSE_CATEGORY_OPTIONS],
    disabledWhenPresent: "sourcePurchaseId",
    required: true,
  },
  {
    key: "financeScope",
    label: "Tính cho",
    type: "radio",
    options: [...expenseScopeOptions],
    defaultValue: "business",
    legacyValue: "business",
    mobileTag: true,
    disabledWhenPresent: "sourcePurchaseId",
    disabledWhen: { field: "category", equals: MILK_STERILIZATION_EXPENSE_CATEGORY },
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
  return (
    <div className="page-wrap">
      <PageHeader
        title="Chi phí bán sữa"
        description="Ghi chi phí của tiệm và cá nhân."
        actions={
          <Space wrap>
            <Link href="/finance">Xem tổng thu chi</Link>
            <FixedExpensesDrawer />
          </Space>
        }
      />
      <ResourceManager
        resource="expenses"
        listUrl={expenseLogUrl}
        fields={fields}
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
        onEditorValuesChange={(changedValues, allValues) =>
          calculateSterilizationValues(changedValues, allValues)
        }
      />
    </div>
  );
}
