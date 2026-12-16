import type { PropsWithChildren } from 'react';
import { DashboardRevenueOverview } from '@/components/v2/dashboard-revenue-overview';
import { areV2OperationsEnabled } from '@/lib/v2/feature-flag';

export default function DashboardLayout({ children }: PropsWithChildren) {
  const v2Enabled = areV2OperationsEnabled();
  return v2Enabled ? <div className='v2-dashboard-layout'><DashboardRevenueOverview /></div> : children;
}
