import type { conflictsEn } from '../en/conflicts';
import type { DeepString } from '../../types';

/** Turkish strings of the conflicts feature (exactly the keys of the English source). */
export const conflictsTr: DeepString<typeof conflictsEn> = {
  title: 'Çakışmalar',
  description: 'Birbiriyle uyuşmayan ve karar bekleyen değişiklikler.',
  notice: {
    title: 'Deneysel ve simüle',
    body: 'Çakışmalar, deneysel olan ve API ile sunulmayan dallardan gelir. Buradaki çözümler yalnızca sentetik demo verisini değiştirir. Hiçbir şey birleştirilmez ve gerçek hiçbir şey yazılmaz.',
  },
  filter: {
    label: 'Çakışmaları göster',
    all: 'Tüm çakışmalar',
    open: 'Yalnızca açık olanlar',
    resolved: 'Yalnızca çözülenler',
  },
  list: {
    title: 'Çakışmalar',
    caption: 'Bu çalışma alanının çakışmaları',
    memory: 'Bellek',
    branch: 'Dal',
    field: 'Alan',
    state: 'Durum',
    select: '{{memory}} üzerindeki çakışmayı göster',
    selected: 'seçili',
    empty: 'Bu süzgece uyan çakışma yok.',
    redactedMemory: 'Karartılmış bellek',
  },
  fields: {
    content: 'İçerik',
    title: 'Başlık',
  },
  states: {
    open: 'Açık',
    resolved: 'Çözüldü',
  },
  detail: {
    title: '{{memory}} üzerindeki çakışma',
    none: 'Sürümlerini karşılaştırmak için bir çakışma seçin.',
    branch: '{{branch}} dalı, {{field}} alanı',
    base: 'Taban',
    current: 'Güncel (ana dal)',
    incoming: 'Gelen (dal)',
    revision: '{{revision}}. revizyon',
    changed: 'Tabandan sonra değişti',
    unchanged: 'Tabanla aynı',
    baseUnavailable: 'Taban sürümü kullanılamıyor.',
    threeWay: 'Taban, güncel ve gelen sürümlerin üç yönlü karşılaştırması',
    rule: 'İki taraf da aynı alanı değiştirdi; bu yüzden bir kişinin karar vermesi gerekir. Hiçbir şey kendiliğinden birleştirilmez.',
    redactedTitle: 'Karartılmış içerik',
    redactedBody:
      'Sahibi bu belleği karaladı. Bu çakışmanın sürümleri gösterilmez, geri getirilemez ve çakışma burada çözülemez.',
  },
  resolve: {
    title: 'Simüle çözüm',
    legend: 'Tutulacak sürümü seçin',
    keepCurrent: 'Güncel sürümü koru (ana dal)',
    takeIncoming: 'Gelen sürümü al (dal)',
    manual: 'Birleşik bir sürümü düzenleme bu prototipte yoktur.',
    apply: 'Çözümü uygula (simüle)',
    applying: 'Uygulanıyor',
    done: 'Çözüldü (simüle): {{choice}}.',
    doneToast: 'Çakışma yalnızca demoda çözüldü',
    resolvedWith: '{{choice}} sürüm korunarak çözüldü (simüle).',
    choiceMain: 'güncel',
    choiceBranch: 'gelen',
    pick: 'Önce bir sürüm seçin.',
    errorTimeout:
      'Onay gelmedi, bu yüzden sonuç bilinmiyor. Yeniden denemeden hiçbir şey uygulanmaz; yeniden deneme aynı idempotency anahtarını gönderir ve iki kez uygulanamaz.',
    errorForbidden: 'Çakışmaları çözme yetkiniz yok.',
    errorStale: 'Bu çakışma zaten çözüldü. Sonucu görmek için listeyi yenileyin.',
    errorOther: 'Çözüm başarısız oldu ({{code}}). Yeniden deneyebilirsiniz.',
  },
};
