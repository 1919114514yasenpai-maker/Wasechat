export interface AppThemeStyles {
  bgMain: string;
  bgCard: string;
  bgCardInner: string;
  bgInput: string;
  textMuted: string;
  borderMain: string;
  sidebarClass: string;
  headerClass: string;
}

export function buildThemeStyles(theme: string, activeCustomTheme: any): AppThemeStyles {
  const isDark = theme === 'dark';
  return {
    bgMain: activeCustomTheme
      ? isDark
        ? `bg-[${activeCustomTheme.themeConfig.bgDark}] text-[${activeCustomTheme.themeConfig.textDark}]`
        : `bg-[${activeCustomTheme.themeConfig.bgLight}] text-[${activeCustomTheme.themeConfig.textLight}]`
      : isDark
      ? 'bg-[#080c14] text-slate-100'
      : 'bg-[#f1f5f9] text-slate-800',
    bgCard: activeCustomTheme
      ? isDark
        ? `bg-[${activeCustomTheme.themeConfig.headerDark}] text-[${activeCustomTheme.themeConfig.textDark}] border-[#232f42]/40`
        : `bg-[${activeCustomTheme.themeConfig.headerLight}] text-[${activeCustomTheme.themeConfig.textLight}] border-slate-200 shadow-sm`
      : isDark
      ? 'bg-[#101622] border-[#1d273a] text-slate-100'
      : 'bg-white border-slate-200 text-slate-800 shadow-sm',
    bgCardInner: isDark ? 'bg-[#0a0f1d] border-[#1d273a]' : 'bg-slate-50 border-slate-200 shadow-inner',
    bgInput: isDark ? 'bg-[#0a0f1d] border-[#1d273a] text-white' : 'bg-white border-slate-300 text-slate-900',
    textMuted: isDark ? 'text-slate-400' : 'text-slate-500',
    borderMain: isDark ? 'border-[#1d273a]' : 'border-slate-200',
    sidebarClass: isDark ? 'bg-[#0a0f1d] border-[#1d273a] text-white' : 'bg-white border-slate-200 text-slate-800',
    headerClass: activeCustomTheme
      ? isDark
        ? `bg-[${activeCustomTheme.themeConfig.headerDark}] text-[${activeCustomTheme.themeConfig.textDark}] border-[#232f42]/50`
        : `bg-[${activeCustomTheme.themeConfig.headerLight}] text-[${activeCustomTheme.themeConfig.textLight}] border-slate-200`
      : isDark
      ? 'bg-[#101622] border-[#1d273a] text-slate-100'
      : 'bg-white border-slate-200 text-slate-800',
  };
}

export function getCustomThemeInlineStyle(
  theme: string,
  activeCustomTheme: any,
  type: string
): Record<string, any> {
  if (!activeCustomTheme) return {};
  const config = activeCustomTheme.themeConfig;
  if (type === 'primary') return { backgroundColor: config.primary };
  if (type === 'primaryText') return { color: config.primary };
  if (type === 'primaryBorder') return { borderColor: config.primary };
  if (type === 'bg') {
    return {
      backgroundColor: theme === 'dark' ? config.bgDark : config.bgLight,
      color: theme === 'dark' ? config.textDark : config.textLight,
    };
  }
  if (type === 'card') {
    return {
      backgroundColor: theme === 'dark' ? config.headerDark : config.headerLight,
      color: theme === 'dark' ? config.textDark : config.textLight,
    };
  }
  return {};
}
