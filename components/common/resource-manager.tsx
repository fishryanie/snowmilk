"use client";

import { apiFetch } from "@/lib/api-client";

import {
  DeleteOutlined,
  CheckCircleOutlined,
  DownloadOutlined,
  EditOutlined,
  FilePdfOutlined,
  PlusOutlined,
  RightOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import {
  App,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Pagination,
  Popconfirm,
  Radio,
  Row,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useMemo, useRef, useState, type Key } from "react";
import {
  formatDate,
  formatNumber,
  formatVnd,
  formatVndInput,
  parseVndInput,
} from "@/lib/formatters";
import { useApiData } from "@/hooks/use-api-data";
import { milkSterilizationDescription } from "@/lib/expense-categories";

const { Text } = Typography;

export type ResourceField = {
  key: string;
  label: string;
  advanced?: boolean;
  mobileTag?: boolean;
  type?:
    | "text"
    | "number"
    | "money"
    | "date"
    | "select"
    | "combobox"
    | "radio"
    | "boolean"
    | "textarea"
    | "purchaseSummary";
  required?: boolean;
  options?: Array<
    string | { value: string; label: string; color?: string }
  >;
  defaultValue?: unknown;
  legacyValue?: unknown;
  mobilePriority?: number;
  formSpan?: 12 | 24;
  booleanControl?: "switch" | "checkbox";
  booleanLabel?: string;
  hiddenInTable?: boolean;
  hiddenInEditor?: boolean;
  editable?: boolean;
  missingWarningLabel?: string;
  visibleWhen?: { field: string; equals: unknown };
  disabledWhen?: { field: string; equals: unknown };
  disabledWhenPresent?: string;
  hint?: string;
  min?: number;
  precision?: number;
  step?: number;
  suffix?: string;
};

type ResourceRecord = Record<string, unknown> & { id?: string; _id?: string };

function resourceRecordKey(record: ResourceRecord): Key {
  return record.id ?? record._id ?? JSON.stringify(record);
}

function isMissingValue(value: unknown) {
  return value === undefined || value === null || value === "";
}

function matchesFieldCondition(
  condition: ResourceField["visibleWhen"] | ResourceField["disabledWhen"],
  values: Record<string, unknown>,
) {
  return !condition || values[condition.field] === condition.equals;
}

function isResourceFieldDisabled(
  field: ResourceField,
  values: Record<string, unknown>,
) {
  return (
    (Boolean(field.disabledWhen) &&
      matchesFieldCondition(field.disabledWhen, values)) ||
    (Boolean(field.disabledWhenPresent) &&
      !isMissingValue(values[field.disabledWhenPresent!]))
  );
}

function hasResourceWarning(
  record: ResourceRecord,
  fields: ResourceField[],
) {
  return (
    Boolean(record.hasCostWarning) ||
    fields.some(
      (field) =>
        Boolean(field.missingWarningLabel) &&
        isMissingValue(record[field.key]),
    )
  );
}

function renderResourceValue(
  field: ResourceField,
  value: unknown,
  record: ResourceRecord,
) {
  if (field.missingWarningLabel && isMissingValue(value)) {
    return <Tag color="warning">{field.missingWarningLabel}</Tag>;
  }
  const resolvedValue = value ?? field.legacyValue;
  if (field.type === "purchaseSummary") {
    return (
      <Space orientation="vertical" size={0}>
        <Text strong>
          {formatNumber(Number(record.totalPurchasedPackages ?? 0))}
          {record.purchaseUnit ? ` ${String(record.purchaseUnit)}` : ""}
        </Text>
        <Text type="secondary">
          {formatVnd(Number(record.totalPurchasedAmount ?? 0))}
        </Text>
      </Space>
    );
  }
  if (field.type === "money") return formatVnd(Number(value ?? 0));
  if (field.type === "number") return formatNumber(Number(value ?? 0));
  if (field.type === "date") return formatDate(value as string);
  if (field.type === "boolean") {
    return value ? <Tag color="green">Có</Tag> : <Tag>Không</Tag>;
  }
  if (
    field.type === "select" ||
    field.type === "combobox" ||
    field.type === "radio"
  ) {
    const option = field.options?.find((candidate) =>
      typeof candidate === "string"
        ? candidate === resolvedValue
        : candidate.value === resolvedValue,
    );
    if (option) {
      if (typeof option === "string") return option;
      return option.color ? (
        <Tag color={option.color}>{option.label}</Tag>
      ) : (
        option.label
      );
    }
  }
  if (field.key === "description") {
    const milkLiters = Number(record.milkLiters ?? 0);
    const milkUnitPrice = Number(record.milkUnitPrice ?? 0);
    const milkDetail = milkSterilizationDescription(
      milkLiters,
      milkUnitPrice,
    );
    if (milkDetail && resolvedValue !== milkDetail) {
      return (
        <span className="resource-description">
          <Text>{String(resolvedValue ?? "—")}</Text>
          <Text type="secondary" className="resource-description-detail">
            {milkDetail}
          </Text>
        </span>
      );
    }
  }
  if (field.key === "name" && record.hasCostWarning) {
    return (
      <Space size={[6, 4]} wrap>
        <Text strong>{String(value ?? "")}</Text>
        <Tag color="warning">Kiểm tra cost</Tag>
      </Space>
    );
  }
  return resolvedValue == null || resolvedValue === ""
    ? "—"
    : String(resolvedValue);
}

function mobileFieldPriority(field: ResourceField) {
  if (field.mobilePriority !== undefined) return field.mobilePriority;
  if (field.type === "money") return 0;
  if (field.type === "purchaseSummary") return 1;
  if (field.type === "number") return 2;
  if (field.type === "boolean") return 3;
  if (field.type === "date") return 4;
  if (
    field.type === "select" ||
    field.type === "combobox" ||
    field.type === "radio"
  ) {
    return 5;
  }
  return 6;
}

export function ResourceManager({
  resource,
  listUrl = `/api/${resource}`,
  fields,
  initialData,
  addLabel,
  deriveValues,
  fallbackLabel = "Snapshot Excel",
  onMutation,
  editorColumns = 1,
  selectionAmountField,
  selectionTitle = "Danh sách",
  selectionPdfExportUrl,
  selectionPdfFileName = "du-lieu-da-chon.pdf",
  selectionPdfLabel = "Xuất PDF",
  selectionQuantityField,
  selectionQuantityLabel = "Tổng số lượng",
  selectionQuantitySuffix = "",
  selectionModeLabel,
  canSelectRecord,
  matchesList,
  selectionActionLabel,
  selectionActionConfirmTitle,
  onSelectionAction,
  onEditorValuesChange,
}: {
  resource: string;
  listUrl?: string;
  fields: ResourceField[];
  initialData: ResourceRecord[];
  addLabel: string;
  deriveValues?: (
    values: Record<string, unknown>,
  ) => Record<string, unknown>;
  fallbackLabel?: string;
  onMutation?: () => void;
  editorColumns?: 1 | 2;
  selectionAmountField?: string;
  selectionTitle?: string;
  selectionPdfExportUrl?: string;
  selectionPdfFileName?: string;
  selectionPdfLabel?: string;
  selectionQuantityField?: string;
  selectionQuantityLabel?: string;
  selectionQuantitySuffix?: string;
  selectionModeLabel?: string;
  canSelectRecord?: (record: ResourceRecord) => boolean;
  matchesList?: (record: ResourceRecord) => boolean;
  selectionActionLabel?: string;
  selectionActionConfirmTitle?: string;
  onSelectionAction?: (
    records: ResourceRecord[],
  ) => Promise<{ records?: ResourceRecord[]; message?: string }>;
  onEditorValuesChange?: (
    changedValues: Record<string, unknown>,
    allValues: Record<string, unknown>,
  ) => Record<string, unknown> | undefined;
}) {
  const { message } = App.useApp();
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [mobilePage, setMobilePage] = useState(1);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [runningSelectionAction, setRunningSelectionAction] = useState(false);
  const saveInFlightRef = useRef(false);
  const [form] = Form.useForm();
  const url = query
    ? `${listUrl}${listUrl.includes("?") ? "&" : "?"}q=${encodeURIComponent(query)}`
    : listUrl;
  const selectionActive = selectionAmountField && (!selectionModeLabel || selectionOpen);
  const { data, loading, usingFallback, setData } = useApiData<ResourceRecord[]>(
    url,
    initialData,
  );
  const watchedValues = Form.useWatch([], form) as
    | Record<string, unknown>
    | undefined;
  const calculatedFields = fields.filter(
    (field) => field.editable === false && !field.hiddenInEditor,
  );
  const displayedValues = deriveValues
    ? deriveValues({ ...(editing ?? {}), ...(watchedValues ?? {}) })
    : { ...(editing ?? {}), ...(watchedValues ?? {}) };
  const editorFields = fields.filter(
    (field) =>
      field.editable !== false &&
      !field.hiddenInEditor &&
      matchesFieldCondition(field.visibleWhen, displayedValues),
  );
  const advancedEditorFields = editorFields.filter((field) => field.advanced);
  const tableFields = fields.filter((field) => !field.hiddenInTable);
  const displayedRecords = useMemo(
    () =>
      data.toSorted(
        (first, second) =>
          Number(hasResourceWarning(second, fields)) -
          Number(hasResourceWarning(first, fields)),
      ),
    [data, fields],
  );
  const primaryField =
    tableFields.find((field) => field.key === "name") ??
    tableFields.find((field) => field.key === "description") ??
    tableFields.find((field) => field.key === "code") ??
    tableFields[0];
  const codeField = tableFields.find((field) => field.key === "code");
  const categoryField = tableFields.find((field) => field.key === "category");
  const mobileTagField = tableFields.find((field) => field.mobileTag);
  const dateField = tableFields.find((field) => field.type === "date");
  const mobileMetricFields = tableFields
    .filter(
      (field) =>
        field.key !== primaryField?.key &&
        field.key !== codeField?.key &&
        field.key !== categoryField?.key &&
        field.key !== mobileTagField?.key &&
        field.key !== dateField?.key,
    )
    .sort(
      (first, second) =>
        mobileFieldPriority(first) - mobileFieldPriority(second),
    )
    .slice(0, 2);
  const mobilePageSize = 8;
  const safeMobilePage = Math.min(
    mobilePage,
    Math.max(1, Math.ceil(data.length / mobilePageSize)),
  );
  const mobileRecords = displayedRecords.slice(
    (safeMobilePage - 1) * mobilePageSize,
    safeMobilePage * mobilePageSize,
  );
  const displayedRecordKeys = useMemo(
    () => (canSelectRecord ? displayedRecords.filter(canSelectRecord) : displayedRecords)
      .map(resourceRecordKey),
    [canSelectRecord, displayedRecords],
  );
  const selectedRowKeySet = useMemo(
    () => new Set(selectedRowKeys),
    [selectedRowKeys],
  );
  const selectedSummary = useMemo(() => {
    if (!selectionAmountField) {
      return { count: 0, totalAmount: 0, totalQuantity: 0 };
    }

    let count = 0;
    let totalAmount = 0;
    let totalQuantity = 0;
    for (const record of data) {
      if (!selectedRowKeySet.has(resourceRecordKey(record))) continue;
      count += 1;
      totalAmount += Number(record[selectionAmountField] ?? 0);
      totalQuantity += Number(
        selectionQuantityField ? record[selectionQuantityField] ?? 0 : 0,
      );
    }
    return { count, totalAmount, totalQuantity };
  }, [
    data,
    selectedRowKeySet,
    selectionAmountField,
    selectionQuantityField,
  ]);
  const selectedDisplayedRecordCount = useMemo(() => {
    let count = 0;
    for (const key of displayedRecordKeys) {
      if (selectedRowKeySet.has(key)) count += 1;
    }
    return count;
  }, [displayedRecordKeys, selectedRowKeySet]);
  const allDisplayedRecordsSelected =
    displayedRecordKeys.length > 0 &&
    selectedDisplayedRecordCount === displayedRecordKeys.length;

  if (loading) {
    return (
      <Card className="surface-card">
        <Skeleton active title={{ width: 180 }} paragraph={{ rows: 7 }} />
      </Card>
    );
  }

  const columns: ColumnsType<ResourceRecord> = [
      ...tableFields
        .map((field) => ({
          title: field.label,
          dataIndex: field.key,
          key: field.key,
          render: (value: unknown, record: ResourceRecord) =>
            renderResourceValue(field, value, record),
        })),
      {
        title: "",
        key: "actions",
        fixed: "right",
        render: (_value, record) => (
          <Space size={4}>
            <Button
              type="text"
              icon={<EditOutlined />}
              aria-label="Sửa"
              onClick={() => openEditor(record)}
            />
            <Popconfirm
              title="Xóa bản ghi này?"
              description="Thao tác chỉ thực hiện sau khi bạn xác nhận."
              okText="Xóa"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
              onConfirm={() => removeRecord(record)}
            >
              <Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa" />
            </Popconfirm>
          </Space>
        ),
      },
    ];

  function openEditor(record?: ResourceRecord) {
    setEditing(record ?? null);
    const values = record ? { ...record } : {};
    for (const field of fields) {
      if (values[field.key] === undefined || (values[field.key] === null && field.legacyValue !== undefined)) {
        values[field.key] = record
          ? field.legacyValue
          : field.defaultValue;
      }
      if (field.type === "date" && values[field.key]) {
        values[field.key] = dayjs(values[field.key] as string);
      }
      if (field.type === "boolean" && values[field.key] === undefined) {
        values[field.key] = true;
      }
    }
    form.setFieldsValue(values);
    setModalOpen(true);
  }

  function toggleRecordSelection(key: Key, checked: boolean) {
    setSelectedRowKeys((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return Array.from(next);
    });
  }

  function toggleAllDisplayedRecords(checked: boolean) {
    setSelectedRowKeys((current) => {
      const next = new Set(current);
      for (const key of displayedRecordKeys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return Array.from(next);
    });
  }

  async function exportSelectedPdf() {
    if (!selectionPdfExportUrl || selectedSummary.count === 0) return;
    const ids = data.flatMap((record) => {
      const key = resourceRecordKey(record);
      if (!selectedRowKeySet.has(key)) return [];
      const id = record.id ?? record._id;
      return id ? [String(id)] : [];
    });
    if (ids.length === 0) {
      message.warning("Các dòng đã chọn chưa có mã để xuất PDF");
      return;
    }

    setExportingPdf(true);
    try {
      const response = await apiFetch(selectionPdfExportUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(body?.message ?? "Không thể tạo file PDF");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = selectionPdfFileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      message.success("Đã tạo hóa đơn PDF");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không thể tạo file PDF",
      );
    } finally {
      setExportingPdf(false);
    }
  }

  async function runSelectionAction() {
    if (!onSelectionAction || selectedSummary.count === 0) return;
    const selectedRecords = data.filter((record) =>
      selectedRowKeySet.has(resourceRecordKey(record)),
    );
    setRunningSelectionAction(true);
    try {
      const result = await onSelectionAction(selectedRecords);
      if (result.records?.length) {
        const updates = new Map(
          result.records.map((record) => [resourceRecordKey(record), record]),
        );
        setData((current) =>
          current.map((record) => {
            const update = updates.get(resourceRecordKey(record));
            return update ? { ...record, ...update } : record;
          }),
        );
      }
      setSelectedRowKeys([]);
      message.success(result.message ?? "Đã cập nhật các khoản đã chọn");
      onMutation?.();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không thể cập nhật dữ liệu",
      );
    } finally {
      setRunningSelectionAction(false);
    }
  }

  async function saveRecord(values: Record<string, unknown>) {
    if (saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setSaving(true);
    try {
      const editableFieldKeys = new Set(
        fields
          .filter((field) => field.editable !== false && !field.hiddenInEditor)
          .map((field) => field.key),
      );
      const payload = Object.fromEntries(
        Object.entries(values).filter(([key]) => editableFieldKeys.has(key)),
      );
      for (const field of fields) {
        if (field.type === "date" && payload[field.key]) {
          payload[field.key] = (
            payload[field.key] as { toISOString: () => string }
          ).toISOString();
        }
      }
      if (resource === "purchases" && !payload.totalAmount) {
        payload.totalAmount =
          Number(payload.packageCount ?? 0) * Number(payload.actualPackagePrice ?? 0);
      }
      const id = editing?.id ?? editing?._id;
      const response = await apiFetch(id ? `/api/${resource}/${id}` : `/api/${resource}`, {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(errorBody?.message ?? "Không thể lưu dữ liệu");
      }
      const body = (await response.json()) as {
        success: boolean;
        message: string;
        data?: ResourceRecord;
      };
      if (!body.success || !body.data) throw new Error(body.message);
      const saved = body.data;
      setData((current) => {
        if (matchesList && !matchesList(saved)) {
          return current.filter((item) => (item.id ?? item._id) !== id);
        }
        if (!id) return [saved, ...current];
        return current.map((item) => (item.id ?? item._id) === id ? { ...item, ...saved } : item);
      });
      if (id && canSelectRecord && !canSelectRecord(saved)) {
        setSelectedRowKeys((current) => current.filter((key) => key !== id));
      }
      message.success(body.message);
      setModalOpen(false);
      form.resetFields();
      onMutation?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể lưu dữ liệu");
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  }

  async function removeRecord(record: ResourceRecord) {
    const id = record.id ?? record._id;
    if (!id) return;
    try {
      const response = await apiFetch(`/api/${resource}/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(errorBody?.message ?? "Không thể xóa dữ liệu");
      }
      const body = (await response.json()) as { success: boolean; message: string };
      if (!body.success) throw new Error(body.message);
      setData((current) => current.filter((item) => (item.id ?? item._id) !== id));
      setSelectedRowKeys((current) => current.filter((key) => key !== id));
      message.success(body.message);
      onMutation?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Không thể xóa dữ liệu");
    }
  }

  function renderEditorField(field: ResourceField) {
    return (
      <Col
        key={field.key}
        xs={24}
        md={
          field.formSpan ??
          (editorColumns === 2 && field.type !== "textarea"
            ? 12
            : 24)
        }
      >
        <Form.Item
          name={field.key}
          label={field.label}
          valuePropName={
            field.type === "boolean" ? "checked" : "value"
          }
          rules={
            field.required
              ? [
                  {
                    required: true,
                    message: `Vui lòng nhập ${field.label.toLowerCase()}`,
                  },
                ]
              : undefined
          }
          extra={field.hint}
        >
          {field.type === "number" || field.type === "money" ? (
            <InputNumber
              min={field.min ?? 0}
              style={{ width: "100%" }}
              precision={
                field.precision ??
                (field.type === "money" ? 0 : undefined)
              }
              step={
                field.step ??
                (field.type === "money" ? 1_000 : undefined)
              }
              suffix={field.suffix}
              disabled={isResourceFieldDisabled(
                field,
                displayedValues,
              )}
              formatter={
                field.type === "money" ? formatVndInput : undefined
              }
              parser={
                field.type === "money" ? parseVndInput : undefined
              }
              placeholder={
                field.type === "money"
                  ? "Ví dụ: 2.200.000"
                  : undefined
              }
              inputMode={
                field.type === "money" ? "numeric" : undefined
              }
            />
          ) : field.type === "date" ? (
            <DatePicker
              format="DD/MM/YYYY"
              style={{ width: "100%" }}
              disabled={isResourceFieldDisabled(
                field,
                displayedValues,
              )}
            />
          ) : field.type === "select" ? (
            <Select
              showSearch
              optionFilterProp="label"
              options={field.options?.map((option) =>
                typeof option === "string"
                  ? { value: option, label: option }
                  : option,
              )}
              disabled={isResourceFieldDisabled(
                field,
                displayedValues,
              )}
            />
          ) : field.type === "combobox" ? (
            <AutoComplete
              allowClear
              options={field.options?.map((option) =>
                typeof option === "string"
                  ? { value: option, label: option }
                  : option,
              )}
              filterOption={(inputValue, option) =>
                String(option?.label ?? option?.value ?? "")
                  .toLocaleLowerCase("vi")
                  .includes(inputValue.toLocaleLowerCase("vi"))
              }
              disabled={isResourceFieldDisabled(
                field,
                displayedValues,
              )}
              placeholder="Chọn gợi ý hoặc nhập mục mới"
            />
          ) : field.type === "radio" ? (
            <Radio.Group
              block
              buttonStyle="solid"
              optionType="button"
              options={field.options?.map((option) =>
                typeof option === "string"
                  ? { value: option, label: option }
                  : { value: option.value, label: option.label },
              )}
              disabled={isResourceFieldDisabled(
                field,
                displayedValues,
              )}
            />
          ) : field.type === "boolean" ? (
            field.booleanControl === "checkbox" ? (
              <Checkbox>
                {field.booleanLabel ?? field.label}
              </Checkbox>
            ) : (
              <Switch />
            )
          ) : field.type === "textarea" ? (
            <Input.TextArea rows={3} />
          ) : (
            <Input
              disabled={isResourceFieldDisabled(
                field,
                displayedValues,
              )}
            />
          )}
        </Form.Item>
      </Col>
    );
  }

  return (
    <>
      <Card className="surface-card table-card">
        <div className="table-toolbar">
          <Space wrap>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Tìm kiếm…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              style={{ width: 260 }}
            />
            {usingFallback && <Tag color="blue">{fallbackLabel}</Tag>}
          </Space>
          <Space wrap>
            {selectionModeLabel ? (
              <Button
                icon={<FilePdfOutlined />}
                aria-expanded={selectionOpen}
                onClick={() => {
                  setSelectionOpen(!selectionOpen);
                  setSelectedRowKeys([]);
                }}
              >
                {selectionModeLabel}
              </Button>
            ) : null}
            <Button
              icon={<DownloadOutlined />}
              href={`/api/export/${resource}`}
              target="_blank"
            >
              Xuất Excel
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditor()}>
              {addLabel}
            </Button>
          </Space>
        </div>
        {selectionActive ? (
          <div className="resource-selection-bar">
            <div className="resource-selection-heading">
              <span className="resource-selection-icon" aria-hidden="true">
                <FilePdfOutlined />
              </span>
              <div className="resource-selection-title">
                <Text strong>{selectionTitle}</Text>
                <Text type="secondary">
                  Chọn các khoản cần đưa vào hóa đơn
                </Text>
              </div>
              <Checkbox
                className="resource-mobile-select-all"
                checked={allDisplayedRecordsSelected}
                indeterminate={
                  selectedDisplayedRecordCount > 0 &&
                  !allDisplayedRecordsSelected
                }
                disabled={displayedRecordKeys.length === 0}
                onChange={(event) =>
                  toggleAllDisplayedRecords(event.target.checked)
                }
              >
                Chọn tất cả
              </Checkbox>
            </div>
            <div className="resource-selection-controls">
              <div className="resource-selection-summary" aria-live="polite">
                <span>
                  <Text type="secondary">Đã chọn</Text>
                  <Text strong>{formatNumber(selectedSummary.count)} khoản</Text>
                </span>
                <span>
                  <Text type="secondary">Tổng hóa đơn</Text>
                  <Text strong>{formatVnd(selectedSummary.totalAmount)}</Text>
                </span>
                {selectionQuantityField ? (
                  <span>
                    <Text type="secondary">{selectionQuantityLabel}</Text>
                    <Text strong>
                      {formatNumber(selectedSummary.totalQuantity)}
                      {selectionQuantitySuffix}
                    </Text>
                  </span>
                ) : null}
              </div>
              {selectionPdfExportUrl ? (
                <Button
                  type="primary"
                  size="large"
                  icon={<FilePdfOutlined />}
                  disabled={selectedSummary.count === 0}
                  loading={exportingPdf}
                  onClick={exportSelectedPdf}
                >
                  {selectionPdfLabel}
                </Button>
              ) : null}
              {onSelectionAction && selectionActionLabel ? (
                <Popconfirm
                  title={
                    selectionActionConfirmTitle ??
                    "Xác nhận cập nhật các khoản đã chọn?"
                  }
                  okText="Xác nhận"
                  cancelText="Hủy"
                  onConfirm={runSelectionAction}
                >
                  <Button
                    size="large"
                    icon={<CheckCircleOutlined />}
                    disabled={selectedSummary.count === 0}
                    loading={runningSelectionAction}
                  >
                    {selectionActionLabel}
                  </Button>
                </Popconfirm>
              ) : null}
            </div>
          </div>
        ) : null}
        <Table
          className="resource-desktop-table"
          size="small"
          rowKey={resourceRecordKey}
          columns={columns}
          dataSource={displayedRecords}
          rowSelection={
            selectionActive
              ? {
                  selectedRowKeys,
                  onChange: setSelectedRowKeys,
                  columnWidth: 44,
                  preserveSelectedRowKeys: true,
                  getCheckboxProps: (record) => ({
                    disabled: canSelectRecord ? !canSelectRecord(record) : undefined,
                    "aria-label": `Chọn ${String(
                      primaryField
                        ? (record[primaryField.key] ?? "bản ghi")
                        : "bản ghi",
                    )}`,
                  }),
                }
              : undefined
          }
          pagination={{ defaultPageSize: 50, showSizeChanger: false }}
          scroll={{ x: "max-content" }}
          rowClassName={(record) =>
            hasResourceWarning(record, fields) ? "record-warning-row" : ""
          }
        />
        <ul className="resource-mobile-list">
          {mobileRecords.map((record) => {
            const key = resourceRecordKey(record);
            return (
              <li
                className={`resource-mobile-card ${
                  hasResourceWarning(record, fields)
                    ? "record-warning-card"
                    : ""
                }`}
                key={key}
              >
                <div className="resource-mobile-card-topline">
                  {selectionActive && (!canSelectRecord || canSelectRecord(record)) ? (
                    <Checkbox
                      className="resource-mobile-card-checkbox"
                      checked={selectedRowKeySet.has(key)}
                      aria-label={`Chọn ${String(
                        primaryField
                          ? (record[primaryField.key] ?? "bản ghi")
                          : "bản ghi",
                      )}`}
                      onChange={(event) =>
                        toggleRecordSelection(key, event.target.checked)
                      }
                    />
                  ) : null}
                  <div className="resource-mobile-card-heading">
                    <div>
                      <div className="resource-mobile-card-title">
                        {primaryField
                          ? renderResourceValue(
                              primaryField,
                              record[primaryField.key],
                              record,
                            )
                          : "Bản ghi"}
                      </div>
                      <Space size={6} wrap>
                        {mobileTagField
                          ? renderResourceValue(mobileTagField, record[mobileTagField.key], record)
                          : null}
                        {codeField && codeField.key !== primaryField?.key ? (
                          <Tag>{String(record[codeField.key] ?? "—")}</Tag>
                        ) : null}
                        {categoryField ? (
                          <Text type="secondary">
                            {String(record[categoryField.key] ?? "—")}
                          </Text>
                        ) : null}
                      </Space>
                    </div>
                    {dateField ? (
                      <Text type="secondary" className="resource-mobile-card-date">
                        {formatDate(record[dateField.key] as string)}
                      </Text>
                    ) : null}
                  </div>
                </div>
                <dl className="resource-mobile-metrics">
                  {mobileMetricFields.map((field) => (
                    <div key={field.key}>
                      <dt>{field.label}</dt>
                      <dd>
                        {renderResourceValue(
                          field,
                          record[field.key],
                          record,
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                <Button
                  type="text"
                  className="resource-mobile-edit"
                  icon={<EditOutlined />}
                  onClick={() => openEditor(record)}
                >
                  Xem và chỉnh sửa
                  <RightOutlined />
                </Button>
              </li>
            );
          })}
          {data.length === 0 ? (
            <li className="resource-mobile-empty">
              <Text type="secondary">Chưa có dữ liệu</Text>
            </li>
          ) : null}
        </ul>
        {data.length > mobilePageSize ? (
          <Pagination
            className="resource-mobile-pagination"
            current={safeMobilePage}
            pageSize={mobilePageSize}
            total={data.length}
            showLessItems
            showSizeChanger={false}
            size="small"
            align="center"
            onChange={setMobilePage}
          />
        ) : null}
      </Card>
      <Drawer
        className="resource-drawer"
        open={modalOpen}
        title={editing ? "Chỉnh sửa" : addLabel}
        placement="right"
        size="large"
        footer={
          <div className="resource-drawer-footer">
            <div>
              {editing ? (
                <Popconfirm
                  title="Xóa bản ghi này?"
                  description="Thao tác chỉ thực hiện sau khi bạn xác nhận."
                  okText="Xóa"
                  cancelText="Hủy"
                  okButtonProps={{ danger: true }}
                  onConfirm={async () => {
                    await removeRecord(editing);
                    setModalOpen(false);
                    form.resetFields();
                  }}
                >
                  <Button danger icon={<DeleteOutlined />}>
                    Xóa
                  </Button>
                </Popconfirm>
              ) : null}
            </div>
            <Space>
              <Button
                onClick={() => {
                  setModalOpen(false);
                  form.resetFields();
                }}
              >
                Hủy
              </Button>
              <Button
                type="primary"
                loading={saving}
                disabled={saving}
                onClick={() => form.submit()}
              >
                Lưu
              </Button>
            </Space>
          </div>
        }
        onClose={() => {
          setModalOpen(false);
          form.resetFields();
        }}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={saveRecord}
          onValuesChange={(changedValues, allValues) => {
            const updates = onEditorValuesChange?.(
              changedValues,
              allValues,
            );
            if (updates && Object.keys(updates).length > 0) {
              form.setFieldsValue(updates);
            }
          }}
          style={{ marginTop: 20 }}
        >
          <Row gutter={16}>
            {editorFields.filter((field) => !field.advanced).map(renderEditorField)}
          </Row>
          {advancedEditorFields.length > 0 ? (
            <details className="resource-editor-details">
              <summary>Thông tin thêm</summary>
              <Row gutter={16}>{advancedEditorFields.map(renderEditorField)}</Row>
            </details>
          ) : null}
        </Form>
        {calculatedFields.length > 0 && (
          <Card
            size="small"
            title="Thông tin tự động"
            className="calculated-card"
          >
            <Descriptions bordered size="small" column={1}>
              {calculatedFields.map((field) => {
                const value = displayedValues[field.key];
                const content =
                  field.type === "money"
                    ? formatVnd(Number(value ?? 0))
                    : field.type === "number"
                      ? formatNumber(Number(value ?? 0))
                      : field.type === "date"
                        ? formatDate(value as string)
                        : value == null || value === ""
                          ? "Tự động khi lưu"
                          : String(value);
                return (
                  <Descriptions.Item key={field.key} label={field.label}>
                    {content}
                  </Descriptions.Item>
                );
              })}
            </Descriptions>
          </Card>
        )}
      </Drawer>
    </>
  );
}
