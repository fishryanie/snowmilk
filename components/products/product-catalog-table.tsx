import {
  CopyOutlined,
  DeleteOutlined,
  PictureOutlined,
} from "@ant-design/icons";
import { App, Image, Popover } from "antd";
import { useMemo } from "react";
import { CatalogActions, CatalogTable } from "@/components/common/catalog-table";
import { availabilityOptions } from "@/components/storefront/product-editor";
import { productProfit } from "@/lib/calculations/costing";
import { formatGrossMargin, formatVnd, grossMarginBand, marginBands } from "@/lib/formatters";
import { onlineStatus } from "@/lib/product-catalog";
import { normalizeProductGroupName } from "@/lib/product-groups";
import type { ProductRecord } from "./product-onboarding-workspace";

const columns = {
  name: "Sản phẩm",
  group: "Nhóm",
  price: "Giá bán",
  cost: "Giá vốn",
  profit: "Lãi gộp",
  margin: "Biên lãi gộp",
};
function catalogRow(product: ProductRecord) {
  return {
    product,
    name: product.name,
    group: normalizeProductGroupName(product.groupName),
    ...productProfit(product),
  };
}

function ProductName({ product }: { product: ProductRecord }) {
  const unit = product.unit || "phần";
  const ingredients = product.ingredientItems?.length
    ? product.ingredientItems.map((item) => item.itemName).filter(Boolean).join(", ")
    : product.toppingName;
  return (
    <div className="catalog-identity">
      {product.imageUrl ? (
        <Image src={product.imageUrl} alt={product.name} width={36} height={36}
          style={{ objectFit: "cover", objectPosition: product.imagePosition, borderRadius: 8 }} />
      ) : (
        <span className="catalog-placeholder"><PictureOutlined aria-hidden /></span>
      )}
      <Popover
        trigger="click"
        title={product.name}
        styles={{ container: { maxWidth: "min(340px, 88vw)", overflowWrap: "anywhere" } }}
        content={
          <>
            <div>{product.code} · {unit}</div>
            <div>Phân loại trên menu: {product.category || normalizeProductGroupName(product.groupName)}</div>
            <strong>Thành phần công thức</strong>
            <div>{ingredients || "Chưa chọn thành phần"}</div>
            {product.costEstimateNote && <div>Giá vốn tạm tính. {product.costEstimateNote}</div>}
            {product.productMode !== "composed" && (
              <div>Chọn Sửa để thiết lập công thức và tính lại giá vốn.</div>
            )}
          </>
        }
      >
        <button type="button" className="catalog-name" aria-label={`Chi tiết ${product.name}`}>
          <strong>{product.name}</strong>
          <span><span>{product.code}</span> · {unit}</span>
        </button>
      </Popover>
    </div>
  );
}

type Props = {
  products: ProductRecord[];
  page: number;
  onPageChange: (page: number) => void;
  onEdit: (product: ProductRecord, mode?: "edit" | "duplicate") => void;
  onRemove: (product: ProductRecord) => Promise<void>;
};

export function ProductCatalogTable({
  products, page, onPageChange, onEdit, onRemove,
}: Props) {
  const { modal } = App.useApp();
  const rows = useMemo(() => products.map(catalogRow), [products]);

  return (
    <CatalogTable label="sản phẩm" rows={rows} columns={columns} initialSort="group"
      hints={{ margin: "Lãi gộp chia cho giá bán, tính theo phần trăm" }}
      page={page} onPageChange={onPageChange}
      extraHeaders={<th scope="col" className="catalog-status-column">Trạng thái</th>}
      legend={
        <div className="catalog-margin-legend">
          <strong>Biên lãi gộp</strong>
          {marginBands.map(({ label, color }) => (
            <span key={label}><i style={{ backgroundColor: color }} aria-hidden />{label}</span>
          ))}
        </div>
      }
    >
      {({ product, group, price, cost, profit, margin }) => {
        const status = onlineStatus(product);
        const band = grossMarginBand(margin);
        return (
          <tr key={product.id || product._id || product.code}>
            <th scope="row"><ProductName product={product} /></th>
            <td className="catalog-group">{group}</td>
            <td className="catalog-money" data-label="Giá bán">{formatVnd(price)}</td>
            <td className="catalog-money" data-label="Giá vốn">
              {cost === null ? <small>Chưa có</small> : formatVnd(cost)}
              {cost !== null && product.hasCostWarning && (
                <small title={product.costEstimateNote}>{product.costEstimateNote ? "Tạm tính" : "Cần kiểm tra"}</small>
              )}
            </td>
            <td className="catalog-money" data-label="Lãi gộp">
              {profit === null ? "—" : (
                <span style={{ color: band?.color }}>{formatVnd(profit)}</span>
              )}
            </td>
            <td className="catalog-money" data-label="Biên lãi gộp">
              {margin === null ? "—" : (
                <span className="catalog-margin-value" style={{ color: band?.color }} title={band?.label}>
                  {formatGrossMargin(margin)}
                </span>
              )}
            </td>
            <td className="catalog-status">
              <span data-active={product.isActive !== false}>
                {product.isActive !== false ? "Đang bán" : "Ngừng bán"}
              </span>
              <span data-online={status}>{availabilityOptions.find((option) => option.value === status)?.label}</span>
            </td>
            <CatalogActions name={product.name} onEdit={() => onEdit(product)} items={[
              { key: "duplicate", icon: <CopyOutlined />, label: "Nhân bản",
                onClick: () => onEdit(product, "duplicate") },
              { key: "remove", icon: <DeleteOutlined />, label: "Xóa sản phẩm", danger: true,
                onClick: () => modal.confirm({
                  title: "Xóa sản phẩm?",
                  content: `Sản phẩm “${product.name}” sẽ bị xóa khỏi danh mục và menu online.`,
                  okText: "Xóa",
                  cancelText: "Hủy",
                  okButtonProps: { danger: true },
                  onOk: () => onRemove(product),
                }) },
            ]} />
          </tr>
        );
      }}
    </CatalogTable>
  );
}
