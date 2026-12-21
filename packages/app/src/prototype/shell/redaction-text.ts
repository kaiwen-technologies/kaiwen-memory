import { useTranslation } from '@kaiwen-technologies/i18n';
import { REDACTED_COMMIT_MESSAGE, REDACTED_CONTEXT_LINE } from '../data';

/**
 * The mock adapter replaces text that would reveal a redacted memory with fixed English sentinels (the same text for
 * every redacted memory, so the withholding itself stays uniform). The sentinels stay the data contract; this hook only
 * localises them for display. Any other text is returned unchanged, so nothing about what is withheld changes.
 */
export function useRedactionText(): (text: string) => string {
  const { t } = useTranslation();
  return (text) => {
    if (text === REDACTED_COMMIT_MESSAGE) return t('product.shell.redaction.commitMessage');
    if (!text.includes(REDACTED_CONTEXT_LINE)) return text;
    return text.split(REDACTED_CONTEXT_LINE).join(t('product.shell.redaction.contextLine'));
  };
}
