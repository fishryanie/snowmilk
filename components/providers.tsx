"use client";

import { App, ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import "dayjs/locale/vi";
import { adminTheme } from "@/lib/ui-theme";
import { useMemo, type PropsWithChildren } from "react";
import {
  DEFAULT_BUSINESS_PROFILE,
  type BusinessProfile,
} from "@/lib/business-profile";

export function Providers({
  children,
  businessProfile = DEFAULT_BUSINESS_PROFILE,
}: PropsWithChildren<{ businessProfile?: BusinessProfile }>) {
  const theme = useMemo(() => adminTheme(businessProfile), [businessProfile]);
  return (
    <ConfigProvider locale={viVN} theme={theme}>
      <App>{children}</App>
    </ConfigProvider>
  );
}
