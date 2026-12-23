import type { searchEn } from '../en/search';
import type { DeepString } from '../../types';

/** Turkish strings of the search feature (exactly the keys of the English source). */
export const searchTr: DeepString<typeof searchEn> = {
  title: 'Arama',
  description: 'Görmeye yetkili olduğunuz bellek kayıtlarında arayın.',
  experimental: {
    title: 'Sentetik veride sözcük araması',
    body: 'Bu arama başlıklardaki ve içerikteki sözcükleri eşleştirir. Yoğun ve karma erişim arka plan hizmetinde deneyseldir ve burada sunulmaz. Puanlar sentetiktir ve yalnızca sırayı gösterir.',
  },
  form: 'Bellek kayıtlarında ara',
  query: 'Aranan',
  placeholder: 'Bir başlıktan veya içeriğinden sözcükler',
  scope: {
    label: 'Proje',
    allProjects: 'Tüm projeler',
    hint: 'Çalışma alanı üst bölümdeki seçiciyi izler. Sonuçlar görmeye yetkili olmadığınız bellek kayıtlarını asla içermez.',
  },
  filters: { kind: 'Tür', allKinds: 'Tüm türler' },
  submit: 'Ara',
  start: {
    title: 'Bellek kayıtlarında arayın',
    body: 'Bu sözcükleri içeren bellek kayıtlarını bulmak için sözcükler girin.',
  },
  cancel: 'Aramayı iptal et',
  cancelled: 'Arama iptal edildi.',
  again: 'Yeniden ara',
  empty: {
    title: 'Sonuç yok',
    body: 'Hiçbir bellek kaydı bu sözcükleri içermiyor. Başka sözcükler veya başka bir proje deneyin.',
    kindTitle: 'Bu sayfada bu türde sonuç yok',
    kindBody: 'Başka bir tür seçin veya sonraki sayfaya bakın.',
  },
  count: '{{page}}. sayfada {{shown}} sonuç.',
  kindNote: 'Tür süzgeci yalnızca bu sayfaya uygulanır.',
  results: 'Arama sonuçları',
  pagination: 'Sonuç sayfaları',
  previous: 'Önceki sayfa',
  next: 'Sonraki sayfa',
  page: 'Sayfa {{page}}',
  detail: { label: 'Sonuç ayrıntısı', open: 'Bellek kaydını aç' },
  detailFor: '{{title}} ayrıntıları',
  showDetail: 'Ayrıntıları göster',
  hideDetail: 'Ayrıntıları gizle',
  source: 'Kaynak: {{source}}',
  score: 'Sentetik göreli puan: en iyi eşleşmenin {{percent}} kadarı',
};
