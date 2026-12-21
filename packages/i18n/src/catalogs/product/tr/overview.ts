import type { overviewEn } from '../en/overview';
import type { DeepString } from '../../types';

/** Turkish strings of the overview feature (exactly the keys of the English source). */
export const overviewTr: DeepString<typeof overviewEn> = {
  title: 'Genel bakış',
  description: 'Seçili çalışma alanının tek bakışta durumu.',
  systemDetails: 'Sistem ayrıntıları: ajanlar, depolama, dizinleme, işlemler, durum',
  syntheticNote:
    'Bu sayfadaki her sayı, demo verilerinin ürettiği sentetik bir demo değeridir; gerçek bir sistemin ölçümü değildir.',
  unknown: 'Bilinmiyor',
  yes: 'Evet',
  no: 'Hayır',
  partial: 'Sayılara yalnızca en son güncellenen {{count}} bellek dahildir.',
  redactedTitle: 'Karartılmış kayıt',
  noMemoriesTitle: 'Henüz bellek yok',
  noMemoriesBody:
    'Bu çalışma alanında veya projede bellek yok. Sayılar ve grafikler bellek oluşunca görünür.',
  noActivityTitle: 'Henüz etkinlik yok',
  noActivityBody: 'Bu çalışma alanında henüz bir şey olmadı.',
  context: {
    title: 'Etkin çalışma alanı ve proje',
    projects: 'Bu çalışma alanındaki projeler',
  },
  counts: {
    title: 'Bellekler',
    description: 'Etkin çalışma alanı ve proje için duruma göre sayılar (sentetik).',
    total: 'Toplam',
    pinned: 'Sabitlenmiş',
  },
  chart: {
    view: 'Gösterim',
    asChart: 'Grafik',
    asTable: 'Tablo',
    loading: 'Grafik yükleniyor',
  },
  kindChart: {
    title: 'Türe göre bellekler',
    description: '{{workspace}} içinde, proje: {{project}}, her türden bellek sayısı (sentetik).',
    series: 'Bellekler',
    category: 'Tür',
  },
  activityChart: {
    title: 'Zaman içinde etkinlik',
    description: 'Son {{count}} olay arasında günlük olay sayısı (sentetik).',
    series: 'Olaylar',
    category: 'Gün',
  },
  recent: {
    title: 'Son bellek değişiklikleri',
    description: 'En son güncellenen bellekler.',
    open: 'Tüm bellekleri aç',
  },
  agents: {
    title: 'Ajan etkinliği',
    description: 'Çalışma alanının son olayları arasında ajanlara göre olaylar.',
    events: '{{count}} son olay',
    noActivity: 'Planlandı, etkinlik yok',
  },
  storage: {
    title: 'Depolama',
    description: 'Demo kasasının boyutu ve bütünlüğü (sentetik).',
    database: 'Veritabanı',
    wal: 'Yazma öncesi günlük',
    integrity: 'Bütünlük',
    integrityOk: 'Geçti',
    schema: 'Şema sürümü',
    memories: 'Kasadaki bellekler',
    commits: 'Kasadaki kayıtlar (commit)',
    restrictedNote: 'Erişiminiz kısıtlı olduğu için kasa genelindeki toplamlar gizlendi.',
  },
  indexing: {
    title: 'Erişim ve dizinleme',
    description: 'Arama dizininin durumu (sentetik).',
    enabled: 'Dizinleme etkin',
    pending: 'Bekleyen işler',
    failed: 'Başarısız işler',
    stored: 'Dizinlenen kayıtlar',
    state: {
      building: 'Oluşturuluyor',
      active: 'Etkin',
      retired: 'Kullanımdan kalktı',
    },
  },
  operations: {
    title: 'Son işlemler',
    description: 'Çalışma alanında kaydedilen son yazma işlemleri.',
    unrecorded: 'Kaydedilmedi',
    open: 'İşlemler ve kurtarmayı aç',
  },
  system: {
    title: 'Sistem durumu',
    description: 'Demo arka plan hizmetinin sağlığı (simüle).',
    healthy: 'Sağlıklı',
    degraded: 'Dikkat gerekiyor',
    versions: 'API {{api}}, şema {{schema}}',
    checks: 'Tanılama kontrolleri',
    demoNote: 'Demo ortamı: çalışan bir arka plan hizmeti yok ve hiçbir şeye bağlanılmadı.',
  },
};
