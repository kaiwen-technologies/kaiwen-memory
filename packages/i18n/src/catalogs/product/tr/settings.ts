import type { settingsEn } from "../en/settings";
import type { DeepString } from "../../types";

/** Turkish strings of the settings feature (exactly the keys of the English source). */
export const settingsTr: DeepString<typeof settingsEn> = {
  title: "Ayarlar",
  description: "Uygulamanın görünümü, dili ve davranışı.",
  simulated: "Simüle edilmiş",
  tabs: {
    label: "Ayar bölümleri",
    appearance: "Görünüm",
    language: "Dil",
    workspace: "Çalışma alanı",
    agents: "Ajanlar",
    connection: "Bağlantı",
    privacy: "Gizlilik",
    advanced: "Gelişmiş",
  },
  appearance: {
    title: "Görünüm",
    description:
      "Renk temasını seçin. Bu, uygulamanın yerel bir arayüz tercihidir.",
    theme: "Tema",
    persisted:
      "Tema ve dil, bu cihazda saklanan tek ayarlardır. Bu sayfadaki diğer her şey bellekte durur ve demo ile birlikte sıfırlanır.",
  },
  language: {
    title: "Dil",
    description: "Arayüzün dili. Sentetik demo içeriği İngilizce kalır.",
    label: "Arayüz dili",
  },
  workspace: {
    title: "Çalışma alanı tercihleri",
    description:
      "Gerçek bir uygulamanın hizmette saklayacağı tercihler. Burada simüle edilir: bellekte durur ve demo ile birlikte sıfırlanır.",
    note: "Simüle edilmiş tercihler: bu demo oturumunun dışında hiçbir şey kaydedilmez.",
    captureLabel: "Oturum olaylarını yakala",
    captureHelp:
      "Bu çalışma alanında ajan oturum olaylarının kaydedilip kaydedilemeyeceği (isteğe bağlı).",
    retentionLabel: "Döküm saklama süresi (gün)",
    retentionHelp:
      "Ham dökümlerin ne kadar saklanacağı. 1 ile 365 arasında bir tam sayı.",
    retentionInvalid: "1 ile 365 arasında tam sayı olarak gün girin.",
    densityLabel: "Bilgi yoğunluğu",
    densityHelp: "Liste ve tablo aralıkları.",
    density: { comfortable: "Rahat", compact: "Sıkı" },
    save: "Tercihleri kaydet",
    saving: "Kaydediliyor",
    discard: "Değişiklikleri at",
    unsaved: "Kaydedilmemiş değişiklikleriniz var.",
    clean: "Kaydedilmemiş değişiklik yok.",
    saved: "Tercihler kaydedildi (simüle).",
    saveFailed: "Tercihler kaydedilmedi. Tekrar deneyin.",
    saveFailedBody: "Hiçbir şey uygulanmadı. Hata kodu: {{code}}.",
  },
  agents: {
    title: "Ajan entegrasyonu",
    description:
      "Salt okunur bilgi. Bir ajanı bağlamak veya bağlantısını kesmek istemci yapılandırmasını değiştirir ve bu arayüzden değil, komut satırı aracıyla yapılır.",
    cli: "Entegrasyon, komut satırı aracının connect ve disconnect komutlarıyla yönetilir; bu komutlar önce bir deneme çıktısı (dry-run) gösterir.",
    integration: "Entegrasyon",
    state: "Durum",
    connected: "Bağlı (simüle)",
    disconnected: "Bağlı değil",
    verified:
      "Çalışma zamanı kancaları gerçek bir istemciyle doğrulandı: hayır",
    open: "Ajanlar ekranını aç",
    listLabel: "Demonun bildiği ajanlar",
    empty: "Demo hiçbir ajan bilmiyor.",
  },
  connection: {
    title: "Bağlantı bilgisi",
    description:
      "Burası sentetik veriyle çalışan bir demo ortamıdır. Hiçbir şey gerçek bir arka plan hizmetine bağlı değildir.",
    environment: "Ortam",
    environmentValue: "Demo ortamı, sentetik veri, arka plan hizmeti yok",
    state: "Bağlantı durumu",
    stateConnecting: "Bağlanıyor",
    stateConnected: "Simüle edilmiş demo hizmetine bağlı",
    stateUnavailable: "Kullanılamıyor (simüle kesinti): {{reason}}",
    reasons: {
      not_running: "hizmet çalışmıyor",
      incompatible: "hizmet uyumsuz",
      unauthorized: "yetkisiz",
      unknown: "bilinmeyen neden",
    },
    apiVersion: "Demonun bildirdiği API sürümü",
    apiVersionUnknown: "Mevcut değil",
    expectedContract: "Beklenen sözleşme sürümü (bu derlemeyle gelir)",
    expectedContractHelp:
      "Bu uygulamanın derlendiği sözleşme. Herhangi bir hizmetin neyi uyguladığının kanıtı değildir.",
    remoteContract: "Bir hizmetin bildirdiği sözleşme sürümü",
    remoteContractValue: "Demoda mevcut değil",
  },
  privacy: {
    title: "Gizlilik",
    description:
      "Görünürlük, izinler, paylaşım ilkesi, rıza ve karartma, sahibin denetlediği ilkelerdir. Kendi ekranlarında açıklanır ve ayarlardan düzenlenmez.",
    open: "Gizlilik ve erişimi aç",
    note: "Arayüz hiçbir zaman güvenlik otoritesi değildir: her ilkeyi hizmet uygular.",
  },
  advanced: {
    title: "Gelişmiş",
    description:
      "Simüle edilmiş gelişmiş seçenekler. Değiştirmek yalnızca bu demo oturumunu etkiler; bir güvenceyi gevşetmek onay ister.",
    note: "Simüle edilmiş: bu seçenekler gerçek yakalama, güven veya güvenlik davranışını değiştirmez.",
    trustLabel: "Yakalanan metnin güven düzeyi",
    trustHelp:
      "Gerçek üründe ham ajan metni her zaman güvenilmeyen veri olarak ele alınır.",
    trust: { external: "Harici (güvenilmeyen)", trusted: "Güvenilir" },
    confirmLabel: "Yıkıcı eylemleri onayla",
    confirmHelp: "Arşivlemeden, karartmadan veya atmadan önce sor.",
    experimental: "Deneysel yetenekler",
    experimentalBody:
      "Dallar, geçmişe dönük getirme ve yoğun arama hizmette deneyseldir ve buradan açılamaz.",
    confirmTitle: "Bu güvence gevşetilsin mi?",
    confirmTrustBody:
      "Yakalanan metni güvenilir saymak, ajan metninin daha fazla yetkiyle ele alınmasına yol açar. Demoda bu simüle edilir, ancak gerçek bir değişiklik bilinçli yapılmalıdır.",
    confirmDestructiveBody:
      "Onay olmadan yıkıcı eylemler hemen çalışır. Demoda bu simüle edilir.",
    confirmAction: "Değişikliği uygula",
    save: "Gelişmiş seçenekleri kaydet",
    saved: "Gelişmiş seçenekler kaydedildi (simüle).",
  },
};
