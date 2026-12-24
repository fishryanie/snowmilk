import { BankOutlined, WalletOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import dayjs from 'dayjs';
import { formatVnd } from '@/lib/formatters';
import type { DailyRevenue } from '@/lib/sales-history';

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const compactMoney = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });

type Props = {
  month: string;
  today: string;
  daily: DailyRevenue[];
  onView: (date: string) => void;
  onAdd: (date: string) => void;
};

export function SalesCalendar({ month, today, daily, onView, onAdd }: Props) {
  const totals = new Map(daily.map(day => [day.date, day]));
  const first = dayjs(`${month}-01`);
  const offset = (first.day() + 6) % 7;
  const cells = Math.ceil((offset + first.daysInMonth()) / 7) * 7;

  return (
    <div className='sales-calendar' role='group' aria-label='Thu nhập theo ngày'>
      {weekdays.map(label => <span key={label} className='sales-weekday'>{label}</span>)}
      {Array.from({ length: cells }, (_, index) => {
        const day = first.add(index - offset, 'day');
        const date = day.format('YYYY-MM-DD');
        if (!day.isSame(first, 'month')) {
          return <span key={date} className='sales-day sales-day-outside' aria-hidden>{day.date()}</span>;
        }
        const revenue = totals.get(date);
        const cash = formatVnd(revenue?.cashReceived);
        const bank = formatVnd(revenue?.bankTransferReceived);
        const total = formatVnd(revenue?.total);
        const details = revenue ? `Tiền mặt ${cash}, chuyển khoản ${bank}, tổng ${total}` : null;
        const action = revenue ? 'Xem thu nhập' : 'Thêm thu nhập';
        return (
          <Tooltip key={date} title={details} mouseEnterDelay={0.4}>
            <button
              type='button'
              className='sales-day'
              aria-current={date === today ? 'date' : undefined}
              aria-label={`${action} ngày ${day.format('DD/MM/YYYY')}${details ? ', ' + details : ''}`}
              onClick={() => revenue ? onView(date) : onAdd(date)}>
              <span className='sales-day-number'>{day.date()}</span>
              {revenue ? (
                <span className='sales-day-amounts'>
                  <span className='sales-day-cash'>
                    <WalletOutlined aria-hidden />
                    <span>{cash}</span>
                    <span className='sales-day-compact'>{compactMoney.format(revenue.cashReceived)}</span>
                  </span>
                  <span className='sales-day-bank'>
                    <BankOutlined aria-hidden />
                    <span>{bank}</span>
                    <span className='sales-day-compact'>{compactMoney.format(revenue.bankTransferReceived)}</span>
                  </span>
                  <strong className='sales-day-total'>
                    <span>{total}</span>
                    <span className='sales-day-compact'>{compactMoney.format(revenue.total)}</span>
                  </strong>
                </span>
              ) : null}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
