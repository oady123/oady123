// ألوان الهوية البصرية لسوق مأرب (مستخرجة من الشعار المعتمد)
export const colors = {
  primary: '#1565C0', // الأزرق الأساسي
  primaryDark: '#0B3D91',
  primarySoft: '#E8F0FB',
  action: '#2E9E3E', // الأخضر للأزرار والإجراءات الإيجابية
  actionDark: '#237A2F',
  background: '#FFFFFF', // الأبيض للخلفيات
  surfaceMuted: '#F3F5F8', // الرمادي الفاتح للعناصر الثانوية
  border: '#E3E8EF',
  text: '#1B2430',
  textMuted: '#6B7785',
  danger: '#D93025',
  warning: '#F29900',
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const fonts = {
  regular: 'Cairo_400Regular',
  semibold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
} as const;
