import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { config, isSupabaseConfigured } from './config';

// عميل Supabase للتطبيق. يستخدم المفتاح العام فقط.
// إن لم تُضبط المتغيرات يُنشأ عميل بقيم فارغة ويظهر تنبيه في الشاشة الرئيسية بدل الانهيار.
export const supabase = createClient(
  config.supabaseUrl || 'https://placeholder.supabase.co',
  config.supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

export { isSupabaseConfigured };
