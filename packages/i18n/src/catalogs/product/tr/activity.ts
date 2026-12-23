import type { activityEn } from '../en/activity';
import type { DeepString } from '../../types';

/** Turkish strings of the activity feature (exactly the keys of the English source). */
export const activityTr: DeepString<typeof activityEn> = {
  title: 'Etkinlik',
  description: 'Bu çalışma alanındaki son değişiklikler, oturumlar ve işlemler.',
  filter: {
    label: 'Etkinlik türü',
    all: 'Tüm türler',
    hint: 'Süzgeç bulunduğunuz sayfaya uygulanır.',
  },
  types: {
    commit: 'Değişiklik',
    session_start: 'Oturum başladı',
    session_end: 'Oturum bitti',
    checkpoint: 'Kontrol noktası',
    context: 'Bağlam',
    operation: 'İşlem',
    backup: 'Yedek',
  },
  empty: {
    title: 'Henüz etkinlik yok',
    body: 'Bu çalışma alanında henüz bir şey olmadı.',
    filteredTitle: 'Burada bu türde etkinlik yok',
    filteredBody: 'Başka bir tür seçin veya sonraki sayfaya bakın.',
  },
  feed: 'Son etkinlikler, en yeni önce',
  pagination: 'Etkinlik sayfaları',
  newer: 'Daha yeni',
  older: 'Daha eski',
  page: 'Sayfa {{page}}',
  open: {
    commit: 'Kaydı (commit) aç: {{title}}',
    session: 'Oturumu aç: {{title}}',
    other: 'İlgili sayfayı aç: {{title}}',
  },
  view: { commit: 'Kaydı görüntüle', session: 'Oturumu görüntüle', other: 'Görüntüle' },
};
