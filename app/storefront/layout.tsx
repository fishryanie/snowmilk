import type { ReactNode } from 'react';
import './storefront.css';

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return <div className="page-wrap storefront-workspace">{children}</div>;
}
