import type { branchesEn } from '../en/branches';
import type { DeepString } from '../../types';

/** Turkish strings of the branches feature (exactly the keys of the English source). */
export const branchesTr: DeepString<typeof branchesEn> = {
  title: 'Dallar',
  description: 'Daha sonra birleştirilebilen deneysel değişiklik çizgileri.',
  notice: {
    title: 'Deneysel ve sentetik',
    body: 'Dallar ve üç yönlü birleştirme yalnızca hizmetin içinde bulunur (ADR-0054, önerilen). Henüz hiçbir API işlemi bunları sunmaz; bu yüzden bu ekran uydurma demo verisi gösterir ve burada hiçbir şey gerçek bir kasayı değiştiremez.',
  },
  list: {
    title: 'Dallar',
    caption: 'Bu çalışma alanının dalları',
    name: 'Dal',
    state: 'Durum',
    ahead: 'İleride',
    behind: 'Geride',
    created: 'Oluşturulma',
    select: '{{name}} dalını göster',
    selected: 'seçili',
    empty: 'Bu çalışma alanında dal yok.',
  },
  states: {
    open: 'Açık',
    merged: 'Birleştirildi',
    abandoned: 'Terk edildi',
  },
  detail: {
    title: '{{name}} dalı',
    views: 'Dal ayrıntıları',
    overview: 'Genel bakış',
    history: 'Geçmiş',
    merge: 'Birleştirme önizlemesi',
    base: 'Taban işlemi',
    head: 'Uç işlemi',
    createdBy: 'Oluşturan',
    createdAt: 'Oluşturulma',
    changed: 'Bu dalda değişen bellek kayıtları',
    noChanged: 'Bu dalda değişen bellek kaydı yok.',
    commit: '{{seq}}. işlem ({{id}})',
    commitUnknown: 'Yüklenen geçmişte yok',
    redactedMemory: 'Karartılmış bellek',
    none: 'Ayrıntılarını görmek için bir dal seçin.',
  },
  divergence: {
    title: 'Ana daldan ayrışma',
    description:
      'Sentetik taslak: dal noktasından beri ana daldaki işlemler (daireler) ve daldaki işlemler (kareler). Her birinden en fazla {{cap}} tanesi çizilir.',
    svgLabel: '{{name}} ayrışması: ana dalın {{ahead}} ileride ve {{behind}} geride',
    main: 'ana',
    branch: 'dal',
    basePoint: 'dal noktası',
    more: '+{{count}}',
    summary: 'Ana dalın {{ahead}} işlem ilerisinde, {{behind}} işlem gerisinde.',
  },
  history: {
    title: 'Dal geçmişi',
    caption: 'Dal noktası ile dal ucu arasındaki işlemler',
    seq: 'İşlem',
    message: 'İleti',
    author: 'Yazar',
    when: 'Ne zaman',
    empty: 'Bu dal için listelenen işlem yok.',
    incomplete:
      'Eksik: dal noktası veya ucu, yüklenen en yeni {{limit}} işlemin içinde değil; bu liste kısmi olabilir.',
  },
  merge: {
    title: 'Birleştirme önizlemesi',
    intro:
      'Önizleme, değişen her bellek için taban, güncel ana dal ve gelen dalı karşılaştırır. Hiçbir şey yazmaz.',
    memory: 'Bellek',
    outcome: 'Sonuç',
    clean: 'Çakışma bulunmadı (simüle)',
    conflictOpen: 'Çakışma: karar gerekiyor',
    conflictResolved: 'Çakışma çözüldü (simüle)',
    resultClean: 'Simüle sonuç: bu dal çakışmasız birleşirdi.',
    resultBlocked: 'Simüle sonuç: çözülmemiş {{count}} çakışma birleştirmeyi engellerdi.',
    resultClosed: 'Bu dal {{state}}; birleştirilemez.',
    action: 'Dalı birleştir',
    disabled:
      'Birleştirme bu prototipte devre dışıdır. Hizmette deneyseldir ve API ile sunulmaz; ekran birleştirmeyi önizleyebilir ama asla çalıştıramaz.',
    openConflicts: 'Çakışmaları incele',
    caption: 'Değişen bellek kayıtlarının birleştirme önizlemesi',
  },
};
