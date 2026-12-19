import type { projectsEn } from "../en/projects";
import type { DeepString } from "../../types";

/** Turkish strings of the projects feature (exactly the keys of the English source). */
export const projectsTr: DeepString<typeof projectsEn> = {
  title: "Projeler",
  description:
    "Bir çalışma alanındaki projeler ve belleğin onlar hakkında bildikleri.",
  backToList: "Tüm projeler",
  caption: "{{name}} projeleri",
  activeProject: "Etkin proje",
  setActive: "{{name}} projesini etkin proje yap",
  countUnknown: "Bilinmiyor",
  partialCounts:
    "Sayılara yalnızca çalışma alanında en son güncellenen {{count}} bellek dahildir.",
  redactedTitle: "Karartılmış kayıt",
  noMatchTitle: "Eşleşen proje yok",
  noMatchBody: "Aramayı değiştirin veya başka bir çalışma alanı seçin.",
  col: {
    name: "Proje",
    workspace: "Çalışma alanı",
    memories: "Bellekler",
    created: "Oluşturulma",
    actions: "İşlemler",
  },
  filters: {
    label: "Proje filtreleri",
    workspace: "Çalışma alanı",
    search: "Projelerde ara",
    searchPlaceholder: "Ada veya tanımlayıcıya göre ara",
    clear: "Aramayı temizle",
    reset: "Filtreleri sıfırla",
    summary: "{{name}} çalışma alanının projeleri gösteriliyor",
  },
  unsupported: {
    title: "Burada desteklenmiyor",
    body: "Bu prototip projeleri yalnızca okur. Arka plan API’si proje oluşturabilir ama bu demo bunu sunmaz; yeniden adlandırma, arşivleme ve taşıma için hiçbir API işlemi yoktur.",
    items: {
      create: "Proje oluşturma",
      rename: "Proje yeniden adlandırma",
      archive: "Proje arşivleme",
      move: "Bellekleri projeler arasında taşıma",
    },
  },
  detail: {
    id: "Tanımlayıcı",
    many: "{{count}} veya daha fazla",
  },
  rules: {
    title: "Kısıtlar ve kararlar",
    description: "Bu proje için kaydedilmiş etkin kararlar ve tercihler.",
    decision: "Kararlar",
    preference: "Tercihler ve kurallar",
    none: "Kayıt yok.",
    note: "Bellek modelinde ayrı bir kısıt türü yoktur: en yakın karşılık olarak tercihler gösterilir.",
  },
  memories: {
    title: "Bu projenin bellekleri",
    description:
      "Türe, duruma veya metne göre süzün. Liste küçük sayfalar halinde yüklenir.",
    filters: "Bellek filtreleri",
    search: "Bu belleklerde ara",
    kind: "Tür",
    status: "Durum",
    allKinds: "Tüm türler",
    allStatuses: "Tüm durumlar",
    summary: "{{count}} bellek gösteriliyor",
    caption: "Bu projenin bellekleri",
    emptyTitle: "Eşleşen bellek yok",
    emptyBody: "Bu projede geçerli filtrelere uyan bellek yok.",
    capped:
      "Yalnızca eşleşen ilk {{count}} bellek gösteriliyor. Diğerlerini görmek için filtreleri daraltın.",
    col: { title: "Başlık", updated: "Güncellenme" },
  },
  activity: {
    title: "Son etkinlik",
    description:
      "Bu projedeki son değişiklikler, oturumlar ve çalışan ajanlar.",
    changes: "Son değişiklikler",
    noChanges: "Henüz değişiklik yok.",
    sessions: "Oturumlar",
    noSessions: "Bu proje için oturum yok.",
    agents: "İlişkili ajanlar",
    noAgents: "Bu proje üzerinde çalışan ajan yok.",
  },
  toast: {
    active: "{{name}} artık etkin proje",
  },
};
