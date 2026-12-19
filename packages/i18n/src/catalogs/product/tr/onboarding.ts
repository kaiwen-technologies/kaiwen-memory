import type { onboardingEn } from "../en/onboarding";
import type { DeepString } from "../../types";

/** Turkish strings of the onboarding feature (exactly the keys of the English source). */
export const onboardingTr: DeepString<typeof onboardingEn> = {
  title: "Hoş geldiniz",
  description: "Demoya rehberli bir tur: Kaiwen Memory neyi, nerede hatırlar.",
  stepper: "Tur adımları",
  progress: "Adım {{current}} / {{total}}",
  back: "Geri",
  next: "İleri",
  skip: "Turu atla",
  finish: "Genel bakışı aç",
  steps: {
    welcome: {
      short: "Karşılama",
      title: "Kaiwen Memory’ye hoş geldiniz",
      description:
        "Bu kısa tur, ne gördüğünüzü açıklar. Yaklaşık bir dakika sürer.",
      points: {
        one: "Bu, uygulamanın uydurma veriler üzerinde çalışan etkileşimli bir demosudur.",
        two: "Her ekranda gezinebilir, bir şeyleri değiştirebilir ve hiçbir şeyi bozmazsınız.",
        three:
          "Burada yaptığınız hiçbir şey saklanmaz: sayfayı yenilemek her şeyi baştan başlatır.",
      },
    },
    intro: {
      short: "Tanıtım",
      title: "Yapay zekâ ajanları için yerel öncelikli bellek",
      description: "Ürünün ne işe yaradığı.",
      points: {
        memory:
          "Kaiwen Memory, yapay zekâ araçlarınızın çalışmanız hakkında öğrendiklerini saklar: kararlar, tercihler, bulgular ve notlar; her biri geçmişiyle birlikte.",
        agents:
          "Kodlama yardımcıları gibi ajanlar, başlamadan önce ilgili belleği okuyabilir ve ilerledikçe yeni bellek yazabilir.",
        control:
          "Kontrol sizde kalır: her değişiklik kaydedilir, incelenebilir ve geri alınabilir; her kayıt nereden geldiğini söyler.",
      },
    },
    preferences: {
      short: "Tercihler",
      title: "Dil ve tema",
      description: "Uygulamanın görünümünü ve hangi dili konuşacağını seçin.",
      note: "Bu iki seçim, demonun bu cihazda hatırladığı tek şeydir. Tüm uygulamaya hemen uygulanır.",
    },
    workspace: {
      short: "Çalışma alanı",
      title: "Bir demo çalışma alanı seçin",
      description:
        "Bir çalışma alanı, bir iş bütününün belleğini tutar. Başlamak için birini seçin.",
      legend: "Demo çalışma alanı",
      created: "Oluşturulma: {{date}}",
      note: "Bir çalışma alanı seçmek, başlıktaki çalışma alanı seçicisi gibi tüm demoyu ona geçirir. İstediğiniz zaman değiştirebilirsiniz.",
    },
    localFirst: {
      short: "Yerel öncelik",
      title: "Yerel öncelik nasıl çalışır",
      description: "Belleğinizin nerede durduğu ve bunun neden önemli olduğu.",
      points: {
        device:
          "Ürün belleği başkasının işlettiği bir sunucuda değil, kendi cihazınızdaki bir kasada saklar.",
        offline:
          "İnternet bağlantısı olmadan çalışır ve bellek okumak veya yazmak için asla ona ihtiyaç duymaz.",
        noAccount:
          "Oluşturulacak bir hesap ve giriş yapılacak bir hizmet yoktur.",
        export:
          "Belleğiniz yedeklenebilir ve dışa aktarılabilir; böylece sizin kalır.",
      },
    },
    privacy: {
      short: "Gizlilik",
      title: "Bağlantı ve gizlilik",
      description: "Bu demonun neyi yapıp neyi yapmadığı.",
      points: {
        demo: "Bu bir demo ortamıdır. Gördüğünüz her sayı, ad ve bellek sentetiktir.",
        daemon:
          "Çalışan bir arka plan hizmeti yoktur: bu sayfa hiçbir programı başlatmaz veya ona bağlanmaz.",
        device:
          "Hiçbir şey cihazınızdan çıkmaz. Demo veri için ağ isteği yapmaz ve telemetri göndermez.",
        credentials:
          "Parola, anahtar veya belirteç istemez ve korunacak bir şeyi yoktur.",
        vault:
          "Kasa oluşturmaz ve dosya yazmaz. Sayfayı kapatmak, dil ve temanız dışında her şeyi atar.",
      },
    },
    finish: {
      short: "Bitiş",
      title: "Hazırsınız",
      description: "Bu oturum için seçimleriniz.",
      body: "Seçtiğiniz çalışma alanının özetini görmek için genel bakışı açın. Bu ture /app/welcome adresinden dönebilirsiniz.",
      workspace: "Çalışma alanı",
    },
  },
};
