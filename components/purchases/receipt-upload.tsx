'use client';

import { DeleteOutlined, EditOutlined, FileImageOutlined, PlusOutlined, SnippetsOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, DatePicker, Drawer, Image, Input, InputNumber, Popconfirm, Select, Space, Spin, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { formatNumber, formatVnd, formatVndInput, parseVndInput } from '@/lib/formatters';
import { INGREDIENT_CATEGORIES } from '@/lib/ingredient-code';
import { PURCHASE_FUNDING_SOURCE_OPTIONS, type PurchaseFundingSource } from '@/lib/purchase-funding';
import { readBill } from '@/lib/receipt-browser';
import { buildReceiptImport, type BillItem, type BillLine } from '@/lib/receipt-draft';
import type { ReceiptExtraction } from '@/lib/validators/receipt';
import { vietnamDateKey } from '@/lib/vietnam-date';

const { Text } = Typography;
const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];
const itemId = (item: BillItem) => item.id ?? item._id;
const emptyLine: BillLine = {
  ingredientId: null,
  itemName: '',
  category: 'Nguyên liệu',
  purchaseUnit: null,
  packageQuantity: null,
  costUnit: null,
  packageCount: 1,
  totalAmount: null,
  warnings: [],
};

type Props = { items: BillItem[]; disabled: boolean; onImported: (date: string) => void };

export function ReceiptUpload({ items, disabled, onImported }: Props) {
  const { message } = App.useApp();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [pasting, setPasting] = useState(false);
  const choose = useCallback((image: File) => {
    if (!imageTypes.includes(image.type) || image.size > 15 * 1024 * 1024) {
      message.error('Chọn ảnh JPG, PNG hoặc WebP tối đa 15 MB.');
      return;
    }
    setFile(image);
  }, [message]);

  useEffect(() => {
    if (disabled || file || pasting) return;
    function handlePaste(event: ClipboardEvent) {
      if (event.defaultPrevented || !event.clipboardData) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea'))) return;
      const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'));
      if (!image) return;
      event.preventDefault();
      choose(image);
    }
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [choose, disabled, file, pasting]);

  async function pasteImage() {
    if (!navigator.clipboard?.read) {
      message.info('Hãy dán ảnh bằng Ctrl+V hoặc ⌘V, hoặc chọn ảnh từ thiết bị.');
      return;
    }
    setPasting(true);
    try {
      const entries = await navigator.clipboard.read();
      for (const entry of entries) {
        const type = entry.types.find(type => imageTypes.includes(type));
        if (!type) continue;
        const blob = await entry.getType(type);
        choose(new File([blob], 'bill.' + type.split('/')[1], { type }));
        return;
      }
      message.info('Chưa thấy ảnh bill. Hãy sao chép ảnh JPG, PNG hoặc WebP rồi dán lại.');
    } catch {
      message.warning('Không đọc được bộ nhớ tạm. Hãy dùng Ctrl+V hoặc ⌘V, hoặc chọn ảnh từ thiết bị.');
    } finally {
      setPasting(false);
    }
  }
  return (
    <>
      <input
        hidden
        type='file'
        ref={picker}
        accept={imageTypes.join(',')}
        onChange={event => {
          const image = event.target.files?.[0];
          event.target.value = '';
          if (image) choose(image);
        }}
      />
      <Space wrap>
        <Button icon={<SnippetsOutlined />} title='Dán ảnh bill (Ctrl+V hoặc ⌘V)' disabled={disabled} loading={pasting} onClick={pasteImage}>
          Dán ảnh
        </Button>
        <Button type='primary' icon={<FileImageOutlined />} disabled={disabled || pasting} onClick={() => picker.current?.click()}>
          Nhập từ ảnh bill
        </Button>
      </Space>
      {file && <ReceiptReview file={file} items={items} onClose={() => setFile(undefined)} onImported={onImported} />}
    </>
  );
}

function ReceiptReview({ file, items, onClose, onImported }: Omit<Props, 'disabled'> & { file: File; onClose: () => void }) {
  const { message } = App.useApp();
  const [preview, setPreview] = useState('');
  const [draft, setDraft] = useState<ReceiptExtraction>();
  const [receiptId, setReceiptId] = useState('');
  const [funding, setFunding] = useState<PurchaseFundingSource>('sales_revenue');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<number | null>(0);
  const [remoteAvailable, setRemoteAvailable] = useState(false);
  const initialItems = useRef(items);
  const scanning = progress !== null;
  const total = draft?.lines.reduce((sum, line) => sum + (line.totalAmount ?? 0), 0) ?? 0;
  const mismatch = draft?.totalAmount != null && draft.totalAmount !== total;

  async function scan(image: File, remote: boolean) {
    setProgress(0);
    setError('');
    try {
      const result = await readBill(image, initialItems.current, remote, setProgress);
      setReceiptId(result.receiptId);
      setDraft(result.draft);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể đọc bill. Hãy thử lại với ảnh rõ hơn.');
    } finally {
      setProgress(null);
    }
  }

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => {
      setPreview(url);
      void scan(file, false);
      void fetch('/api/purchases/scan')
        .then(response => response.json())
        .then(body => setRemoteAvailable(Boolean(body.data?.available)))
        .catch(() => {});
    }, 0);
    return () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function changeLine(index: number, patch: Partial<BillLine>) {
    setError('');
    setDraft(
      current =>
        current && {
          ...current,
          lines: current.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
        },
    );
  }

  async function save() {
    if (!draft || !draft.purchaseDate || saving) return;
    setError('');
    setSaving(true);
    try {
      const payload = buildReceiptImport(receiptId, draft, funding);
      const response = await apiFetch('/api/purchases/import-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.message || 'Chưa thể lưu bill.');
      message.success(body.data.replayed ? 'Bill đã được nhập trước đó.' : 'Đã nhập ' + draft.lines.length + ' dòng hàng · ' + formatVnd(total));
      onImported(draft.purchaseDate);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể lưu bill. Hãy thử lại.');
    } finally {
      setSaving(false);
    }
  }

  const options = [
    { value: '', label: 'Tạo hàng mới' },
    ...items.filter(item => item.isActive).map(item => ({ value: itemId(item), label: item.name + ' · ' + item.code })),
  ];
  const saveButton = (
    <Button type='primary' loading={saving} disabled={scanning || !draft?.lines.length || !draft.purchaseDate} onClick={mismatch ? undefined : save}>
      Nhập {draft?.lines.length} dòng hàng
    </Button>
  );

  return (
    <Drawer
      title='Nhập từ ảnh bill'
      open
      size={730}
      onClose={saving ? undefined : onClose}
      closable={!saving}
      footer={
        <div className='bill-review'>
          {error && <Alert type='error' showIcon title={error} />}
          {draft && !scanning && (
            <>
              <div className='bill-row'>
                <Text type={mismatch ? 'warning' : 'secondary'}>
                  Tổng trên bill · {draft.totalAmount == null ? 'Chưa đọc được' : formatVnd(draft.totalAmount)}
                </Text>
                <Text strong>Tổng nhập · {formatVnd(total)}</Text>
              </div>
              {mismatch && <Text type='warning'>Chênh {formatVnd(Math.abs(total - draft.totalAmount!))}. Kiểm tra dòng thiếu, giảm giá và phí.</Text>}
            </>
          )}
          <div className='purchase-drawer-footer'>
            <Button disabled={saving} onClick={onClose}>
              Đóng
            </Button>
            {draft &&
              (mismatch ? (
                <Popconfirm
                  title='Tổng nhập khác tổng bill'
                  description='Vẫn lưu theo tổng các dòng đã kiểm tra?'
                  okText='Lưu'
                  cancelText='Kiểm tra lại'
                  onConfirm={save}>
                  {saveButton}
                </Popconfirm>
              ) : (
                saveButton
              ))}
          </div>
        </div>
      }>
      <div className='bill-review'>
        <div className='bill-row'>
          <Space>
            {preview && <Image src={preview} alt='Ảnh bill gốc' width={60} height={72} style={{ objectFit: 'cover', objectPosition: 'top' }} />}
            {scanning ? (
              <Space>
                <Spin size='small' />
                {progress ? 'Đang đọc bill · ' + progress + '%' : 'Đang chuẩn bị đọc bill…'}
              </Space>
            ) : (
              <Text type='secondary'>Nhấn ảnh để đối chiếu bill gốc.</Text>
            )}
          </Space>
          {remoteAvailable && !scanning && (
            <Popconfirm
              title='Gửi ảnh và danh mục đến DeepSeek?'
              description='Kết quả đọc lại sẽ thay thế bản nháp đang sửa.'
              okText='Gửi để đọc'
              cancelText='Hủy'
              onConfirm={() => scan(file, true)}>
              <Button disabled={saving}>Đọc lại bằng DeepSeek</Button>
            </Popconfirm>
          )}
        </div>
        {!draft && !scanning && <Button onClick={() => scan(file, false)}>Thử đọc lại</Button>}
        {draft && !scanning && (
          <>
            <div className='bill-fields'>
              <label>
                Ngày nhập
                <DatePicker
                  format='DD/MM/YYYY'
                  placeholder='Chọn ngày nhập'
                  value={draft.purchaseDate ? dayjs(draft.purchaseDate) : null}
                  status={!draft.purchaseDate ? 'error' : undefined}
                  maxDate={dayjs(vietnamDateKey(new Date()))}
                  onChange={day => setDraft({ ...draft, purchaseDate: day?.format('YYYY-MM-DD') ?? null })}
                />
              </label>
              <label>
                Nguồn tiền
                <Select options={PURCHASE_FUNDING_SOURCE_OPTIONS} value={funding} onChange={setFunding} />
              </label>
              <label>
                Nhà cung cấp
                <Input value={draft.supplier ?? ''} onChange={e => setDraft({ ...draft, supplier: e.target.value })} />
              </label>
              <label>
                Số hóa đơn
                <Input value={draft.invoiceNumber ?? ''} onChange={e => setDraft({ ...draft, invoiceNumber: e.target.value })} />
              </label>
            </div>
            {draft.warnings.map(warning => (
              <Text type='warning' key={warning}>
                {warning}
              </Text>
            ))}
            {draft.lines.map((line, index) => (
              <ReceiptRow
                key={index}
                line={line}
                index={index}
                options={options}
                existing={items.find(item => itemId(item) === line.ingredientId)}
                update={patch => changeLine(index, patch)}
                remove={() => setDraft({ ...draft, lines: draft.lines.filter((_, i) => i !== index) })}
              />
            ))}
            <Button
              type='dashed'
              icon={<PlusOutlined />}
              disabled={draft.lines.length >= 40}
              onClick={() => setDraft({ ...draft, lines: [...draft.lines, emptyLine] })}>
              Thêm dòng bị thiếu
            </Button>
          </>
        )}
      </div>
    </Drawer>
  );
}

function ReceiptRow({
  line,
  index,
  existing,
  options,
  update,
  remove,
}: {
  line: BillLine;
  index: number;
  existing?: BillItem;
  options: { label: string; value: string | undefined }[];
  update: (patch: Partial<BillLine>) => void;
  remove: () => void;
}) {
  const item = existing ?? line;
  const incomplete =
    !line.packageCount ||
    line.totalAmount == null ||
    (!existing && (!line.itemName.trim() || !line.purchaseUnit?.trim() || !line.packageQuantity || !line.costUnit?.trim() || !line.category));
  const [editing, setEditing] = useState(incomplete);
  return (
    <Card size='small' className='surface-card'>
      <div className='bill-review'>
        <div className='bill-row'>
          <Tag color={existing ? 'green' : 'blue'}>{existing ? 'Có sẵn' : 'Sẽ tạo mới'}</Tag>
          <Space>
            <Button size='small' type='text' icon={<EditOutlined />} aria-expanded={editing} onClick={() => setEditing(!editing)}>
              {editing ? 'Thu gọn' : 'Sửa'}
            </Button>
            <Button size='small' type='text' danger icon={<DeleteOutlined />} aria-label={'Bỏ dòng ' + (index + 1)} onClick={remove} />
          </Space>
        </div>
        <Text strong>
          {index + 1}. {existing?.name || line.itemName || 'Mặt hàng'}
        </Text>
        {existing && existing.name !== line.itemName && <Text type='secondary'>Trên bill · {line.itemName}</Text>}
        <div className='bill-row'>
          <Text>
            {line.packageCount ?? '—'} {item.purchaseUnit} {item.packageQuantity ? '(' + formatNumber(item.packageQuantity) + ' ' + item.costUnit + ')' : ''}
            {line.packageCount && line.totalAmount != null ? ' × ' + formatVnd(line.totalAmount / line.packageCount) : ''}
          </Text>
          <Text strong>{line.totalAmount == null ? '—' : formatVnd(line.totalAmount)}</Text>
        </div>
        {incomplete && <Text type='warning'>Cần bổ sung thông tin trước khi nhập.</Text>}
        {line.warnings.map(warning => (
          <Text type='warning' key={warning}>
            {warning}
          </Text>
        ))}
        {editing && (
          <>
            <Select
              aria-label={'Danh mục dòng ' + (index + 1)}
              showSearch={{ optionFilterProp: 'label' }}
              options={options}
              value={line.ingredientId ?? ''}
              onChange={id => update({ ingredientId: id || null })}
            />
            {existing ? (
              <Text type='secondary'>
                1 {existing.purchaseUnit} = {formatNumber(existing.packageQuantity)} {existing.costUnit}
              </Text>
            ) : (
              <div className='bill-fields'>
                <label className='bill-wide'>
                  Tên hàng mới
                  <Input value={line.itemName} onChange={e => update({ itemName: e.target.value })} />
                </label>
                <label>
                  Nhóm
                  <Select
                    options={INGREDIENT_CATEGORIES.map(value => ({ value, label: value }))}
                    value={line.category}
                    onChange={category => update({ category })}
                  />
                </label>
                <label>
                  Đơn vị mua
                  <Input placeholder='lon, gói…' value={line.purchaseUnit ?? ''} onChange={e => update({ purchaseUnit: e.target.value })} />
                </label>
                <label>
                  Lượng mỗi đơn vị
                  <InputNumber min={0} value={line.packageQuantity} onChange={packageQuantity => update({ packageQuantity })} />
                </label>
                <label>
                  Đơn vị quy đổi
                  <Input placeholder='g, ml…' value={line.costUnit ?? ''} onChange={e => update({ costUnit: e.target.value })} />
                </label>
              </div>
            )}
            <div className='bill-fields'>
              <label>
                Số lượng mua
                <InputNumber min={0} value={line.packageCount} onChange={packageCount => update({ packageCount })} />
              </label>
              <label>
                Thành tiền
                <InputNumber
                  min={0}
                  precision={0}
                  formatter={formatVndInput}
                  parser={parseVndInput}
                  value={line.totalAmount}
                  onChange={totalAmount => update({ totalAmount })}
                />
              </label>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
