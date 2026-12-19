import type { agentsEn } from "../en/agents";
import type { DeepString } from "../../types";

/** Turkish strings of the agents feature (exactly the keys of the English source). */
export const agentsTr: DeepString<typeof agentsEn> = {
  title: "Ajanlar",
  description: "Belleği okuyan ve yazan yapay zekâ araçları.",
  notVerifiedTitle: "Hiçbir entegrasyon çalışma zamanında doğrulanmadı",
  notVerifiedBody:
    "Entegrasyon durumu, belgelerde neyin desteklendiğini veya planlandığını gösterir. Bu entegrasyonların hiçbiri gerçek bir istemci çalışma zamanına karşı doğrulanmadı ve bu demo hiçbir şeye bağlanmaz.",
  notVerified: "Doğrulanmadı",
  simulatedNote:
    "Bağlantı durumları bellekte simüle edilir. Burada hiçbir istemci kurulmaz, düzenlenmez veya yapılandırılmaz.",
  simulatedBadge: "Simüle",
  listCaption:
    "Ajanlar, entegrasyon durumları ve simüle edilmiş bağlantı durumları",
  col: {
    name: "Ajan",
    integration: "Entegrasyon",
    verified: "Çalışma zamanı doğrulaması",
    connection: "Bağlantı (simüle)",
    workspaces: "Çalışma alanları",
    lastSeen: "Son görülme",
  },
  connection: {
    connected: "Bağlı (simüle)",
    disconnected: "Bağlı değil (simüle)",
    unavailable: "Kullanılamıyor (planlandı)",
  },
  never: "Hiç",
  backToList: "Tüm ajanlar",
  principal: "Yetkili kimlik",
  noPrincipal: "Yok (planlanan entegrasyon)",
  connectSwitch: "Simüle edilmiş bağlantı",
  connectNote:
    "Bu anahtar yalnızca bellekteki demo durumunu değiştirir. Hiçbir şeyi kurmaz, yapılandırmaz veya başlatmaz.",
  connectPlanned: "Bu entegrasyon planlandı. Demoda bile bağlanamaz.",
  status: {
    description: "Bu ajanın entegrasyon ve simüle edilmiş bağlantı durumu.",
  },
  allowed: "İzinli",
  notAllowed: "İzinli değil",
  permissions: {
    title: "İzinler (sentetik özet)",
    description:
      "Bu ajanın hangi çalışma alanlarından okuyabileceği, yazabileceği ve yakalama yapabileceği. Bunlar gösterim için demo değerleridir; demo hiçbir şeyi zorlamaz.",
    caption: "Bu ajanın çalışma alanı başına izinleri",
    workspace: "Çalışma alanı",
    read: "Okuma",
    write: "Yazma",
    capture: "Yakalama",
    noneTitle: "Çalışma alanı erişimi yok",
    noneBody: "Bu ajanın demoda hiçbir izni yok.",
  },
  recent: {
    title: "Son etkinlik",
    description: "Bu ajanın etkin çalışma alanındaki oturumları ve olayları.",
    sessions: "Oturumlar",
    activity: "Olaylar",
    noSessions: "Bu ajanın etkin çalışma alanında oturumu yok.",
    noActivity: "Bu ajanın etkin çalışma alanında son olayı yok.",
  },
  guidance: {
    title: "Bağlantı rehberi",
    description:
      "Belgelenmiş komut satırı adımları. Okuyun; isterseniz kendiniz çalıştırın.",
    instructionsOnly: "Yalnızca yönergeler",
    instructionsOnlyBody:
      "Bu uygulama hiçbir şeyi kurmaz veya yapılandırmaz. Aşağıdaki komutlar, deneme çıktısını okuduktan sonra kendi terminalinize kopyalayıp çalıştırmanız için metindir.",
    step1: "Değişikliği deneme (dry-run) komutuyla önizleyin.",
    step2: "Önizleme doğru görünüyorsa projeyi bağlayın.",
    step3: "Sonucu entegrasyon doktoruyla kontrol edin.",
    step4: "Daha sonra ilgili komutla bağlantıyı kesin.",
    codeTitle: "Terminal",
    copy: "Komutları kopyala",
    copied: "Komutlar kopyalandı",
    placeholder:
      "Proje dizini yer tutucusunu kendi yolunuzla değiştirin. İstemci entegrasyonu gerçek bir istemci çalışma zamanına karşı doğrulanmadı.",
    planned:
      "Bu entegrasyon planlandı. Henüz belgelenmiş bir bağlantı komutu yok.",
    eventsTitle: "Belgelenmiş yaşam döngüsü olayları",
    eventsNote:
      "Yalnızca gösterim içindir. Olaylar istemci belgelerinden gelir, doğrulanmış bir çalıştırmadan değil.",
  },
  toast: {
    connected: "{{name}} artık bağlı (simüle)",
    disconnected: "{{name}} artık bağlı değil (simüle)",
    simulated:
      "Yalnızca demo durumu değişti. Hiçbir şey kurulmadı veya yapılandırılmadı.",
    failed: "Simüle edilen değişiklik başarısız oldu",
  },
};
