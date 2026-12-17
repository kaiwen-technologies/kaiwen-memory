import type { graphEn } from '../en/graph';
import type { DeepString } from '../../types';

/** Turkish strings of the graph feature (exactly the keys of the English source). */
export const graphTr: DeepString<typeof graphEn> = {
  title: 'Bilgi grafiği',
  description: 'Bellek kayıtlarının birbirleriyle ilişkisi.',
  limits: {
    title: 'Prototip sınırları',
    body: 'Sentetik verinin sınırlı bir taslağı: seçili bir bellek kaydının çevresinde ve en fazla iki ilişki uzağında, en çok {{nodes}} düğüm ve {{edges}} ilişki çizilir. Tam bir grafik görünümü ya da bağımlılık analizi değildir.',
    truncated:
      'Sınırlara ulaşıldığı için bazı bellek kayıtları veya ilişkiler çizilmedi. Tablo, çizilenlerin tam listesini verir.',
  },
  filters: {
    label: 'Grafik süzgeçleri',
    workspace: 'Çalışma alanı süzgeci',
    project: 'Proje süzgeci',
    allProjects: 'Tüm projeler',
    depth: 'Derinlik',
    depthOne: '1 ilişki',
    depthTwo: '2 ilişki',
    showArchived: 'Arşivlenmiş bellek kayıtlarını göster',
    showRedacted: 'Karartılmış bellek kayıtlarını göster',
  },
  views: {
    label: 'Grafik görünümleri',
    diagram: 'Diyagram',
    table: 'Tablo',
  },
  diagram: {
    title: 'Seçili belleğin çevresindeki ilişkiler',
    description:
      'Tanımlayıcıya göre sıralanmış dairesel yerleşim. Seçili bellek ortadadır; bir ilişki uzaktakiler iç halkada, iki ilişki uzaktakiler dış halkadadır.',
    hint: 'Bellek kayıtları arasında gezinmek için ok tuşlarını, seçmek için Enter veya Boşluk tuşunu kullanın. Tablo görünümü aynı kayıtları ve ilişkileri listeler.',
    nodeLabel: '{{title}}, {{kind}}, {{status}}, {{ring}}',
    ringCentre: 'seçili',
    ringOne: 'bir ilişki uzakta',
    ringTwo: 'iki ilişki uzakta',
    redactedNode: 'Karartılmış bellek',
    archivedMark: 'arşivlenmiş',
    selectedNote: 'Seçili bellek: {{title}}',
    empty: 'Bu süzgeçlere uyan bellek kaydı yok.',
  },
  legend: {
    title: 'İlişki türleri',
    direction:
      'Ok, ilişkinin kaynağından hedefine doğrudur. Her türün kendi çizgi biçimi ve adı vardır.',
    sample: '{{kind}} türünün çizgi biçimi',
  },
  inspector: {
    title: 'Seçili bellek',
    none: 'Diyagramdan veya tablodan bir bellek seçin.',
    kind: 'Tür',
    status: 'Durum',
    validity: 'Geçerlilik',
    revision: 'Revizyon',
    project: 'Proje',
    noProject: 'Proje yok',
    redactedTitle: 'Karartılmış bellek',
    redactedBody:
      'Sahibi bu kaydı karalamıştır. Başlığı ve içeriği silinmiştir ve burada asla gösterilmez.',
    relations: 'Bu belleğin ilişkileri',
    noRelations: 'Çizilen bellek kayıtları arasında ilişki yok.',
    outgoing: '{{kind}} {{target}}',
    incoming: '{{source}} bu belleğe {{kind}}',
    open: 'Bellek kayıtlarında aç',
    recenter: 'Diyagramı buraya ortala',
  },
  table: {
    nodesCaption: 'Grafikte çizilen bellek kayıtları',
    edgesCaption: 'Grafikte çizilen ilişkiler',
    title: 'Başlık',
    id: 'Tanımlayıcı',
    kind: 'Tür',
    status: 'Durum',
    ring: 'Uzaklık',
    select: '{{title}} kaydını seç',
    source: 'Kaynak',
    relation: 'İlişki',
    target: 'Hedef',
    redacted: 'Karartılmış',
    selectedRow: 'seçili',
    noEdges: 'Çizilen ilişki yok.',
  },
  announce: {
    selected: '{{title}} seçildi. {{nodes}} bellek ve {{edges}} ilişki gösteriliyor.',
  },
};
