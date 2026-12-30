import { DEFAULT_BASE_URL } from '../types';

export interface ManualApiKeyConfig {
  /** اسم وصفي يظهر في التطبيق (اختياري) */
  label?: string;
  /** مفتاح API — اتركه فارغاً إذا كنت تستخدم متغيرات البيئة أو GitHub Secrets */
  key: string;
  /** رابط الخدمة الأساسي (افتراضياً: https://api.unorouter.com/v1) */
  baseUrl?: string;
  /** النموذج الافتراضي لهذا المفتاح (اختياري) */
  defaultModel?: string;
}

/**
 * ضع مفاتيحك الافتراضية هنا إن أردت، مع مراعاة عدم رفع مفاتيح حقيقية حساسة
 * إلى مستودع GitHub عام. للخيار الأكثر أماناً، استخدم:
 * - GitHub Actions Secrets: VITE_UNOROUTER_API_KEY أو VITE_UNOROUTER_API_KEYS
 * - أو ملف محلي .env.local (مستثنى تلقائياً من Git)
 *
 * يدعم التطبيق إضافة أكثر من مفتاح للتحويل الاحتياطي التلقائي عند توقف أحدها.
 */
export const MANUAL_API_KEYS: ManualApiKeyConfig[] = [
  {
    label: 'المفتاح الرئيسي',
    key: '',
    baseUrl: DEFAULT_BASE_URL,
    defaultModel: '',
  },
  // لإضافة مفتاح احتياطي ثانٍ، أزل التعليق وضع مفتاحك:
  // {
  //   label: 'المفتاح الاحتياطي',
  //   key: '',
  //   baseUrl: DEFAULT_BASE_URL,
  //   defaultModel: '',
  // },
];
