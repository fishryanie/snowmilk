"use client";

import { CaretDownFilled, CaretUpFilled, EditOutlined, EllipsisOutlined } from "@ant-design/icons";
import { Button, Dropdown, Pagination, Select, type MenuProps } from "antd";
import { useMemo, useRef, useState, type ReactNode } from "react";

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

type CatalogProps<Key extends string, Row> = {
  label: string;
  rows: Row[];
  columns: Record<Key, string>;
  hints?: Partial<Record<Key, string>>;
  initialSort: NoInfer<Key>;
  page: number;
  onPageChange: (page: number) => void;
  legend?: ReactNode;
  extraHeaders?: ReactNode;
  children: (row: Row) => ReactNode;
};

export function CatalogTable<Key extends string, Row extends { name: string } & Record<Key, string | number | null>>({
  label, rows, columns, hints, initialSort, page, onPageChange, legend, extraHeaders, children,
}: CatalogProps<Key, Row>) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState({ key: initialSort, descending: false });
  const sortKeys = Object.keys(columns) as Key[];
  const sorted = useMemo(() => rows.toSorted((left, right) => {
    const a = left[sort.key];
    const b = right[sort.key];
    // Missing values stay at the end in either direction.
    if (a === null || b === null) {
      return Number(a === null) - Number(b === null) || collator.compare(left.name, right.name);
    }
    const delta = typeof a === "string" ? collator.compare(a, String(b)) : Number(a) - Number(b);
    return (sort.descending ? -delta : delta) || collator.compare(left.name, right.name);
  }), [rows, sort]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
  const start = (currentPage - 1) * pageSize;

  function changeSort(key: Key, descending: boolean) {
    setSort({ key, descending });
    onPageChange(1);
  }

  return (
    <>
      <div className="catalog-mobile-sort">
        <Select
          aria-label={`Sắp xếp ${label}`}
          value={sort.key + Number(sort.descending)}
          options={sortKeys.flatMap(key => [false, true].map(descending => ({
            label: `${columns[key]} ${descending ? "giảm dần" : "tăng dần"}`,
            value: key + Number(descending),
          })))}
          onChange={value => changeSort(value.slice(0, -1) as Key, value.endsWith("1"))}
        />
      </div>
      {legend}
      <span className="sr-only" role="status">
        {rows.length} {label}, {columns[sort.key]} {sort.descending ? "giảm dần" : "tăng dần"}
      </span>
      <table className="catalog-table" ref={tableRef}>
        <caption className="sr-only">Danh sách {label}</caption>
        <thead>
          <tr>
            {sortKeys.map(key => (
              <th key={key} scope="col" className={`catalog-${key}-column`}
                aria-sort={sort.key === key ? (sort.descending ? "descending" : "ascending") : undefined}>
                <button type="button" title={hints?.[key]}
                  onClick={() => changeSort(key, sort.key === key && !sort.descending)}>
                  {columns[key]}
                  <span className="catalog-sort" aria-hidden="true"><CaretUpFilled /><CaretDownFilled /></span>
                </button>
              </th>
            ))}
            {extraHeaders}
            <th scope="col" className="catalog-actions-column">Thao tác</th>
          </tr>
        </thead>
        <tbody>{sorted.slice(start, start + pageSize).map(children)}</tbody>
      </table>
      <div className="catalog-pagination">
        <span>{start + 1}–{Math.min(start + pageSize, rows.length)} / {rows.length} {label}</span>
        {rows.length > 25 && (
          <Pagination
            current={currentPage} total={rows.length} pageSize={pageSize}
            pageSizeOptions={[25, 50, 100]} showSizeChanger showLessItems
            onChange={(next, size) => {
              setPageSize(size);
              onPageChange(size !== pageSize ? 1 : next);
              tableRef.current?.scrollIntoView?.({ block: "start" });
            }}
          />
        )}
      </div>
    </>
  );
}

export function CatalogActions({ name, onEdit, items }: {
  name: string;
  onEdit: () => void;
  items: MenuProps["items"];
}) {
  return (
    <td className="catalog-actions">
      <Button type="text" icon={<EditOutlined />} aria-label={`Sửa ${name}`} onClick={onEdit}>Sửa</Button>
      <Dropdown trigger={["click"]} menu={{ items }}>
        <Button type="text" icon={<EllipsisOutlined />} aria-label={`Thao tác khác cho ${name}`} />
      </Dropdown>
    </td>
  );
}
