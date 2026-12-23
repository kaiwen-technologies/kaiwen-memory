import type { backupEn } from '../en/backup';
import type { DeepString } from '../../types';

/** Turkish strings of the backup feature (exactly the keys of the English source). */
export const backupTr: DeepString<typeof backupEn> = {
  title: 'Yedekleme ve dışa aktarma',
  description:
    'Yedek durumu, geçmişi, bir dışa aktarmanın neler içerdiği ve geri yüklemenin nasıl çalıştığı.',
  boundary: {
    title: 'Yedekleme ve geri yükleme bu arayüzün dışında çalışır',
    body: 'Yedek oluşturmak sahip kimlik bilgisini gerektirir; geri yükleme ise hizmet durdurulmuşken komut satırında, yalnızca sahibin yapabildiği çevrimdışı bir işlemdir. Bu ekran hiçbir yedeği oluşturmaz, geri yüklemez, üzerine yazmaz veya silmez ve hiçbir komut çalıştırmaz. Buradaki tek eylem olan yedek doğrulama simüle edilmiştir.',
  },
  status: {
    title: 'Yedek durumu',
    description: 'Demo kasasının sentetik yedek geçmişi.',
    latest: 'Son yedek',
    latestValue: '{{when}} ({{date}})',
    count: 'Listelenen yedek',
    verified: 'Doğrulanmış yedek',
    unverified: 'Doğrulanmamış veya başarısız',
    none: 'Henüz yedek yok.',
    noneBody: 'Aşağıda gösterilen komut satırı aracıyla bir tane oluşturun.',
    latestUnverified: 'Son yedek doğrulanmadı.',
    latestFailed: 'Son yedeğin doğrulaması başarısız oldu.',
    latestVerified: 'Son yedek doğrulandı.',
  },
  history: {
    title: 'Yedek geçmişi',
    description: 'Sentetik yedekler. Boyutlar ve sayılar ölçüm değil, demo değerleridir.',
    table: 'Yedek geçmişi',
    id: 'Yedek',
    created: 'Oluşturuldu',
    kind: 'Tür',
    size: 'Boyut',
    memories: 'Bellekler',
    commits: 'Kayıtlar',
    schema: 'Şema',
    verified: 'Doğrulama',
    action: 'Eylem',
    manual: 'Elle',
    scheduled: 'Zamanlanmış',
    verifiedYes: 'Doğrulandı',
    verifiedNo: 'Doğrulama başarısız',
    verifiedUnknown: 'Doğrulanmadı',
    verify: 'Doğrula (simüle)',
    verifyFor: '{{id}} yedeğini doğrula (simüle)',
    verifying: 'Doğrulanıyor',
    verifiedToast: '{{id}} yedeği doğrulandı (simüle).',
    verifyFailed: '{{id}} yedeği doğrulanamadı.',
    verifyFailedBody: 'Hiçbir şey uygulanmadı. Hata kodu: {{code}}. Tekrar deneyin.',
    simulatedNote:
      'Buradaki doğrulama simüledir: demo kaydını doğrulanmış olarak işaretler ve hiçbir dosyayı denetlemez.',
    empty: 'Listelenecek yedek yok.',
  },
  export: {
    title: 'Bir dışa aktarma neleri içerir',
    description: 'Yedek, kasanın bir seçimi değil, tam bir anlık görüntüsüdür.',
    contains: 'İçerik',
    containsBody:
      'Kasa veritabanının tamamı, bir seçim değil: belleklerin tüm geçmişleri ve kasada onlarla birlikte saklanan kayıtlar. Komut boyutu, şema sürümünü ve bir SHA-256 özetini bildirir.',
    sensitive: 'Hassas kabul edin',
    sensitiveBody:
      'Yedek bellek içeriğini taşır ve sonradan karartılmış metni de içerebilir. Bu uygulama tarafından şifrelenmez. Yedekleri gizli tutun, eski olanları bilinçli olarak silin veya değiştirin; hiçbir zaman otomatik silinmezler.',
    notIncluded: 'Dahil değil',
    notIncludedBody:
      'Geri yükleme yeni kimlik bilgileri verir; bu yüzden anahtarları kurtarmak için yedeğe güvenmeyin.',
  },
  restore: {
    title: 'Geri yükleme ve kurtarma',
    description: 'Geri yükleme korumalı, yalnızca sahibin yapabildiği çevrimdışı bir işlemdir.',
    ownership: 'Sahiplik',
    ownershipBody:
      'Yalnızca kasa sahibi, yerelde ve hizmet durdurulmuşken geri yükleyebilir. Ağ üzerinden geri yükleme yoktur ve bu arayüzden de yapılamaz.',
    safety: 'Tasarım gereği güvenli',
    safetyBody:
      'Geri yükleme yeni bir dizine, yeni kimlik bilgileriyle yazar ve mevcut bir kasanın üzerine asla yazmaz. Kullanımdaki kasayı tazelik referansı olarak kullanır, kayıtlı karartmaları yeniden uygular ve eski, ayrışmış veya doğrulanamayan bir defteri reddeder.',
    recovery: 'Kurtarma adımları',
    recoveryBody:
      'Hizmeti durdurun, seçtiğiniz yedeği yeni bir dizine geri yükleyin, denetleyin, ardından uygulamayı geri yüklenen kasaya yönlendirin. Memnun kalana kadar eski kasayı saklayın.',
    redactions:
      'Bir yedek alındıktan sonra içerik karartıldıysa, o eski yedek içeriği hâlâ taşıyabilir. Bu tür yedekleri kendiniz silin veya değiştirin.',
  },
  commands: {
    title: 'Komut satırı başvurusu',
    description:
      'Kopyalamak için metin olarak gösterilir. Bu demo bunları asla çalıştırmaz ve yollar yer tutucudur.',
    label: 'Terminal',
    copy: 'Komutları kopyala',
    copied: 'Kopyalandı',
    create: 'Yedek oluştur',
    list: 'Kasa dizinindeki yedekleri listele',
    restore: 'Yeni bir dizine geri yükle',
  },
};
