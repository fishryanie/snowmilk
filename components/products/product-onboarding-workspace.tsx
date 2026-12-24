"use client";

import { onlineFields, onlineStatus, type OnlineFields } from "@/lib/product-catalog";
import { OnlineProductFields, availabilityOptions } from "@/components/storefront/product-editor";
import { BatchCatalog } from "@/components/ingredients/batch-catalog";
import { ProductGroups } from "./product-groups";
import { BatchEditor } from "@/components/ingredients/batch-editor";
import { BATCH_CATEGORY } from "@/lib/ingredient-code";
import { apiFetch } from "@/lib/api-client";

import {
  BarChartOutlined,
  CoffeeOutlined,
  FilePdfOutlined,
  FilterOutlined,
  InfoCircleOutlined,
  MinusCircleOutlined,
  PlusOutlined,
  SearchOutlined,
  ShoppingOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  App,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { RouteSkeleton } from "@/components/common/route-skeleton";
import { useApiData } from "@/hooks/use-api-data";
import { calculateIngredientCostWithUnits, productCostRates, productProfit } from "@/lib/calculations/costing";
import {
  calculateInlinePackagingUnitCost,
  calculateOnboardingProductCost,
} from "@/lib/calculations/product-onboarding";
import { calculateWeightedProductProfitEstimate } from "@/lib/calculations/product-profit-estimate";
import type { ToppingRankingReport } from "@/lib/calculations/topping-ranking";
import { compatibleUnitOptions } from "@/lib/calculations/units";
import {
  formatGrossMargin,
  grossMarginBand,
  formatNumber,
  formatVnd,
  formatVndInput,
  parseVndInput,
} from "@/lib/formatters";
import { normalizeProductGroupName } from "@/lib/product-groups";
import {
  workbookIngredients,
  workbookProducts,
} from "@/lib/workbook-snapshot";

import { ProductCatalogTable } from "./product-catalog-table";

const { Text } = Typography;

type IngredientOption = {
  id?: string;
  _id?: string;
  code: string;
  name: string;
  category?: string;
  purchaseUnit?: string;
  packageQuantity?: number;
  costUnit?: string;
  averageUnitCost?: number;
  hasCostWarning?: boolean;
  yieldEstimated?: boolean;
  yieldQuantity?: number | null;
  isActive?: boolean;
};

type PackagingSnapshot = {
  ingredientId?: string;
  ingredientCode?: string;
  ingredientName: string;
  quantity: number;
  costUnit?: string;
  unitCost: number;
  amount: number;
};

type ProductIngredientSnapshot = {
  ingredientId?: string;
  ingredientCode?: string;
  itemName?: string;
  quantity: number;
  unit: string;
  costUnit?: string;
  unitCost: number;
  amount: number;
};

export type ProductRecord = Partial<OnlineFields> & {
  revision?: number;
  id?: string;
  _id?: string;
  code: string;
  name: string;
  groupName?: string;
  productMode?: "legacy" | "recipe" | "composed";
  recipeCode?: string;
  recipeName?: string;
  toppingName?: string;
  ingredientItems?: ProductIngredientSnapshot[];
  sizeName?: string;
  sellingPrice: number;
  milkCost?: number;
  toppingCost?: number;
  packagingCost?: number;
  variableCost?: number;
  fullCost?: number;
  packagingItems?: PackagingSnapshot[];
  costEstimateNote?: string;
  hasCostWarning?: boolean;
  isActive: boolean;
  note?: string;
};

type ProductOnboardingData = {
  products: ProductRecord[];
  groups: string[];
  ingredients: IngredientOption[];
  toppingRanking: ToppingRankingReport;
};

type ProductIngredientLineForm = {
  ingredientId?: string;
  quantity?: number;
  unit?: string;
};

type PackagingLineForm = {
  source: "existing" | "new";
  ingredientId?: string;
  name?: string;
  purchaseUnit?: string;
  packageQuantity?: number;
  costUnit?: string;
  packagePrice?: number;
  packageCount?: number;
  supplier?: string;
  openingPackagePrice?: number;
  openingPackageCount?: number;
  openingSupplier?: string;
  quantity?: number;
};

type ProductForm = {
  online: OnlineFields;
  unlimitedToppings: boolean;
  deferCost?: boolean;
  costEstimateNote?: string;
  name: string;
  groupName: string;
  sellingPrice: number;
  ingredientItems: ProductIngredientLineForm[];
  packagingItems: PackagingLineForm[];
  isActive: boolean;
  note?: string;
};

type QuickRawIngredientForm = {
  name: string;
  purchaseUnit: string;
  packageQuantity: number;
  costUnit: string;
  packageCount: number;
  totalAmount: number;
  supplier?: string;
  note?: string;
};

function recordId(record: { id?: string; _id?: string }) {
  return record.id ?? String(record._id ?? "");
}

function purchaseUnitName(purchaseUnit?: string) {
  return String(purchaseUnit ?? "").trim().toLocaleLowerCase("vi") || "đơn vị mua";
}

function preferredInputUnit(costUnit?: string) {
  const normalized = String(costUnit ?? "").trim().toLocaleLowerCase("vi");
  if (["kg", "kilogram", "g", "gram"].includes(normalized)) return "g";
  if (["l", "lit", "liter", "litre", "lít", "ml"].includes(normalized)) {
    return "ml";
  }
  return costUnit || "g";
}

const fallbackData: ProductOnboardingData = {
  products: workbookProducts as ProductRecord[],
  groups: [],
  ingredients: workbookIngredients as IngredientOption[],
  toppingRanking: {
    asOfDate: "",
    updatedAt: "",
    totalKg: 0,
    purchaseCount: 0,
    excludedPurchaseCount: 0,
    excludedUnits: [],
    ranking: [],
  },
};

type CatalogFilters = {
  query: string;
  group?: string;
  category?: string;
  status?: string;
  view: "all" | "legacy" | "warning";
};

const initialFilters: CatalogFilters = { query: "", view: "all" };

function searchText(value: string) {
  return value.trim().toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

function RecipeHeading({ packaging = false, amount, onAdd }: {
  packaging?: boolean;
  amount: number;
  onAdd: () => void;
}) {
  const action = packaging ? "bao bì" : "thành phần";
  return (
    <>
      <div className="recipe-heading">
        <h3>
          {packaging ? <ShoppingOutlined aria-hidden /> : <CoffeeOutlined aria-hidden />}
          {packaging ? "Bao bì" : "Thành phần công thức"}
        </h3>
        <span>Tổng {formatVnd(amount)}</span>
        <Button type="link" size="small" aria-label={`Thêm ${action}`} icon={<PlusOutlined />} onClick={onAdd}>
          <span>Thêm<span className="recipe-add-label"> {action}</span></span>
        </Button>
      </div>
      <div className="recipe-columns" aria-hidden>
        <span>{packaging ? "Tên bao bì" : "Tên thành phần"}</span>
        <span>{packaging ? "Số lượng" : "Lượng dùng"}</span>
        <span>Đơn vị</span>
        <span>Thành tiền</span>
      </div>
    </>
  );
}

export function ProductOnboardingWorkspace() {
  const { message } = App.useApp();
  const [form] = Form.useForm<ProductForm>();
  const [rawIngredientForm] = Form.useForm<QuickRawIngredientForm>();
  const [uploading, setUploading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(initialFilters);
  const { query, group: groupFilter, category: categoryFilter, status: statusFilter, view } = filters;
  function updateFilters(next: Partial<CatalogFilters>) {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  }
  const [managementTab, setManagementTab] = useState("products");
  const [editorTab, setEditorTab] = useState("recipe");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [duplicatingFrom, setDuplicatingFrom] =
    useState<ProductRecord | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ingredientCreatorOpen, setIngredientCreatorOpen] =
    useState(false);
  const [openIngredientSelectIndex, setOpenIngredientSelectIndex] = useState<
    number | null
  >(null);
  const [batchTarget, setBatchTarget] = useState<number | null>(null);
  const [savingIngredient, setSavingIngredient] = useState(false);
  const ingredientTargetIndexRef = useRef<number | null>(null);
  const { data, loading, usingFallback, setData } =
    useApiData<ProductOnboardingData>("/api/product-onboarding", fallbackData);
  const values = Form.useWatch([], form);
  const ingredientsById = useMemo(
    () =>
      new Map(
        data.ingredients.map((ingredient) => [recordId(ingredient), ingredient]),
      ),
    [data.ingredients],
  );
  const componentOptions = useMemo(
    () =>
      data.ingredients.filter(
        (ingredient) =>
          ingredient.category !== "Bao bì" && ingredient.isActive,
      ),
    [data.ingredients],
  );
  const packagingOptions = useMemo(
    () =>
      data.ingredients.filter(
        (ingredient) => ingredient.category === "Bao bì" && ingredient.isActive,
      ),
    [data.ingredients],
  );
  const groupOptions = useMemo(
    () => {
      const groupNames = new Set(
        data.groups.map((groupName) => normalizeProductGroupName(groupName)),
      );
      for (const product of data.products) {
        groupNames.add(normalizeProductGroupName(product.groupName));
      }
      return Array.from(groupNames)
        .toSorted((left, right) => left.localeCompare(right, "vi"))
        .map((groupName) => ({ label: groupName, value: groupName }));
    },
    [data.groups, data.products],
  );

  const categoryOptions = useMemo(() => {
    const categories = new Set(data.products.map((product) =>
      product.category || normalizeProductGroupName(product.groupName)));
    return [...categories].sort((a, b) => a.localeCompare(b, "vi"))
      .map((value) => ({ label: value, value }));
  }, [data.products]);

  const preview = useMemo(() => {
    const ingredientAmounts: number[] = [];
    let milkCost = 0;
    let toppingCost = 0;
    let costError = "";
    let missingBatchCost = false;
    let estimatedBatch = false;
    let unknownYield = false;
    try {
      for (const [index, line] of (values?.ingredientItems ?? []).entries()) {
        const id = line.ingredientId;
        if (!id || !line.unit) continue;
        const quantity = Number(line.quantity ?? 0);
        const ingredient = ingredientsById.get(id);
        if (!ingredient?.costUnit) continue;
        if (ingredient.hasCostWarning) missingBatchCost = true;
        if (ingredient.yieldEstimated) {
          if (ingredient.yieldQuantity) estimatedBatch = true;
          else unknownYield = true;
        }
        const amount = calculateIngredientCostWithUnits({
          quantity,
          quantityUnit: line.unit,
          unitCost: Number(ingredient.averageUnitCost ?? 0),
          costUnit: ingredient.costUnit,
        });
        ingredientAmounts[index] = amount;
        if (ingredient.category === "Topping") toppingCost += amount;
        else milkCost += amount;
      }
    } catch (error) {
      costError = error instanceof Error ? error.message : "Không thể tính giá vốn";
    }

    const packagingAmounts = (values?.packagingItems ?? []).map(
      (line) => {
        const quantity = Number(line.quantity ?? 0);
        if (line.source === "new") {
          return (
            quantity *
              calculateInlinePackagingUnitCost({
                packageQuantity: Number(line.packageQuantity ?? 0),
                packagePrice: Number(line.packagePrice ?? 0),
              })
          );
        }
        const ingredient = ingredientsById.get(String(line.ingredientId ?? ""));
        const savedUnitCost = Number(ingredient?.averageUnitCost ?? 0);
        const unitCost =
          savedUnitCost > 0
            ? savedUnitCost
            : calculateInlinePackagingUnitCost({
                packageQuantity: Number(ingredient?.packageQuantity ?? 0),
                packagePrice: Number(line.openingPackagePrice ?? 0),
              });
        return quantity * unitCost;
      },
    );
    const packagingCost = packagingAmounts.reduce((total, amount) => total + amount, 0);
    return {
      ingredientAmounts,
      packagingAmounts,
      milkCost,
      toppingCost,
      packagingCost,
      costError,
      missingBatchCost,
      estimatedBatch,
      unknownYield,
      allocatedFixedCost: productCostRates.allocatedFixedCost,
      ...calculateOnboardingProductCost({
        milkCost,
        toppingCost,
        packagingCost,
        ...productCostRates,
      }),
    };
  }, [ingredientsById, values]);

  const normalizedQuery = searchText(query);
  const filteredProducts = useMemo(
    () =>
      data.products.filter((product) => {
        if (statusFilter && onlineStatus(product) !== statusFilter) return false;
        if (categoryFilter && (product.category || normalizeProductGroupName(product.groupName)) !== categoryFilter) return false;
        if (
          groupFilter &&
          normalizeProductGroupName(product.groupName) !== groupFilter
        ) {
          return false;
        }
        return normalizedQuery
          ? [
              product.code,
              product.name,
              normalizeProductGroupName(product.groupName),
              product.category,
              product.toppingName,
              product.sizeName,
              ...(product.ingredientItems ?? []).map(
                (item) => item.itemName,
              ),
            ].some((value) =>
              searchText(value ?? "").includes(normalizedQuery),
            )
          : true;
      }),
    [data.products, groupFilter, normalizedQuery, statusFilter, categoryFilter],
  );
  const views = useMemo(() => ({
    all: filteredProducts,
    legacy: filteredProducts.filter((product) => product.productMode !== "composed"),
    warning: filteredProducts.filter((product) => product.hasCostWarning),
  }), [filteredProducts]);
  const visibleProducts = views[view];
  const filterCount = [groupFilter, categoryFilter, statusFilter].filter(Boolean).length;
  const hasFilters = Boolean(query || filterCount || view !== "all");
  function resetFilters() {
    setFilters(initialFilters);
    setPage(1);
  }
  const profitEstimate = useMemo(
    () =>
      calculateWeightedProductProfitEstimate({
        products: data.products,
        toppingRanking: data.toppingRanking.ranking,
      }),
    [
      data.products,
      data.toppingRanking.ranking,
    ],
  );

  function openEditor(
    product?: ProductRecord,
    mode: "edit" | "duplicate" = "edit",
  ) {
    const isDuplicate = mode === "duplicate";
    const online = onlineFields(product);
    if (isDuplicate) online.status = "hidden";
    setEditing(isDuplicate ? null : product ?? null);
    setDuplicatingFrom(isDuplicate ? product ?? null : null);
    const savedIngredientItems = (product?.ingredientItems ?? []).map((item) => ({
      ingredientId: item.ingredientId,
      quantity: item.quantity,
      unit: item.unit,
    }));
    form.setFieldsValue(
      product
        ? {
            online: { ...online, maxToppings: online.maxToppings ?? 1 },
            unlimitedToppings: online.maxToppings === null,
            deferCost: product.productMode !== "composed",
            name: product.name,
            groupName: normalizeProductGroupName(product.groupName),
            sellingPrice: product.sellingPrice,
            ingredientItems: savedIngredientItems.length
              ? savedIngredientItems
              : [{ quantity: 1, unit: "g" }],
            packagingItems: product.packagingItems?.length
              ? product.packagingItems.map((item) => ({
                  source: "existing" as const,
                  ingredientId: String(item.ingredientId ?? ""),
                  quantity: item.quantity,
                  openingPackageCount: 1,
                }))
              : [
                  {
                    source: "existing",
                    quantity: 1,
                    openingPackageCount: 1,
                  },
                ],
            isActive: product.isActive !== false,
            note: product.note,
            costEstimateNote: product.costEstimateNote,
          }
        : {
            online,
            unlimitedToppings: false,
            deferCost: false,
            groupName: groupFilter,
            ingredientItems: [{ quantity: 1, unit: "g" }],
            packagingItems: [
              { source: "existing", quantity: 1, openingPackageCount: 1 },
            ],
            isActive: true,
          },
    );
    setEditorTab("recipe");
    setOpenIngredientSelectIndex(null);
    setDrawerOpen(true);
  }

  function closeEditor() {
    setDrawerOpen(false);
    setEditing(null);
    setDuplicatingFrom(null);
    form.resetFields();
  }

  async function refreshData() {
    const response = await apiFetch("/api/product-onboarding", { cache: "no-store" });
    if (!response.ok) {
      const errorBody = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new Error(
        errorBody?.message || `Không thể tải dữ liệu (${response.status})`,
      );
    }
    const body = (await response.json()) as {
      success: boolean;
      message: string;
      data?: ProductOnboardingData;
    };
    if (!body.success || !body.data) throw new Error(body.message);
    setData(body.data);
    return body.data;
  }

  function openIngredientCreator(targetIndex: number) {
    rawIngredientForm.resetFields();
    rawIngredientForm.setFieldsValue({
      packageQuantity: 1,
      packageCount: 1,
    });
    ingredientTargetIndexRef.current = targetIndex;
    setIngredientCreatorOpen(true);
  }

  function closeIngredientCreator() {
    setIngredientCreatorOpen(false);
    ingredientTargetIndexRef.current = null;
    rawIngredientForm.resetFields();
  }

  function selectCreatedIngredient(
    ingredientId: string,
    quantity: number,
    unit: string,
  ) {
    const targetIndex = ingredientTargetIndexRef.current;
    if (targetIndex === null) return;
    const currentItems = (form.getFieldValue("ingredientItems") ??
      []) as ProductIngredientLineForm[];
    const nextItems = [...currentItems];
    nextItems[targetIndex] = { ingredientId, quantity, unit };
    form.setFieldValue("ingredientItems", nextItems);
  }

  async function saveRawIngredient(rawValues: QuickRawIngredientForm) {
    setSavingIngredient(true);
    try {
      const response = await apiFetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "new",
          purchaseDate: new Date().toISOString(),
          itemName: rawValues.name,
          category: "Nguyên liệu",
          purchaseUnit: rawValues.purchaseUnit,
          packageQuantity: rawValues.packageQuantity,
          costUnit: rawValues.costUnit,
          packageCount: rawValues.packageCount,
          totalAmount: rawValues.totalAmount,
          supplier: rawValues.supplier ?? "",
          note: rawValues.note ?? "Tạo nhanh khi thêm sản phẩm",
          saveToCatalog: true,
        }),
      });
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(
          errorBody?.message || `Không thể tạo nguyên liệu (${response.status})`,
        );
      }
      const body = (await response.json()) as {
        success?: boolean;
        message?: string;
        data?: { ingredientId?: string };
      };
      const ingredientId = String(body.data?.ingredientId ?? "");
      if (!body.success || !ingredientId) {
        throw new Error(body.message || "Không thể tạo nguyên liệu");
      }
      const refreshed = await refreshData();
      const createdIngredient = refreshed.ingredients.find(
        (ingredient) => recordId(ingredient) === ingredientId,
      );
      selectCreatedIngredient(
        ingredientId,
        1,
        preferredInputUnit(createdIngredient?.costUnit || rawValues.costUnit),
      );
      message.success(`Đã tạo và chọn nguyên liệu “${rawValues.name}”`);
      closeIngredientCreator();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không thể tạo nguyên liệu",
      );
    } finally {
      setSavingIngredient(false);
    }
  }

  async function exportProductsPdf() {
    if (visibleProducts.length === 0) {
      message.warning("Không có sản phẩm để xuất PDF");
      return;
    }
    setExportingPdf(true);
    try {
      const response = await apiFetch("/api/export/products/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: visibleProducts.map((product) => ({
            code: product.code,
            name: product.name,
            groupName: normalizeProductGroupName(product.groupName),
            productMode: product.productMode,
            recipeCode: product.recipeCode,
            recipeName: product.costEstimateNote ? "Giá vốn tạm tính" : product.recipeName,
            sellingPrice: Number(product.sellingPrice ?? 0),
            fullCost: product.fullCost,
          })),
        }),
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
      link.download = "danh-sach-san-pham.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      message.success(`Đã tải PDF ${formatNumber(visibleProducts.length)} sản phẩm`);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không thể tạo file PDF",
      );
    } finally {
      setExportingPdf(false);
    }
  }

  async function saveProduct(formValues: ProductForm) {
    if (saving || uploading) return;
    setSaving(true);
    try {
      const packagingItems = formValues.deferCost ? [] : formValues.packagingItems.map((item) =>
        item.source === "new"
          ? {
              source: "new" as const,
              name: item.name,
              purchaseUnit: item.purchaseUnit,
              packageQuantity: item.packageQuantity,
              costUnit: item.costUnit,
              packagePrice: item.packagePrice,
              packageCount: item.packageCount ?? 1,
              supplier: item.supplier ?? "",
              quantity: item.quantity,
            }
          : (() => {
              const ingredient = ingredientsById.get(
                String(item.ingredientId ?? ""),
              );
              const needsOpeningPurchase =
                Number(ingredient?.averageUnitCost ?? 0) <= 0;
              return {
                source: "existing" as const,
                ingredientId: item.ingredientId,
                quantity: item.quantity,
                openingPurchase: needsOpeningPurchase
                  ? {
                      packagePrice: item.openingPackagePrice,
                      packageCount: item.openingPackageCount ?? 1,
                      supplier: item.openingSupplier ?? "",
                    }
                  : undefined,
              };
            })(),
      );
      const id = editing ? recordId(editing) : "";
      const response = await apiFetch(
        id ? `/api/product-onboarding/${id}` : "/api/product-onboarding",
        {
          method: id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedRevision: editing ? editing.revision ?? 0 : undefined,
            online: {
              ...formValues.online,
              category: formValues.online.category ?? "",
              maxToppings: formValues.unlimitedToppings ? null : formValues.online.maxToppings,
            },
            deferCost: formValues.deferCost,
            name: formValues.name,
            groupName: formValues.groupName,
            sellingPrice: formValues.sellingPrice,
            ingredientItems: formValues.deferCost ? [] : formValues.ingredientItems,
            packagingItems,
            isActive: formValues.isActive,
            note: formValues.note ?? "",
            costEstimateNote: formValues.costEstimateNote,
          }),
        },
      );
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(
          errorBody?.message || `Không thể lưu sản phẩm (${response.status})`,
        );
      }
      const body = (await response.json()) as {
        success: boolean;
        message: string;
      };
      if (!body.success) throw new Error(body.message);
      await refreshData();
      message.success(body.message);
      closeEditor();
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không thể lưu sản phẩm",
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeProduct(product: ProductRecord) {
    const id = recordId(product);
    if (!id) return;
    try {
      const response = await apiFetch(`/api/products/${id}?revision=${product.revision ?? 0}`, { method: "DELETE" });
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(
          errorBody?.message || `Không thể xóa sản phẩm (${response.status})`,
        );
      }
      const body = (await response.json()) as { success: boolean; message: string };
      if (!body.success) throw new Error(body.message);
      setData((current) => ({
        ...current,
        products: current.products.filter((item) => recordId(item) !== id),
      }));
      message.success(body.message);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không thể xóa sản phẩm",
      );
    }
  }

  if (loading) return <RouteSkeleton />;

  const { profit, margin } = productProfit({
    sellingPrice: values?.sellingPrice ?? 0,
    fullCost: preview.costError || values?.sellingPrice == null || !preview.fullCost ? null : preview.fullCost,
    productMode: "composed",
  });
  const band = grossMarginBand(margin);
  const recipePanel = (
    <>
      {editing?.productMode !== "composed" && (
        <Form.Item name="deferCost" valuePropName="checked">
          <Checkbox>Thiết lập công thức sau (giữ giá vốn hiện tại)</Checkbox>
        </Form.Item>
      )}
      {!values?.deferCost && (
        <>
          <section className="product-onboarding-section" aria-label="Thành phần công thức">
            <Form.List
              name="ingredientItems"
              rules={[
                {
                  validator: async (_, items) => {
                    if (!items?.length) {
                      throw new Error("Sản phẩm cần ít nhất một thành phần");
                    }
                  },
                },
              ]}
            >
              {(fields, { add, remove }, { errors }) => (
                <div className="recipe-lines">
                  <RecipeHeading
                    amount={preview.milkCost + preview.toppingCost} onAdd={() => add({ quantity: 1, unit: "g" })} />
                  {fields.map((field) => {
                    const line = values?.ingredientItems?.[field.name];
                    const selectedIngredient = ingredientsById.get(line?.ingredientId ?? "");
                    const sourceUnit = selectedIngredient?.costUnit || "g";
                    return (
                      <div className="product-recipe-row" key={field.key}>
                        <Form.Item
                          name={[field.name, "ingredientId"]}
                          rules={[{ required: true, message: "Chọn thành phần" }]}
                        >
                          <Select
                            showSearch
                            open={openIngredientSelectIndex === field.name}
                            onOpenChange={(open) =>
                              setOpenIngredientSelectIndex(open ? field.name : null)
                            }
                            optionFilterProp="label"
                            aria-label="Thành phần"
                            labelRender={({ label }) => selectedIngredient?.name ?? label}
                            placeholder="Chọn thành phần"
                            options={componentOptions.map((ingredient) => ({
                              value: recordId(ingredient),
                              label: ingredient.yieldEstimated && !ingredient.yieldQuantity
                                ? `${ingredient.name} · ${ingredient.code} · Chưa rõ sản lượng`
                                : `${ingredient.name} · ${ingredient.code} · ${formatNumber(ingredient.averageUnitCost)} ₫/${ingredient.costUnit || "đơn vị"}${ingredient.category === BATCH_CATEGORY ? " · Bán thành phẩm" : ""}${ingredient.yieldEstimated ? " (ước tính)" : ""}`,
                            }))}
                            popupRender={(menu) => (
                              <>
                                {menu}
                                <div
                                  className="product-ingredient-select-footer"
                                  onMouseDown={(event) => event.preventDefault()}
                                >
                                  <Button
                                    type="text"
                                    block
                                    icon={<PlusOutlined />}
                                    onClick={() => {
                                      setOpenIngredientSelectIndex(null);
                                      openIngredientCreator(field.name);
                                    }}
                                  >
                                    Thêm nguyên liệu
                                  </Button>
                                  <Button
                                    type="text"
                                    block
                                    icon={<PlusOutlined />}
                                    onClick={() => {
                                      setOpenIngredientSelectIndex(null);
                                      setBatchTarget(field.name);
                                    }}
                                  >
                                    Thêm bán thành phẩm
                                  </Button>
                                </div>
                              </>
                            )}
                            onChange={(selectedValue: string) => {
                              const unit = ingredientsById.get(selectedValue)?.costUnit || "g";
                              form.setFieldValue(
                                ["ingredientItems", field.name, "unit"],
                                preferredInputUnit(unit),
                              );
                            }}
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, "quantity"]}
                          rules={[{ required: true, message: "Nhập lượng dùng" }]}
                        >
                          <InputNumber min={0.001} aria-label="Lượng dùng mỗi phần" placeholder="Lượng" style={{ width: "100%" }} />
                        </Form.Item>
                        <Form.Item name={[field.name, "unit"]}>
                          <Select
                            aria-label="Đơn vị thành phần"
                            placeholder="Đơn vị"
                            options={compatibleUnitOptions(sourceUnit)}
                          />
                        </Form.Item>
                        <span className="recipe-line-cost">{preview.ingredientAmounts[field.name] == null ? "—" : formatVnd(preview.ingredientAmounts[field.name])}</span>
                        <Button
                          type="text"
                          danger
                          disabled={fields.length === 1}
                          icon={<MinusCircleOutlined />}
                          aria-label="Xóa thành phần"
                          onClick={() => remove(field.name)}
                        />
                      </div>
                    );
                  })}
                  <Form.ErrorList errors={errors} />
                  {preview.estimatedBatch && !preview.unknownYield && (
                    <div className="recipe-yield-note">
                      <InfoCircleOutlined aria-hidden />
                      Giá vốn dùng sản lượng ước tính, chưa trừ hao hụt khi nấu.
                    </div>
                  )}
                </div>
              )}
            </Form.List>
          </section>

          <section className="product-onboarding-section recipe-packaging" aria-label="Bao bì">
            <Form.List name="packagingItems">
              {(fields, { add, remove }) => (
                <div className="recipe-lines">
                  <RecipeHeading packaging amount={preview.packagingCost}
                    onAdd={() => add({ source: "existing", quantity: 1, openingPackageCount: 1 })} />
                  {fields.map((field) => {
                    const line = values?.packagingItems?.[field.name];
                    const ingredient = ingredientsById.get(
                      String(line?.ingredientId ?? ""),
                    );
                    const needsOpeningPurchase =
                      line?.source === "existing" &&
                      Boolean(ingredient) &&
                      Number(ingredient?.averageUnitCost ?? 0) <= 0;
                    return (
                      <div className="product-packaging-row-group" key={field.key}>
                        <Form.Item name={[field.name, "source"]} hidden>
                          <Input />
                        </Form.Item>
                        {line?.source === "new" ? (
                          <Card
                            size="small"
                            title="Tạo và nhập kho bao bì mới"
                            extra={
                              <Space size={4}>
                                <Button
                                  type="link"
                                  size="small"
                                  onClick={() =>
                                    form.setFieldValue(
                                      ["packagingItems", field.name],
                                      {
                                        source: "existing",
                                        quantity: Number(line?.quantity ?? 1),
                                        openingPackageCount: 1,
                                      },
                                    )
                                  }
                                >
                                  Chọn có sẵn
                                </Button>
                                {fields.length > 1 ? (
                                  <Button
                                    type="text"
                                    danger
                                    icon={<MinusCircleOutlined />}
                                    aria-label="Xóa bao bì"
                                    onClick={() => remove(field.name)}
                                  />
                                ) : null}
                              </Space>
                            }
                            className="product-packaging-card"
                          >
                            <div className="product-packaging-grid">
                              <Form.Item
                                name={[field.name, "name"]}
                                label="Tên bao bì"
                                rules={[{ required: true, message: "Nhập tên bao bì" }]}
                              >
                                <Input placeholder="Ví dụ: Ly nhựa 500 ml" />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "purchaseUnit"]}
                                label="Mua theo"
                                rules={[{ required: true, message: "Nhập cách mua" }]}
                              >
                                <Input placeholder="Ví dụ: lốc, thùng" />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "packageQuantity"]}
                                label="Số cái trong 1 lốc/thùng"
                                rules={[{ required: true, message: "Nhập số lượng" }]}
                              >
                                <InputNumber min={1} style={{ width: "100%" }} />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "costUnit"]}
                                label="Đơn vị dùng"
                                rules={[{ required: true, message: "Nhập đơn vị" }]}
                              >
                                <Input placeholder="Ví dụ: cái" />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "packagePrice"]}
                                label="Giá 1 lốc/thùng"
                                rules={[{ required: true, message: "Nhập giá mua" }]}
                              >
                                <InputNumber
                                  min={1}
                                  formatter={formatVndInput}
                                  parser={parseVndInput}
                                  style={{ width: "100%" }}
                                />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "packageCount"]}
                                label="Số lốc/thùng nhập kho"
                                rules={[{ required: true, message: "Nhập số lượng" }]}
                              >
                                <InputNumber min={1} style={{ width: "100%" }} />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "supplier"]}
                                label="Nhà cung cấp"
                              >
                                <Input />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "quantity"]}
                                label="Số lượng dùng cho 1 sản phẩm"
                                rules={[{ required: true, message: "Nhập lượng dùng" }]}
                              >
                                <InputNumber min={0.001} style={{ width: "100%" }} />
                              </Form.Item>
                            </div>
                          </Card>
                        ) : (
                          <>
                            <div className="product-recipe-row">
                              <Form.Item
                                name={[field.name, "ingredientId"]}
                                rules={[{ required: true, message: "Chọn bao bì" }]}
                              >
                                <Select
                                  showSearch
                                  optionFilterProp="label"
                                  aria-label="Bao bì"
                                  labelRender={({ label }) => ingredient?.name ?? label}
                                  placeholder="Chọn chai, ly, nắp, tem…"
                                  options={packagingOptions.map((item) => ({
                                    value: recordId(item),
                                    label: `${item.name} · ${item.code} · ${formatVnd(Number(item.averageUnitCost ?? 0))}/${item.costUnit || "đơn vị"}`,
                                  }))}
                                  popupRender={(menu) => (
                                    <>
                                      {menu}
                                      <div
                                        className="product-ingredient-select-footer"
                                        onMouseDown={(event) => event.preventDefault()}
                                      >
                                        <Button
                                          type="text"
                                          block
                                          icon={<PlusOutlined />}
                                          onClick={() =>
                                            form.setFieldValue(
                                              ["packagingItems", field.name],
                                              {
                                                source: "new",
                                                quantity: Number(line?.quantity ?? 1),
                                                packageQuantity: 1,
                                                costUnit: "cái",
                                                packageCount: 1,
                                              },
                                            )
                                          }
                                        >
                                          Tạo và nhập kho bao bì mới
                                        </Button>
                                      </div>
                                    </>
                                  )}
                                />
                              </Form.Item>
                              <Form.Item
                                name={[field.name, "quantity"]}
                                rules={[{ required: true, message: "Nhập lượng dùng" }]}
                              >
                                <InputNumber
                                  min={0.001}
                                  aria-label="Số lượng bao bì"
                                  placeholder="Số lượng"
                                  style={{ width: "100%" }}
                                />
                              </Form.Item>
                              <span className="recipe-package-unit">{ingredient?.costUnit || "cái"}</span>
                              <span className="recipe-line-cost">{ingredient ? formatVnd(preview.packagingAmounts[field.name]) : "—"}</span>
                              <Button
                                type="text"
                                danger
                                disabled={fields.length === 1}
                                icon={<MinusCircleOutlined />}
                                aria-label="Xóa bao bì"
                                onClick={() => remove(field.name)}
                              />
                            </div>
                            {needsOpeningPurchase ? (
                              <Alert
                                type="warning"
                                showIcon
                                title={`${ingredient?.name} chưa có giá vốn. Nhập giá ${purchaseUnitName(ingredient?.purchaseUnit)} đầu tiên:`}
                                description={
                                  <div className="product-packaging-grid">
                                    <Form.Item
                                      name={[field.name, "openingPackagePrice"]}
                                      label={`Giá 1 ${purchaseUnitName(ingredient?.purchaseUnit)}`}
                                      rules={[{ required: true, message: "Nhập giá mua" }]}
                                    >
                                      <InputNumber
                                        min={1}
                                        formatter={formatVndInput}
                                        parser={parseVndInput}
                                        style={{ width: "100%" }}
                                      />
                                    </Form.Item>
                                    <Form.Item
                                      name={[field.name, "openingPackageCount"]}
                                      label={`Số ${purchaseUnitName(ingredient?.purchaseUnit)} nhập`}
                                      rules={[{ required: true, message: "Nhập số lượng" }]}
                                    >
                                      <InputNumber min={1} style={{ width: "100%" }} />
                                    </Form.Item>
                                    <Form.Item
                                      name={[field.name, "openingSupplier"]}
                                      label="Nhà cung cấp"
                                    >
                                      <Input />
                                    </Form.Item>
                                  </div>
                                }
                              />
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Form.List>
          </section>

          <div className="product-cost-notices">
            {(editing || duplicatingFrom)?.costEstimateNote && (
              <Form.Item name="costEstimateNote" className="recipe-estimate"
                label={<><WarningOutlined aria-hidden /> Giá vốn tạm tính</>}
                extra="Xóa ghi chú này sau khi xác nhận định lượng và chi phí.">
                <Input.TextArea maxLength={500} autoSize={{ minRows: 2, maxRows: 5 }} />
              </Form.Item>
            )}
            {preview.unknownYield && (
              <Alert type="warning" showIcon style={{ marginBottom: 12 }}
                title="Chưa tính được chi phí của bán thành phẩm thiếu sản lượng. Hãy kiểm tra đơn vị sau nấu." />
            )}
            {preview.missingBatchCost && (
              <Alert type="warning" showIcon style={{ marginBottom: 12 }}
                title="Bán thành phẩm còn thiếu giá nguyên liệu. Giá vốn đang tạm tính." />
            )}
            {preview.costError ? (
              <Alert
                type="error"
                showIcon
                title={preview.costError}
                style={{ marginBottom: 12 }}
              />
            ) : null}
            {preview.allocatedFixedCost + preview.overheadCost > 0 && (
              <Text type="secondary">Chi phí phân bổ {formatVnd(preview.allocatedFixedCost + preview.overheadCost)}</Text>
            )}
          </div>
        </>
      )}
      <Form.Item name="note" label="Ghi chú nội bộ" className="product-editor-note">
        <Input.TextArea rows={1} placeholder="Thêm ghi chú (tùy chọn)" />
      </Form.Item>
    </>
  );

  const catalog = (
      <section className="catalog" aria-label="Quản lý sản phẩm" data-expanded={filtersOpen}>
        <div className="catalog-toolbar">
          <div className="catalog-views" role="group" aria-label="Lọc theo công thức và giá vốn">
            {([
              ["all", "Tất cả"],
              ["legacy", "Chưa lập công thức"],
              ["warning", "Cần kiểm tra giá vốn"],
            ] as const).map(([key, label]) => (
              <button type="button" key={key} aria-pressed={view === key}
                onClick={() => updateFilters({ view: key })}>
                {label} <span>{views[key].length}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="catalog-filters">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            aria-label="Tìm sản phẩm, mã hoặc nguyên liệu"
            placeholder="Tên, mã, nguyên liệu…"
            value={query}
            onChange={(event) => updateFilters({ query: event.target.value })}
          />
          <Button className="catalog-toggle" icon={<FilterOutlined aria-hidden />} aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}>
            Bộ lọc{filterCount > 0 ? ` (${filterCount})` : ""}
          </Button>
          <Select allowClear showSearch aria-label="Nhóm sản phẩm" placeholder="Tất cả nhóm"
            value={groupFilter} options={groupOptions} onChange={(group) => updateFilters({ group })} />
          <Select allowClear showSearch aria-label="Phân loại trên menu" placeholder="Phân loại menu"
            value={categoryFilter} options={categoryOptions} onChange={(category) => updateFilters({ category })} />
          <Select allowClear aria-label="Trạng thái online" placeholder="Bán online"
            value={statusFilter} options={availabilityOptions} onChange={(status) => updateFilters({ status })} />
          {hasFilters && <Button className="catalog-reset" type="link" onClick={resetFilters}>Xóa lọc</Button>}
        </div>
        {visibleProducts.length ? (
          <ProductCatalogTable
            products={visibleProducts}
            page={page}
            onPageChange={setPage}
            onEdit={openEditor}
            onRemove={removeProduct}
          />
        ) : (
          <Empty className="product-catalog-empty" image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Không có sản phẩm phù hợp" />
        )}
      </section>
  );

  return (
    <div className="page-wrap product-onboarding-page">
      <PageHeader
        title="Sản phẩm"
        actions={managementTab === "products" && (
          <div className="catalog-header-actions">
            <Button icon={<BarChartOutlined aria-hidden />} onClick={() => setReportOpen(true)}>
              Vốn và lãi
            </Button>
            <Button icon={<FilePdfOutlined />} aria-label="Xuất PDF" loading={exportingPdf}
              disabled={!visibleProducts.length} onClick={exportProductsPdf}>
              <span><span className="catalog-export-label">Xuất </span>PDF</span>
            </Button>
            <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => openEditor()}>
              Thêm sản phẩm
            </Button>
          </div>
        )}
      />
      {usingFallback ? (
        <Alert
          type="info"
          showIcon
          title="Đang dùng dữ liệu dự phòng"
          description="Hãy bảo đảm MongoDB đang chạy trước khi thêm sản phẩm mới."
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Modal
        open={reportOpen}
        title="Ước tính vốn và lãi trung bình"
        onCancel={() => setReportOpen(false)}
        footer={null}
        width={860}
      >
        <div className="product-profit-estimate-heading">
          <div>
            <Text strong>Toàn bộ danh mục</Text>
            <Text type="secondary">
              Topping nhập nhiều hơn được tính với trọng số cao hơn.
            </Text>
          </div>
          <Space size={8}>
            <Tag color="cyan">Theo lượng topping nhập</Tag>
            <Tooltip title="Mỗi topping được gán trọng số theo tổng kg đã nhập. Nếu một topping có nhiều size, trọng số được chia đều cho các size rồi mới tính tổng cost / tổng giá bán.">
              <InfoCircleOutlined aria-label="Giải thích cách tính trung bình" />
            </Tooltip>
          </Space>
        </div>

        {profitEstimate ? (
          <>
            <div className="product-profit-estimate-grid">
              <div className="product-profit-estimate-metric is-cost">
                <Text type="secondary">Vốn trung bình</Text>
                <strong>{formatNumber(profitEstimate.costPercent)}%</strong>
                <Text type="secondary">
                  {formatVnd(profitEstimate.averageFullCost)} / {formatVnd(profitEstimate.averageSellingPrice)} doanh thu
                </Text>
              </div>
              <div className="product-profit-estimate-metric is-profit">
                <Text type="secondary">Lãi gộp ước tính</Text>
                <strong>{formatNumber(profitEstimate.grossMarginPercent)}%</strong>
                <Text type="secondary">
                  Khoảng {formatVnd(profitEstimate.averageGrossProfit)}/sản phẩm
                </Text>
              </div>
              <div className="product-profit-estimate-metric is-coverage">
                <Text type="secondary">Độ phủ dữ liệu nhập</Text>
                <strong>{formatNumber(profitEstimate.purchaseCoveragePercent)}%</strong>
                <Text type="secondary">
                  {formatNumber(profitEstimate.matchedPurchaseKg)} / {formatNumber(profitEstimate.totalPurchaseKg)} kg · {profitEstimate.matchedProductCount} sản phẩm
                </Text>
              </div>
            </div>
            <Text className="product-profit-estimate-note" type="secondary">
              Đây là lãi gộp ước tính từ full cost, chưa phải lãi ròng thực tế. Kết quả sẽ sát hơn khi lượng nhập topping phản ánh đúng tỷ lệ món bán ra.
            </Text>
            {profitEstimate.unmatchedToppingNames.length > 0 ? (
              <Alert
                type="info"
                showIcon
                title={`${profitEstimate.unmatchedToppingNames.length} topping đã nhập chưa khớp sản phẩm`}
                description={profitEstimate.unmatchedToppingNames.join(", ")}
              />
            ) : null}
          </>
        ) : (
          <Alert
            type="info"
            showIcon
            title="Chưa đủ dữ liệu để ước tính theo trọng số"
            description="Cần có ít nhất một lần nhập topping theo kg/g và một sản phẩm dùng đúng topping đó."
          />
        )}
      </Modal>

      <Tabs className="product-management-tabs" activeKey={managementTab} onChange={setManagementTab} tabBarGutter={0}
        destroyOnHidden animated={false} items={[
          { key: "products", label: "Danh sách", children: catalog },
          {
            key: "recipes", label: "Công thức",
            children: usingFallback ? null : <BatchCatalog products={data.products} ingredients={data.ingredients} />,
          },
          {
            key: "groups", label: "Nhóm sản phẩm",
            children: usingFallback ? null : <ProductGroups names={groupOptions.map(group => group.value)} products={data.products}
              onView={name => {
                setFilters({ ...initialFilters, group: name });
                setPage(1);
                setFiltersOpen(true);
                setManagementTab("products");
              }}
              onChanged={(previous, next) => {
                if (groupFilter === previous) updateFilters({ group: next });
                if (categoryFilter === previous) updateFilters({ category: undefined });
              }}
            />,
          },
        ]} />

      <Drawer
        className="product-onboarding-drawer"
        styles={{ body: { padding: "14px clamp(12px, 3.5vw, 24px) 20px" } }}
        open={drawerOpen}
        title={
          editing
            ? "Chỉnh sửa sản phẩm"
            : duplicatingFrom
              ? "Nhân bản sản phẩm"
              : "Thêm sản phẩm"
        }
        placement="right"
        size="large"
        onClose={saving || uploading ? undefined : closeEditor}
        closable={!saving && !uploading}
        destroyOnHidden
        footer={
          <div className="product-onboarding-footer">
            {values?.deferCost ? (
              <Text type="secondary">Chưa tính lại giá vốn</Text>
            ) : (
              <dl className="product-cost-summary" aria-live="polite">
                <div><dt>Giá vốn dự kiến</dt><dd>{preview.costError ? "—" : formatVnd(preview.fullCost)}</dd></div>
                <div><dt>Lãi gộp</dt><dd style={{ color: band?.color }}>{profit == null ? "—" : formatVnd(profit)}</dd></div>
                <div><dt>Biên lãi</dt><dd style={{ color: band?.color }} title={band?.label}>{formatGrossMargin(margin)}</dd></div>
              </dl>
            )}
            <Space>
              <Button disabled={saving || uploading} onClick={closeEditor}>Hủy</Button>
              <Button type="primary" disabled={uploading} loading={saving} onClick={() => form.submit()}>
                {duplicatingFrom ? "Tạo bản sao" : "Lưu sản phẩm"}
              </Button>
            </Space>
          </div>
        }
      >
        {duplicatingFrom ? (
          <Alert
            type="info"
            showIcon
            title={`Đang nhân bản “${duplicatingFrom.name}”`}
            description="Bản sao giữ giá bán và ảnh, mặc định ẩn trên app. Hãy đặt tên mới trước khi lưu."
            style={{ marginBottom: 16 }}
          />
        ) : null}
        <Form<ProductForm>
          form={form}
          layout="vertical"
          disabled={saving}
          onFinishFailed={({ errorFields }) => {
            const field = errorFields[0]?.name;
            if (!field) return;
            if (field[0] === "online") setEditorTab("online");
            else if (!["name", "groupName", "sellingPrice"].includes(String(field[0]))) setEditorTab("recipe");
            requestAnimationFrame(() => form.scrollToField(field, { block: "center", focus: true }));
          }}
          onFinish={saveProduct}
        >
          <div className="product-info-grid">
            <Form.Item
              name="name"
              label="Tên sản phẩm"
              rules={[{ required: true, message: "Nhập tên sản phẩm" }]}
            >
              <Input maxLength={120} placeholder="Ví dụ: Tuyết Trân Châu - M" />
            </Form.Item>
            <Form.Item
              name="groupName"
              label="Nhóm"
              rules={[
                { required: true, whitespace: true, message: "Chọn hoặc nhập nhóm sản phẩm" },
                { max: 80, message: "Tên nhóm tối đa 80 ký tự" },
              ]}
              tooltip="Chọn nhóm có sẵn hoặc nhập tên nhóm mới."
            >
              <AutoComplete
                options={groupOptions}
                placeholder="Chọn hoặc nhập nhóm"
                filterOption={(inputValue, option) =>
                  String(option?.value ?? "")
                    .toLocaleLowerCase("vi")
                    .includes(inputValue.toLocaleLowerCase("vi"))
                }
              />
            </Form.Item>
            <Form.Item
              name="sellingPrice"
              label="Giá bán"
              rules={[{ required: true, message: "Nhập giá bán" }]}
            >
              <InputNumber
                min={0}
                max={10000000}
                precision={0}
                formatter={formatVndInput}
                parser={parseVndInput}
                style={{ width: "100%" }}
              />
            </Form.Item>
            <Form.Item name="isActive" label="Đang bán" valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>
          <Tabs
            className="product-editor-tabs"
            activeKey={editorTab}
            onChange={setEditorTab}
            items={[
              { key: "recipe", label: "Công thức & bao bì", forceRender: true, children: recipePanel },
              {
                key: "online", label: "Menu online", forceRender: true,
                children: <OnlineProductFields saving={saving} setUploading={setUploading} categories={categoryOptions} />,
              },
            ]}
          />
        </Form>
      </Drawer>

      {batchTarget !== null && (
        <BatchEditor
          ingredients={data.ingredients}
          onClose={() => setBatchTarget(null)}
          onSaved={(batch) => {
            const ingredientId = recordId(batch);
            setData(current => ({
              ...current,
              ingredients: [...current.ingredients.filter(item => recordId(item) !== ingredientId), batch],
            }));
            const quantity = form.getFieldValue(["ingredientItems", batchTarget, "quantity"]) || 1;
            form.setFieldValue(["ingredientItems", batchTarget], {
              ingredientId, quantity, unit: preferredInputUnit(batch.costUnit),
            });
            setBatchTarget(null);
          }}
        />
      )}

      <Modal
        open={ingredientCreatorOpen}
        title="Thêm nguyên liệu"
        className="ingredient-creator-modal"
        width={880}
        zIndex={1200}
        okText="Nhập hàng và chọn"
        cancelText="Hủy"
        confirmLoading={savingIngredient}
        onCancel={closeIngredientCreator}
        onOk={() => rawIngredientForm.submit()}
        forceRender
      >
        <Form<QuickRawIngredientForm>
          form={rawIngredientForm}
          layout="vertical"
          onFinish={saveRawIngredient}
          className="ingredient-creator-form"
        >
          <Alert
            className="ingredient-creator-callout"
            type="info"
            showIcon
            title="Nguyên liệu sẽ được nhập kho ngay"
            description="Giá vốn được tính từ tổng tiền và quy cách của lần nhập đầu tiên."
          />
          <section className="ingredient-form-section">
            <div className="ingredient-form-section-heading">
              <div>
                <Text strong>Thông tin nhập kho</Text>
                <Text type="secondary">
                  Khai báo quy cách và giá của lần nhập đầu tiên.
                </Text>
              </div>
            </div>
            <div className="purchase-form-grid">
                <Form.Item
                  name="name"
                  label="Tên nguyên liệu"
                  rules={[{ required: true, message: "Nhập tên nguyên liệu" }]}
                >
                  <Input placeholder="Ví dụ: Dâu sấy, bột cacao" />
                </Form.Item>
                <Form.Item
                  name="purchaseUnit"
                  label="Mua theo"
                  rules={[{ required: true, message: "Nhập đơn vị mua" }]}
                >
                  <Input placeholder="Ví dụ: gói, túi, thùng" />
                </Form.Item>
                <Form.Item
                  name="packageQuantity"
                  label="Số lượng trong một gói/túi"
                  rules={[{ required: true, message: "Nhập quy cách" }]}
                >
                  <InputNumber min={0.001} style={{ width: "100%" }} />
                </Form.Item>
                <Form.Item
                  name="costUnit"
                  label="Đơn vị sử dụng"
                  rules={[{ required: true, message: "Nhập đơn vị sử dụng" }]}
                >
                  <Input placeholder="Ví dụ: g, ml, cái" />
                </Form.Item>
                <Form.Item
                  name="packageCount"
                  label="Số gói/túi nhập"
                  rules={[{ required: true, message: "Nhập số lượng" }]}
                >
                  <InputNumber min={0.001} style={{ width: "100%" }} />
                </Form.Item>
                <Form.Item
                  name="totalAmount"
                  label="Tổng tiền nhập"
                  rules={[{ required: true, message: "Nhập tổng tiền" }]}
                >
                  <InputNumber
                    min={0}
                    formatter={formatVndInput}
                    parser={parseVndInput}
                    style={{ width: "100%" }}
                  />
                </Form.Item>
                <Form.Item name="supplier" label="Nhà cung cấp">
                  <Input placeholder="Có thể để trống" />
                </Form.Item>
                <Form.Item name="note" label="Ghi chú">
                  <Input placeholder="Có thể để trống" />
                </Form.Item>
            </div>
          </section>
        </Form>
      </Modal>
    </div>
  );
}
