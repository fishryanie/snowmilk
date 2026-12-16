import type { ThemeConfig } from "antd";
import type { CSSProperties } from "react";
import { DEFAULT_BUSINESS_PROFILE, type BusinessProfile } from "./business-profile";

// The business profile is shared with the storefront. Keep the admin palette
// independent of those defaults while respecting explicitly customized colors.
export const palette = {
  canvas: "#f5f7fa",
  surface: "#ffffff",
  surfaceSoft: "#f8fafc",
  vanilla: "#ffe9c5",
  sky: "#63b2e3",
  ice: "#e5f4fc",
  iceHover: "#d5edfa",
  ink: "#192f42",
  secondary: "#3e566b",
  muted: "#5c7083",
  subtle: "#74899c",
  line: "#e3e9ef",
  border: "#d3dde7",
  primary: "#006fa8",
  sidebar: "#00416c",
  success: "#08786c",
  warning: "#9d5810",
  danger: "#bc3f45",
  expense: "#e8a64c",
};

export function uiColors({ brandColors }: BusinessProfile) {
  const defaults = DEFAULT_BUSINESS_PROFILE.brandColors;
  return {
    ...palette,
    primary: brandColors.terracotta === defaults.terracotta ? palette.primary : brandColors.terracotta,
    canvas: brandColors.cream === defaults.cream ? palette.canvas : brandColors.cream,
    success: brandColors.green === defaults.green ? palette.success : brandColors.green,
    ink: brandColors.ink === defaults.ink ? palette.ink : brandColors.ink,
  };
}

export function themeVariables(profile: BusinessProfile): CSSProperties {
  const colors = uiColors(profile);
  return {
    "--canvas": colors.canvas,
    "--surface": colors.surface,
    "--surface-soft": colors.surfaceSoft,
    "--ink": colors.ink,
    "--secondary": colors.secondary,
    "--muted": colors.muted,
    "--subtle": colors.subtle,
    "--line": colors.line,
    "--border": colors.border,
    "--brand": colors.primary,
    "--sidebar": colors.sidebar,
    "--success": colors.success,
    "--amber": colors.warning,
    "--danger": colors.danger,
    "--expense": colors.expense,
    "--vanilla": colors.vanilla,
    "--sky": colors.sky,
    "--ice": colors.ice,
  } as CSSProperties;
}

export function adminTheme(profile: BusinessProfile): ThemeConfig {
  const c = uiColors(profile);
  const border = {
    hoverBorderColor: c.sky,
    activeBorderColor: c.primary,
  };
  const focus = "color-mix(in srgb, var(--brand) 12%, transparent)";
  const field = { ...border, activeShadow: `0 0 0 3px ${focus}` };
  return {
    token: {
      colorPrimary: c.primary,
      colorLink: c.primary,
      colorPrimaryBg: c.ice,
      colorPrimaryBgHover: c.iceHover,
      controlItemBgActive: c.ice,
      controlItemBgActiveHover: c.iceHover,
      controlItemBgHover: c.surfaceSoft,
      colorInfo: c.primary,
      colorSuccess: c.success,
      colorWarning: c.warning,
      colorError: c.danger,
      colorText: c.ink,
      colorTextHeading: c.ink,
      colorTextSecondary: c.muted,
      colorTextTertiary: c.subtle,
      colorTextQuaternary: c.subtle,
      colorTextPlaceholder: c.subtle,
      colorBgLayout: c.canvas,
      colorBgContainer: c.surface,
      colorBorder: c.border,
      colorBorderSecondary: c.line,
      colorSplit: c.line,
      colorFillAlter: c.surfaceSoft,
      borderRadius: 10,
      borderRadiusLG: 16,
      borderRadiusSM: 7,
      controlHeight: 40,
      controlHeightLG: 44,
      controlHeightSM: 32,
      fontFamily: "var(--font-sans)",
      fontSize: 14,
      fontWeightStrong: 600,
      boxShadowSecondary: "0 8px 26px rgb(20 71 101 / 12%), 0 1px 4px rgb(20 71 101 / 7%)",
    },
    components: {
      Button: {
        fontWeight: 600, contentFontSize: 13, contentFontSizeLG: 14, paddingInline: 16,
        primaryShadow: "0 2px 4px rgb(0 91 143 / 14%)", defaultShadow: "0 1px 2px rgb(20 71 101 / 4%)",
        defaultColor: c.secondary,
      },
      Input: field,
      InputNumber: field,
      DatePicker: field,
      Select: {
        ...border, activeOutlineColor: focus,
        optionSelectedBg: c.ice, optionSelectedColor: c.primary, optionSelectedFontWeight: 600,
        optionActiveBg: c.surfaceSoft, optionHeight: 40, optionPadding: "9px 12px",
      },
      Card: { headerFontSize: 16, headerHeight: 60, bodyPadding: 22, headerPadding: 22 },
      Table: {
        headerBg: c.surfaceSoft, headerColor: c.muted, headerSplitColor: "transparent",
        rowHoverBg: c.surfaceSoft, borderColor: c.line, headerBorderRadius: 0,
        cellPaddingBlockSM: 11, cellPaddingInlineSM: 12, cellFontSizeSM: 13,
        cellPaddingBlock: 14, cellPaddingInline: 16,
      },
      Form: { labelColor: c.secondary, labelFontSize: 13, itemMarginBottom: 20 },
      Tabs: { titleFontSize: 14, horizontalItemGutter: 24 },
      Tag: { defaultBg: c.surfaceSoft, defaultColor: c.secondary },
      Segmented: { trackBg: c.ice, itemSelectedColor: c.primary, itemColor: c.muted },
      Statistic: { titleFontSize: 13, contentFontSize: 24 },
      Drawer: { footerPaddingBlock: 14, footerPaddingInline: 22 },
    },
  };
}
