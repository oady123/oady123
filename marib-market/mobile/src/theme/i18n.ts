import { I18nManager } from 'react-native';

// التطبيق عربي بالكامل وباتجاه RTL.
// ملاحظة: تطبيق اتجاه RTL على أندرويد يحتاج إعادة تشغيل التطبيق مرة واحدة بعد أول تثبيت.
export function enforceRtl() {
  if (!I18nManager.isRTL) {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }
}
