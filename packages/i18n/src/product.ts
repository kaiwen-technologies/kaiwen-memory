import type { i18n } from 'i18next';
import { productEn } from './catalogs/product/en';
import { productTr } from './catalogs/product/tr';

export { productEn, productTr };

/**
 * Registers the product-prototype strings under the `product` key of an i18n instance. Only the prototype imports
 * this module (through the `@kaiwen-technologies/i18n/product` entry point), so these strings are absent from
 * production bundles that exclude the prototype. Idempotent.
 */
export function registerProductCatalogs(instance: i18n): void {
  instance.addResourceBundle('en', 'translation', { product: productEn }, true, true);
  instance.addResourceBundle('tr', 'translation', { product: productTr }, true, true);
}
