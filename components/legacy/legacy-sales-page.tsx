'use client';

import {
  BankOutlined, CalendarOutlined, EditOutlined, FilterOutlined, LeftOutlined, PlusOutlined,
  ReloadOutlined, RightOutlined, UnorderedListOutlined, WalletOutlined,
} from '@ant-design/icons';
import { Alert, App, Button, Card, DatePicker, Empty, Form, InputNumber, Modal, Segmented, Select, Skeleton, Space, Table, Tag, Tooltip } from 'antd';
import datePickerLocale from 'antd/es/date-picker/locale/vi_VN';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/vi';
import { useRef, useState } from 'react';
import { SourceModal } from '@/components/finance/add-source';
import type { FinanceSource } from '@/lib/finance-sources';
import { PageHeader } from '@/components/common/page-header';
import { financeMonthRange } from '@/lib/finance';
import { SalesCalendar } from './sales-calendar';
import type { DailyRevenue, RevenueTotals } from '@/lib/sales-history';
import { useApiQuery } from '@/hooks/use-api-data';
import { apiFetch } from '@/lib/api-client';
import { formatDate, formatNumber, formatVnd, formatVndInput, parseVndInput } from '@/lib/formatters';
import { isVietnamDateKey, vietnamDateKey } from '@/lib/vietnam-date';

type SaleFormValues = {
  saleDate: string;
  financeSourceId: string;
  cashReceived: number;
  bankTransferReceived: number;
};
type SaleRecord = SaleFormValues & { _id: string };
type History = {
  sources: FinanceSource[];
  history: SaleRecord[];
  nextCursor: string | null;
  totals: RevenueTotals;
  daily?: DailyRevenue[];
};
type View = 'calendar' | 'list';
type DateRange = [string, string];

function typeColor(id: string) {
  if (id === 'milk-shop') return 'green';
  if (id === 'eboost-salary') return 'blue';
  if (id === 'afternoon-rent') return 'orange';
  const colors = ['purple', 'magenta', 'cyan', 'geekblue', 'volcano'];
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}

function monthRange(month: string): DateRange {
  const { from, to } = financeMonthRange(month);
  return [from, to];
}

function SalesTotals({ totals }: { totals: RevenueTotals }) {
  const total = totals.cashReceived + totals.bankTransferReceived;
  return (
    <section className='sales-totals' aria-label='Tổng theo bộ lọc' aria-live='polite'>
      <div className='sales-summary-label'>
        <h2>Tổng thu nhập</h2>
        <span>{formatNumber(totals.count)} khoản thu</span>
      </div>
      <strong>{formatVnd(total)}</strong>
      <div className='sales-breakdown' aria-hidden>
        {total > 0 ? <span style={{ width: `${totals.cashReceived / total * 100}%` }} /> : null}
      </div>
      <dl>
        <div><dt><WalletOutlined /> Tiền mặt</dt><dd>{formatVnd(totals.cashReceived)}</dd></div>
        <div><dt><BankOutlined /> Chuyển khoản</dt><dd>{formatVnd(totals.bankTransferReceived)}</dd></div>
      </dl>
    </section>
  );
}

function SalesList({ records, today, names, typeTag, onEdit }: {
  records: SaleRecord[];
  today: string;
  names: Map<string, string>;
  typeTag: (id: string) => React.ReactNode;
  onEdit: (record: SaleRecord) => void;
}) {
  return (
    <>
      <Table<SaleRecord>
        size='small'
        className='sales-history-table'
        rowKey='_id'
        rowClassName={record => vietnamDateKey(new Date(record.saleDate)) === today ? 'sales-today' : ''}
        dataSource={records}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: 'Chưa có khoản thu' }}
        columns={[
          {
            title: 'Ngày',
            dataIndex: 'saleDate',
            render: formatDate,
          },
          {
            title: 'Phân loại',
            dataIndex: 'financeSourceId',
            render: typeTag,
          },
          { title: 'Tiền mặt', dataIndex: 'cashReceived', align: 'right', render: formatVnd },
          { title: 'Chuyển khoản', dataIndex: 'bankTransferReceived', align: 'right', render: formatVnd },
          {
            title: 'Tổng tiền',
            key: 'total',
            align: 'right',
            render: (_, record) => <strong>{formatVnd(record.cashReceived + record.bankTransferReceived)}</strong>,
          },
          {
            key: 'edit',
            align: 'center',
            fixed: 'right',
            width: 60,
            render: (_, record) => (
              <Tooltip title='Sửa'>
                <Button
                  type='text'
                  size='small'
                  icon={<EditOutlined />}
                  aria-label={`Sửa ${names.get(record.financeSourceId)} ngày ${formatDate(record.saleDate)}`}
                  onClick={() => onEdit(record)}
                />
              </Tooltip>
            ),
          },
        ]}
      />
      <div className='sales-mobile-history'>
        {records.length ? (
          <div className='sales-mobile-table'>
            <div className='sales-mobile-list-heading' aria-hidden='true'>
              <span>Ngày</span>
              <span>TM / CK (₫)</span>
              <span>Tổng (₫)</span>
            </div>
            <ul className='sales-mobile-list' aria-label='Danh sách thu nhập'>
              {records.map(record => (
                <li className='sales-mobile-row' key={record._id}
                  aria-current={vietnamDateKey(new Date(record.saleDate)) === today ? 'date' : undefined}>
                  <span className='sales-mobile-type'>{typeTag(record.financeSourceId)}</span>
                  <button
                    type='button'
                    className='sales-mobile-edit'
                    aria-label={`Sửa ${names.get(record.financeSourceId)} ngày ${formatDate(record.saleDate)}`}
                    onClick={() => onEdit(record)}>
                    <span className='sales-mobile-date'>
                      {formatDate(record.saleDate).slice(0, 5)} <EditOutlined aria-hidden />
                    </span>
                    <span className='sales-mobile-year'>{formatDate(record.saleDate).slice(6)}</span>
                  </button>
                  <dl className='sales-mobile-amounts'>
                    <div>
                      <dt aria-label='Tiền mặt'>TM</dt>
                      <dd>{formatNumber(record.cashReceived)}</dd>
                    </div>
                    <div>
                      <dt aria-label='Tiền chuyển khoản'>CK</dt>
                      <dd>{formatNumber(record.bankTransferReceived)}</dd>
                    </div>
                  </dl>
                  <strong className='sales-mobile-total' aria-label={`Tổng tiền ${formatVnd(record.cashReceived + record.bankTransferReceived)}`}>
                    {formatNumber(record.cashReceived + record.bankTransferReceived)}
                  </strong>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='Chưa có khoản thu' />
        )}
      </div>
    </>
  );
}

export default function IncomePage({ today }: { today: string }) {
  const { message } = App.useApp();
  const currentMonth = today.slice(0, 7);
  const [view, setView] = useState<View>('calendar');
  const [range, setRange] = useState<DateRange | null>(() => monthRange(currentMonth));
  const month = range?.[0].slice(0, 7) ?? currentMonth;
  const [start, end] = monthRange(month);
  const fullMonth = range?.[0] === start && range[1] === end;
  const first = dayjs(start);
  const [sourceId, setSourceId] = useState<string>();
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const cursor = cursors.at(-1);
  const params = new URLSearchParams({ limit: '50' });
  if (range) {
    params.set('from', range[0]);
    params.set('to', range[1]);
  }
  if (sourceId) params.set('financeSourceId', sourceId);
  if (cursor) params.set('cursor', cursor);
  const history = useApiQuery<History>(`/api/sales?${params}`, { refreshIntervalMs: 0 });
  const [form] = Form.useForm<SaleFormValues>();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SaleRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitting = useRef(false);
  const [addingType, setAddingType] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const nextCursor = history.data?.nextCursor;
  const sources = history.data?.sources ?? [];
  const names = new Map(sources.map(source => [source.id, source.name]));
  const options = sources.map(source => ({ value: source.id, label: source.name }));
  const canSave = !!history.data;

  function changeFilters(dates: DateRange | null, id?: string) {
    setRange(dates);
    setSourceId(id);
    setCursors([null]);
  }

  function changeView(next: View) {
    setView(next);
    if (next === 'calendar') changeFilters([start, end], sourceId);
  }

  function typeTag(id: string) {
    return <Tag className='sales-type' color={typeColor(id)}>{names.get(id) ?? 'Chưa phân loại'}</Tag>;
  }

  function selectCreatedType(source: FinanceSource) {
    void history.mutate(current => {
      if (!current || current.sources.some(item => item.id === source.id)) return current;
      return { ...current, sources: [...current.sources, source] };
    }, { revalidate: false });
    form.setFieldValue('financeSourceId', source.id);
  }

  function openForm(record?: SaleRecord, date?: string) {
    const defaultDate = range && range[0] === range[1] ? range[0] : today;
    form.resetFields();
    form.setFieldsValue({
      financeSourceId: record?.financeSourceId ?? sourceId ?? 'milk-shop',
      saleDate: record ? vietnamDateKey(new Date(record.saleDate)) : date ?? defaultDate,
      cashReceived: record?.cashReceived ?? 0,
      bankTransferReceived: record?.bankTransferReceived ?? 0,
    });
    setEditing(record ?? null);
    setSubmitError(null);
    setOpen(true);
  }

  async function save(values: SaleFormValues) {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      const response = await apiFetch('/api/sales', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing
          ? { ...values, saleId: editing._id, originalSaleDate: editing.saleDate }
          : values),
      });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.message ?? 'Không thể lưu thu nhập.');
      message.success(body.message);
      setOpen(false);
      if (!editing || values.saleDate !== vietnamDateKey(new Date(editing.saleDate)) || values.financeSourceId !== editing.financeSourceId) {
        setCursors([null]);
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Không thể lưu thu nhập.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className='page-wrap sales-page'>
      <PageHeader
        title='Thu nhập'
        description='Ghi nhận tiền mặt và chuyển khoản theo từng nguồn thu.'
        actions={
          <Button type='primary' icon={<PlusOutlined />} disabled={!canSave} onClick={() => openForm()}>
            Thêm thu nhập
          </Button>
        }
      />
      <div className='sales-workspace'>
        <aside className='sales-sidebar'>
          <section className='sales-filters' aria-label='Lọc thu nhập'>
            <div className='sales-filter-heading'>
              <h2><FilterOutlined /> Bộ lọc</h2>
              <Button type='link' size='small' icon={<ReloadOutlined aria-hidden />}
                disabled={fullMonth && month === currentMonth && !sourceId}
                onClick={() => changeFilters(monthRange(currentMonth))}>
                Đặt lại
              </Button>
            </div>
            <div className='sales-field'>
              <label htmlFor='sales-period'>{view === 'calendar' ? 'Tháng' : 'Khoảng ngày'}</label>
              {view === 'calendar' ? (
                <DatePicker
                  id='sales-period'
                  aria-label='Chọn tháng'
                  picker='month'
                  locale={datePickerLocale}
                  format='MM/YYYY'
                  allowClear={false}
                  value={first}
                  onChange={date => { if (date) changeFilters(monthRange(date.format('YYYY-MM')), sourceId); }}
                />
              ) : (
                <DatePicker.RangePicker
                  classNames={{ popup: { root: 'sales-range-popup' } }}
                  aria-label='Khoảng ngày thu nhập'
                  id={{ start: 'sales-period', end: 'sales-period-end' }}
                  locale={datePickerLocale}
                  format='DD/MM/YYYY'
                  placeholder={['Từ ngày', 'Đến ngày']}
                  value={range ? [dayjs(range[0]), dayjs(range[1])] : null}
                  presets={[
                    { label: 'Hôm nay', value: [dayjs(today), dayjs(today)] },
                    { label: '7 ngày qua', value: [dayjs(today).subtract(6, 'day'), dayjs(today)] },
                    { label: 'Tháng này', value: [dayjs(today).startOf('month'), dayjs(today).endOf('month')] },
                  ]}
                  onChange={dates => changeFilters(dates?.[0] && dates[1]
                    ? [dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]
                    : null, sourceId)}
                />
              )}
            </div>
            <div className='sales-field'>
              <label htmlFor='sales-source'>Nguồn thu</label>
              <Select
                id='sales-source'
                aria-label='Nguồn thu'
                placeholder='Tất cả nguồn thu'
                allowClear
                loading={history.loading}
                value={sourceId}
                options={options}
                labelRender={({ label }) => label ?? 'Đang tải…'}
                optionRender={option => typeTag(option.data.value)}
                onChange={id => changeFilters(range, id)}
              />
            </div>
          </section>
          {history.loading ? <Card className='surface-card'><Skeleton active paragraph={{ rows: 3 }} /></Card> : null}
          {history.data && !history.error ? <SalesTotals totals={history.data.totals} /> : null}
        </aside>
        <section className='sales-panel' aria-label='Thu nhập'>
          <div className='sales-toolbar'>
            <div className='sales-navigation'>
              {fullMonth ? (
                <>
                  <Button type='text' icon={<LeftOutlined />} aria-label='Tháng trước'
                    onClick={() => changeFilters(monthRange(first.subtract(1, 'month').format('YYYY-MM')), sourceId)} />
                  <h2>Tháng {first.format('M/YYYY')}</h2>
                  <Button type='text' icon={<RightOutlined />} aria-label='Tháng sau'
                    onClick={() => changeFilters(monthRange(first.add(1, 'month').format('YYYY-MM')), sourceId)} />
                </>
              ) : (
                <h2>{!range ? 'Tất cả các ngày' : range[0] === range[1]
                  ? dayjs(range[0]).format('DD/MM/YYYY')
                  : range.map(date => dayjs(date).format('DD/MM/YYYY')).join(' – ')}</h2>
              )}
              {fullMonth && currentMonth === month ? null : (
                <Button onClick={() => changeFilters(monthRange(currentMonth), sourceId)}>Tháng này</Button>
              )}
            </div>
            <Segmented<View>
              aria-label='Chế độ xem'
              value={view}
              onChange={changeView}
              options={[
                { label: 'Lịch', value: 'calendar', icon: <CalendarOutlined /> },
                { label: 'Danh sách', value: 'list', icon: <UnorderedListOutlined /> },
              ]}
            />
          </div>
          {history.error ? (
            <Alert
              type='error'
              showIcon
              title='Không tải được thu nhập'
              description={history.error.message}
              action={<Button onClick={history.refresh}>Thử lại</Button>}
            />
          ) : !history.data ? (
            <Skeleton active paragraph={{ rows: 8 }} />
          ) : view === 'calendar' ? (
            <SalesCalendar
              month={month}
              today={today}
              daily={history.data.daily ?? []}
              onAdd={date => openForm(undefined, date)}
              onView={date => {
                changeFilters([date, date], sourceId);
                setView('list');
              }}
            />
          ) : (
            <>
              <SalesList
                records={history.data.history}
                today={today}
                names={names}
                typeTag={typeTag}
                onEdit={openForm}
              />
              {nextCursor || cursors.length > 1 ? (
                <Space className='sales-pagination'>
                  <Button disabled={cursors.length === 1} onClick={() => setCursors(current => current.slice(0, -1))}>
                    Trang trước
                  </Button>
                  <span>Trang {cursors.length}</span>
                  <Button
                    disabled={!nextCursor}
                    onClick={() => { if (nextCursor) setCursors(current => [...current, nextCursor]); }}>
                    Trang sau
                  </Button>
                </Space>
              ) : null}
            </>
          )}
        </section>
      </div>
      <Modal
        forceRender={canSave}
        title={editing ? 'Sửa thu nhập' : 'Thêm thu nhập'}
        open={open}
        okText='Lưu'
        cancelText='Hủy'
        confirmLoading={saving}
        cancelButtonProps={{ disabled: saving }}
        closable={!saving}
        mask={{ closable: !saving }}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}>
        <Form form={form} layout='vertical' onFinish={values => save(values)} disabled={saving}>
          <Form.Item
            name='saleDate'
            label='Ngày'
            getValueProps={(value?: string) => ({ value: value ? dayjs(value) : null })}
            normalize={(value: Dayjs | null) => value?.format('YYYY-MM-DD') ?? ''}
            rules={[
              { required: true, message: 'Hãy chọn ngày.' },
              { validator: (_, value) => (isVietnamDateKey(value) ? Promise.resolve() : Promise.reject(new Error('Ngày không hợp lệ.'))) },
            ]}>
            <DatePicker locale={datePickerLocale} format='DD/MM/YYYY' placeholder='Chọn ngày' style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name='financeSourceId' label='Loại' rules={[{ required: true, message: 'Hãy chọn loại thu nhập.' }]}>
            <Select
              placeholder='Chọn loại thu nhập'
              open={typeOpen}
              onOpenChange={setTypeOpen}
              options={options}
              optionRender={option => typeTag(option.data.value)}
              popupRender={menu => (
                <>
                  {menu}
                  <div className='sales-type-footer' onMouseDown={event => event.preventDefault()}>
                    <Button block type='text' icon={<PlusOutlined />}
                      onClick={() => {
                        setTypeOpen(false);
                        setAddingType(true);
                      }}>
                      Thêm loại
                    </Button>
                  </div>
                </>
              )}
            />
          </Form.Item>
          <Form.Item
            name='cashReceived'
            label='Tiền mặt'
            rules={[
              { required: true, message: 'Hãy nhập tiền mặt, có thể nhập 0.' },
              { type: 'integer', min: 0, max: 1_000_000_000_000, message: 'Nhập số tiền nguyên, không âm.' },
            ]}>
            <InputNumber
              min={0}
              max={1_000_000_000_000}
              precision={0}
              step={1000}
              inputMode='numeric'
              formatter={formatVndInput}
              parser={parseVndInput}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name='bankTransferReceived'
            label='Tiền chuyển khoản'
            rules={[
              { required: true, message: 'Hãy nhập tiền chuyển khoản, có thể nhập 0.' },
              { type: 'integer', min: 0, max: 1_000_000_000_000, message: 'Nhập số tiền nguyên, không âm.' },
            ]}>
            <InputNumber
              min={0}
              max={1_000_000_000_000}
              precision={0}
              step={1000}
              inputMode='numeric'
              formatter={formatVndInput}
              parser={parseVndInput}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Form>
        {submitError ? <Alert type='error' showIcon title={submitError} /> : null}
      </Modal>
      {addingType ? <SourceModal direction='income' onCreated={selectCreatedType} onClose={() => setAddingType(false)} /> : null}
    </div>
  );
}
