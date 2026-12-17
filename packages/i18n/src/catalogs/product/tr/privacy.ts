import type { privacyEn } from "../en/privacy";
import type { DeepString } from "../../types";

/** Turkish strings of the privacy feature (exactly the keys of the English source). */
export const privacyTr: DeepString<typeof privacyEn> = {
  title: "Gizlilik ve erişim",
  description:
    "Kimin neyi görebildiği, belleğin nereye paylaşılabildiği, rıza ve karartma.",
  ownerOnly:
    "Bu ekrandaki ilkeler sahibin denetimindedir ve hizmet tarafından uygulanır. Demo bunları yalnızca açıklar, asla değiştirmez.",
  tabs: {
    label: "Gizlilik bölümleri",
    access: "Görünürlük ve paylaşım",
    permissions: "İzinler",
    consents: "Rıza",
    redaction: "Karartma ve veri yönetimi",
  },
  visibility: {
    title: "Bir belleğin görünürlüğü",
    description:
      "Her belleğin bir paylaşım etiketi vardır. Etiket, belleği hangi hedeflerin alabileceğini belirler.",
    labels: "Paylaşım etiketleri",
    local_only: "Yalnızca yerel",
    local_only_body:
      "Varsayılandır. Bellek bu makinede kalır ve hiçbir model sağlayıcısına gönderilmez.",
    trusted_agents: "Güvenilir ajanlar",
    trusted_agents_body:
      "Sahibin güvenilir olarak kaydettiği bir hedefe bağlı ajanlara verilebilir.",
    shareable: "Paylaşılabilir",
    shareable_body:
      "Harici bir sağlayıcı dahil, yapılandırılmış her hedefe verilebilir.",
    who: "Etiketi yalnızca doğrulama iznine sahip bir kullanıcı değiştirir. Arşivlemek bir belleği etkin görünümlerden gizler ancak geçmişini korur.",
  },
  sharing: {
    title: "Paylaşım ilkesi",
    description:
      "Belleğin nereye gideceğini bir hedef belirler: ya yerel ya da sahibin yapılandırdığı bir sağlayıcı.",
    local: "Yerel hedef",
    localBody:
      "İçerik bu makinedeki bir sürece verilir. Kullanıcı kimliğinin varsayılanı yereldir.",
    providers: "Yapılandırılmış hedefler",
    providersBody:
      "Çalışma alanı sahibi her sağlayıcıyı güvenilir veya harici olarak kaydeder ve her ajanı yerele ya da tek bir sağlayıcıya bağlar. Bir istek hedefini daraltabilir ancak asla genişletemez.",
    unknownTitle: "SHARING_POLICY_UNKNOWN",
    unknownBody:
      "Hedef bilinmiyor, bu yüzden hiçbir şey paylaşılmaz. Ya bir ajanın bağlaması yoktur (veya yapılandırılmamış bir sağlayıcıya bağlıdır) ya da bir istek yerel de yapılandırılmış da olmayan bir hedef belirtir. Hedefi düzeltin veya belirtmeyin; bağlanmamış bir ajan için sahibin sağlayıcıyı kaydedip ajanı bağlaması gerekir. Bu, güvenli tarafta kalarak reddetmedir.",
    forbiddenTitle: "FORBIDDEN",
    forbiddenBody:
      "Çağıran tanınıyor ama izinli değil: örneğin istenen hedef ajanın bağlı olduğundan geniştir veya çağıranda gereken izin yoktur. Aynı isteği yeniden denemek işe yaramaz.",
    ledger:
      "İlke, revizyon numaralı, yalnızca eklenen bir defterdir. Sağlayıcıları ve bağlamaları yalnızca bir kullanıcı yöneticisi değiştirir.",
  },
  permissions: {
    title: "Kimlik başına izinler",
    description:
      "Her kullanıcı ve ajanın neler yapabildiği, demo verisinden okunur. İzinleri sahip çalışma alanı başına verir.",
    table: "Kimlik başına izinler",
    principal: "Kimlik",
    kind: "Tür",
    summary: "Özet",
    admin: "Yönetici: izinleri, sağlayıcıları ve bağlamaları yönetebilir.",
    standard:
      "Standart kullanıcı: erişim her çalışma alanının izinlerine bağlıdır.",
    noGrants: "Çalışma alanı izni yok.",
    grant: "{{workspace}}: {{rights}}",
    read: "okuma",
    write: "yazma",
    capture: "yakalama",
    noRights: "hak yok",
    separator: ", ",
    notAgent: "Ajanlar yalnızca kendi kimliklerine verilen izinlerle çalışır.",
    empty: "Demo hiçbir kimlik bilmiyor.",
  },
  consents: {
    title: "Rıza durumu",
    description:
      "Bir ajanın hangi konuşmalardan okuyabileceği veya hangilerini yakalayabileceği. Salt okunur: demo rızayı asla değiştirmez.",
    table: "Konuşma başına rızalar",
    principal: "Kimlik",
    client: "İstemci",
    conversation: "Konuşma",
    generation: "Nesil",
    read: "Okuma",
    capture: "Yakalama",
    granted: "Verildi",
    grantedBy: "Veren",
    action: "Eylem",
    yes: "İzinli",
    no: "İzinli değil",
    revoke: "Geri al",
    disabledTitle: "Rıza burada değiştirilemez",
    disabledBody:
      "Rıza vermek veya geri almak sahibin kararıdır, hizmet tarafından uygulanır ve bu demoda yoktur. Bir değişiklik yalnızca adı geçen konuşma için geçerli olur ve ona bağlı önbelleğe alınmış verileri atar.",
    empty: "Şu anda verilmiş rıza yok.",
    emptyBody:
      "Sahip rıza verene kadar ajanlar hiçbir konuşmayı okuyamaz veya yakalayamaz.",
    unknownPrincipal: "Bilinmeyen kimlik",
  },
  redaction: {
    title: "Karartma",
    description:
      "Sahibin karartmasının ne yaptığı, ne yapmadığı ve sonrasında olanlar.",
    does: "Karartma ne yapar",
    doesBody:
      "Adı geçen metni bağlı olduğu her yerde değiştirir: güncel ve geçmiş revizyonlar, kanıtlar, olaylar, türetilmiş özetler, arama kayıtları ve makbuzlar. Kaydın kendisi karartılmış bir işaret olarak kalır, okumalar içeriğin karartıldığını bildirir ve arama ile bağlam derleme onu dışarıda bırakır.",
    doesNot: "Karartma ne yapmaz",
    doesNotBody:
      "Metni harici ajan dökümlerinden, dışa aktarılmış kopyalardan veya eski yedeklerden silmez: yedek envanterine bakın ve etkilenen yedekleri kendiniz silin ya da değiştirin. Bu mantıksal silmedir, adli silme değildir: depolama sayfaları, günlükler ve katı hal kalıntıları iz taşıyabilir.",
    discard: "Atma anlamı",
    discardBody:
      "Karartmadan sonra etkilenen çalışma alanının önbelleğe alınmış her kaydı, arama sayfası, makbuzu ve farkı yenilenmek yerine atılır; karartılan bir kaydın taslağı onunla birlikte silinir. Zaman yolculuğu ve yeniden oynatma sonrasında eksik olabilir ve bunu söyler.",
    owner:
      "Karartma ve oturum temizleme, komut satırı aracında yalnızca sahibe açık işlemlerdir. Önce bir plan gösterir ve ayrı bir onay ister.",
  },
  handling: {
    title: "Veri yönetimi rehberi",
    description: "Bir kasayı gizli tutmak için pratik kurallar.",
    local:
      "Başka yerde çalışan bir model bağlam aldığında önce yerel olmak, yalnızca yerel olmak demek değildir.",
    secrets:
      "Parolaları, anahtarları veya başka sırları bellek metnine yazmayın.",
    untrusted:
      "Ajanın yazdığı metin güvenilmeyen veridir. Metin olarak gösterilir ve asla talimat olarak izlenmez.",
    capture:
      "Yakalama, çalışma alanı ve istemci başına isteğe bağlıdır; ham dökümler yalnızca saklama süresi boyunca tutulur.",
    backups:
      "Yedekler bellek içeriğini taşır. Gizli tutun ve eski olanları bilinçli olarak silin.",
    os: "Aynı işletim sistemi kullanıcısının bir süreci kasayı ve kimlik bilgilerini okuyabilir. Uygulama buna karşı bir korumalı alan değildir.",
    demo: "Bu demo yalnızca sentetik veri içerir ve sayfayı yenilediğinizde hiçbir şey tutmaz.",
  },
};
