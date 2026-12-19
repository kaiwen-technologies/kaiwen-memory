import type { workspacesEn } from "../en/workspaces";
import type { DeepString } from "../../types";

/** Turkish strings of the workspaces feature (exactly the keys of the English source). */
export const workspacesTr: DeepString<typeof workspacesEn> = {
  title: "Çalışma alanları",
  description: "Aralarında geçiş yapabileceğiniz bellek kasaları.",
  simulatedNote:
    "Oluşturma ve düzenleme bellekte simüle edilir: hiçbir şey saklanmaz, hiçbir klasöre veya dosyaya dokunulmaz ve oluşturulan bir çalışma alanı etkin çalışma alanı olamaz.",
  new: "Yeni çalışma alanı (simüle)",
  active: "Etkin",
  isActive: "Etkin çalışma alanı",
  notActive: "Etkin değil",
  simulatedBadge: "Simüle",
  editedBadge: "Düzenlendi (simüle)",
  simulatedCreator: "Siz (simüle)",
  caption: "Çalışma alanları",
  backToList: "Tüm çalışma alanları",
  select: "{{name}} çalışma alanını etkin yap",
  edit: "{{name}} çalışma alanını düzenle (simüle)",
  col: {
    name: "Ad",
    id: "Tanımlayıcı",
    created: "Oluşturulma",
    createdBy: "Oluşturan",
    actions: "İşlemler",
  },
  scope: {
    all: "Tüm çalışma alanları",
    active: "Yalnızca etkin",
    others: "Etkin olmayanlar",
    simulated: "Yalnızca simüle edilenler",
  },
  filters: {
    label: "Çalışma alanı filtreleri",
    search: "Çalışma alanlarında ara",
    searchPlaceholder: "Ada veya tanımlayıcıya göre ara",
    clear: "Aramayı temizle",
    scope: "Göster",
    reset: "Filtreleri sıfırla",
    summary: "{{count}} çalışma alanı gösteriliyor",
  },
  noMatchTitle: "Eşleşen çalışma alanı yok",
  noMatchBody:
    "Daha fazla çalışma alanı görmek için aramayı veya filtreyi değiştirin.",
  detail: {
    simulatedBody:
      "Simüle edilmiş bir çalışma alanı. Projesi, belleği veya üyesi yoktur ve demoyu sıfırlayana kadar var olur.",
    status: "Durum",
    projects: "Projeler",
    associations: "Bellek ilişkileri",
    associationsBody:
      "Bu çalışma alanına kaç bellek kaydının ait olduğu (sentetik demo sayıları).",
    truncated: "Yalnızca en son güncellenen {{count}} bellek sayıldı.",
    total: "Bellekler",
    byKind: "Türe göre bellekler",
    byProject: "Projeye göre bellekler",
    kind: "Tür",
    project: "Proje",
    memories: "Bellekler",
    noProject: "Proje yok",
    openMemories: "Etkin çalışma alanının belleklerini aç",
    members: "Yetkili kimlikler",
    membersBody: "Oluşturan kişi ve bu çalışma alanına erişimi olan ajanlar.",
    noMembers: "Gösterilecek yetkili kimlik yok.",
    owner: "Oluşturan",
  },
  dialog: {
    createTitle: "Yeni çalışma alanı (simüle)",
    editTitle: "Çalışma alanını düzenle (simüle)",
    description:
      "Çalışma alanına bir ad ve isterseniz kısa bir açıklama verin.",
    simulatedNote:
      "Simüle: sonuç yalnızca bu oturum için bellekte tutulur. Hiçbir dosya, klasör veya kasa oluşturulmaz.",
    name: "Ad",
    nameHint:
      "{{min}} ile {{max}} karakter arası. Diğer çalışma alanı adlarından farklı olmalıdır.",
    required: "(zorunlu)",
    descriptionLabel: "Açıklama",
    descriptionHint: "İsteğe bağlı, en fazla {{max}} karakter.",
    cancel: "Vazgeç",
    create: "Oluştur (simüle)",
    save: "Kaydet (simüle)",
    close: "Kapat",
    errors: {
      required: "Bir ad girin.",
      tooShort: "Ad çok kısa.",
      tooLong: "Ad çok uzun.",
      duplicate: "Başka bir çalışma alanı bu ada sahip.",
      descriptionTooLong: "Açıklama çok uzun.",
    },
  },
  toast: {
    activated: "{{name}} artık etkin çalışma alanı",
    activatedBody: "Önceki çalışma alanının önbelleğe alınmış verileri atıldı.",
    created: "{{name}} çalışma alanı oluşturuldu (simüle)",
    edited: "{{name}} çalışma alanı güncellendi (simüle)",
    simulated: "Yalnızca bu oturum etkilenir. Hiçbir şey saklanmadı.",
  },
};
