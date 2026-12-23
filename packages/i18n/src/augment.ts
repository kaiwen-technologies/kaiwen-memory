import type { en } from './catalogs/en';
import type { previewEn } from './catalogs/preview-en';
import type { productEn } from './catalogs/product/en';

// Typed translation keys: `t('wrong.key')` fails type-checking (missing-key detection at compile time).
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    // the preview and prototype strings are typed here but only bundled with them (see preview.ts, product.ts)
    resources: {
      translation: typeof en & { preview: typeof previewEn; product: typeof productEn };
    };
    returnNull: false;
  }
}
