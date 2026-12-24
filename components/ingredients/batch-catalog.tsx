"use client";

import { CoffeeOutlined, DeleteOutlined, InfoCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Empty, Popover, Spin } from "antd";
import { useState } from "react";
import { CatalogActions, CatalogTable } from "@/components/common/catalog-table";
import { useApiQuery } from "@/hooks/use-api-data";
import { apiFetch } from "@/lib/api-client";
import { batchUpdateOrder } from "@/lib/calculations/batch";
import { formatNumber, formatVnd } from "@/lib/formatters";
import { BATCH_CATEGORY } from "@/lib/ingredient-code";
import { BatchEditor, type BatchIngredient, type BatchRecord } from "./batch-editor";

type RelatedProduct = {
  name: string;
  code: string;
  productMode?: string;
  ingredientItems?: { ingredientId?: string }[];
};

const columns = {
  name: "Bán thành phẩm",
  components: "Thành phần mỗi mẻ",
  output: "Sản lượng",
  batchCost: "Giá vốn/mẻ",
  unitCost: "Giá vốn/đơn vị",
};

export function BatchCatalog({ products, ingredients }: {
  products?: RelatedProduct[];
  ingredients?: BatchIngredient[];
}) {
  const { message, modal } = App.useApp();
  const [page, setPage] = useState(1);
  const { data = [], loading, error } = useApiQuery<BatchIngredient[]>(ingredients ? null : "/api/ingredients?view=batches");
  const [editing, setEditing] = useState<BatchRecord | "new" | null>(null);
  const items = ingredients ?? data;
  const batches = items.filter((item): item is BatchRecord => item.category === BATCH_CATEGORY);
  const names = new Map(items.map(item => [item._id ?? item.id, item.name]));
  const usage = new Map(batches.map(batch => {
    const ids = new Set(batchUpdateOrder([batch._id ?? batch.id], batches));
    const matches = products?.filter(product => product.productMode === "composed" &&
      product.ingredientItems?.some(line => line.ingredientId && ids.has(line.ingredientId)));
    return [batch._id ?? batch.id, matches];
  }));

  async function remove(batch: BatchRecord) {
    try {
      const response = await apiFetch(`/api/ingredients/${batch._id ?? batch.id}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.message);
      message.success("Đã xóa bán thành phẩm.");
    } catch (cause) {
      message.error(cause instanceof Error ? cause.message : "Không thể xóa bán thành phẩm.");
    }
  }

  const rows = batches.map(batch => ({
    batch,
    name: batch.name,
    components: batch.components.length,
    output: batch.yieldQuantity ? batch.yieldQuantity * (["kg", "lít"].includes(batch.costUnit) ? 1000 : 1) : null,
    batchCost: batch.batchCost ?? (batch.yieldQuantity ?? 0) * (batch.averageUnitCost ?? 0),
    unitCost: batch.yieldQuantity ? batch.averageUnitCost ?? 0 : null,
  }));

  function components(batch: BatchRecord) {
    return (
      <ul className="batch-components">
        {batch.components.map(line => (
          <li key={line.ingredientId}>
            <span>{names.get(line.ingredientId) ?? "Không tìm thấy nguyên liệu"}</span>
            <span>{formatNumber(line.quantity)} {line.unit}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="catalog batch-catalog" aria-label="Công thức bán thành phẩm" data-expanded="true">
      <div className="catalog-toolbar">
        <div>
          <strong>Công thức bán thành phẩm</strong>
          <div>Sửa công thức sẽ tính lại giá vốn và lãi của các món liên quan. Giá bán giữ nguyên.</div>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing("new")} disabled={!!error || loading}>
          Thêm bán thành phẩm
        </Button>
      </div>
      {error ? <Alert type="error" title="Không thể tải công thức bán thành phẩm." /> :
        loading ? <Spin className="product-catalog-empty" /> :
        !rows.length ? <Empty className="product-catalog-empty" description="Chưa có bán thành phẩm. Hãy thêm công thức đầu tiên." /> : (
          <CatalogTable label="công thức" columns={columns} initialSort="name" rows={rows}
            page={page} onPageChange={setPage}
            hints={{ components: "Sắp xếp theo số thành phần", output: "Sắp xếp theo lượng quy đổi ra g hoặc ml" }}>
            {({ batch, batchCost, unitCost }) => {
              const id = batch._id ?? batch.id;
              const linked = usage.get(id);
              const used = !!linked?.length || batches.some(item => item.components.some(line => line.ingredientId === id));
              const showDetails = () => modal.info({
                title: batch.name,
                content: <>
                  {components(batch)}
                  {batch.note && <p style={{ marginTop: 12, whiteSpace: "pre-wrap" }}>{batch.note}</p>}
                </>,
                okText: "Đóng",
              });
              return (
                <tr key={id ?? batch.code}>
                  <th scope="row">
                    <div className="catalog-identity">
                      <span className="catalog-placeholder"><CoffeeOutlined aria-hidden /></span>
                      <div className="batch-identity">
                        <button type="button" className="catalog-name" aria-label={`Chi tiết ${batch.name}`} onClick={showDetails}>
                          <strong>{batch.name}</strong>
                        </button>
                        <div>
                          <span>{batch.code}</span>
                          {linked && (linked.length ? (
                            <Popover trigger="click" title="Sản phẩm dùng công thức này"
                              content={<ul className="recipe-products">{linked.map(p => <li key={p.code}>{p.name}</li>)}</ul>}>
                              <button type="button">{linked.length} sản phẩm</button>
                            </Popover>
                          ) : <span>Chưa sử dụng</span>)}
                        </div>
                      </div>
                    </div>
                  </th>
                  <td className="catalog-group">{components(batch)}</td>
                  <td className="catalog-money" data-label={columns.output}>
                    {batch.yieldQuantity ? <>{formatNumber(batch.yieldQuantity)} {batch.costUnit}</> : <small>Chưa rõ</small>}
                    {batch.yieldEstimated && !!batch.yieldQuantity && <small>Ước tính</small>}
                  </td>
                  <td className="catalog-money" data-label={columns.batchCost}>{formatVnd(batchCost)}</td>
                  <td className="catalog-money" data-label={columns.unitCost}>
                    {unitCost === null ? <small>Chưa xác định</small> : <>{formatNumber(unitCost)} ₫/{batch.costUnit}</>}
                    {batch.hasCostWarning && <small>Thiếu giá nguyên liệu</small>}
                  </td>
                  <CatalogActions name={batch.name} onEdit={() => setEditing(batch)} items={[
                    { key: "details", icon: <InfoCircleOutlined />, label: "Chi tiết công thức", onClick: showDetails },
                    { key: "remove", icon: <DeleteOutlined />, label: "Xóa bán thành phẩm", danger: true, disabled: used,
                      title: used ? "Công thức đang được sử dụng" : undefined,
                      onClick: () => modal.confirm({
                        title: `Xóa ${batch.name}?`, okText: "Xóa", cancelText: "Hủy",
                        okButtonProps: { danger: true }, onOk: () => remove(batch),
                      }) },
                  ]} />
                </tr>
              );
            }}
          </CatalogTable>
        )}
      {editing && <BatchEditor ingredients={items} batch={editing === "new" ? undefined : editing}
        productCount={editing === "new" ? undefined : usage.get(editing._id ?? editing.id)?.length}
        onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
    </section>
  );
}
