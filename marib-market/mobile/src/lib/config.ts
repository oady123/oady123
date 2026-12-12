// إعدادات عامة. القيم السرية لا تُوضع هنا أبداً.
// المفتاح العام (anon) آمن للتطبيق لأن حماية البيانات تتم عبر Row Level Security.
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  appName: 'سوق مأرب',
} as const;

export const isSupabaseConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
