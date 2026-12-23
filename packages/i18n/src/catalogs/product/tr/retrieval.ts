import type { retrievalEn } from '../en/retrieval';
import type { DeepString } from '../../types';

/** Turkish strings of the retrieval feature (exactly the keys of the English source). */
export const retrievalTr: DeepString<typeof retrievalEn> = {
  title: 'Erişim',
  description: 'Bellek kayıtlarının nasıl dizinlendiği ve bulunduğu.',
  notice: {
    title: 'Deneysel ve sentetik: burada kıyaslama çalıştırılmaz',
    body: 'Bu, sentetik veri üzerinde sınırlı bir tanılama taslağıdır. Bu sayfadaki hiçbir şey gerçek erişim kalitesini ya da hızını ölçmez. Deneysel eşiklerin karşılandığı iddia edilmez; gerçek bir kıyaslama, gömme modeli veya dizin çalıştırılmaz.',
  },
  capabilities: {
    title: 'Neler var, neler deneysel, neler planlı',
    caption: 'Erişim yetenekleri ve durumları',
    name: 'Yetenek',
    status: 'Durum',
    summary: 'Ne yapar',
    demo: 'Bu demoda',
    lexical: {
      name: 'Sözcüksel (tam eşleşmeli tam metin)',
      summary:
        'Görebildiğiniz kayıtlar üzerinde BM25 ile tam sözcük eşleşmelerine göre sıralar. Varsayılan ve tek kararlı yöntem budur.',
      demo: 'Basitleştirilmiş bir puanla sentetik veri üzerinde çalışır.',
    },
    prefix: {
      name: 'Önek genişletme (deneysel)',
      summary:
        'Türkçe ve benzeri diller için beş karakterlik önek eşleştirmesiyle bağlam derlemesini genişletir. Kanıt, gerçek kullanımdan değil küçük bir sentetik kıyaslamadan gelir.',
      demo: 'Burada çalıştırılmaz.',
    },
    hybrid: {
      name: 'Karma (sözcüksel artı yoğun, birleştirilmiş)',
      summary:
        'Sözcüksel ve vektör adaylarını, örneğin karşılıklı sıra birleştirmesiyle, birleştirirdi. Planlıdır; henüz bir motor yoktur.',
      demo: 'Kullanılamaz. Buradaki hiçbir şey karma değildir.',
    },
    dense: {
      name: 'Yoğun (vektör benzerliği)',
      summary:
        'Bellek kayıtlarını gömme benzerliğiyle bulurdu. Adaylar hâlâ değerlendiriliyor; bir başarım kazananı seçilmedi ve API ile hiçbir şey sunulmuyor.',
      demo: 'Aşağıdaki dizin alanları kurgusaldır.',
    },
    graph: {
      name: 'Grafik genişletme',
      summary:
        'Sonuçları genişletmek için ilişkileri, derinlik ve boyut sınırıyla izlerdi. İsteğe bağlıdır ve uygulanmamıştır.',
      demo: 'Kullanılamaz.',
    },
    statuses: {
      stable: 'Uygulanmış',
      experimental: 'Deneysel',
      planned: 'Planlı',
    },
  },
  spaces: {
    title: 'Dizin alanları (sentetik)',
    caption: 'Sentetik dizin alanları',
    description:
      'Bir dizin alanı tek bir gömme modelini tek bir vektör boyutuyla eşler; alanlar asla karıştırılmaz. Bu ikisi demo için uydurulmuştur.',
    model: 'Model',
    dimension: 'Boyut',
    state: 'Durum',
    progress: 'İlerleme',
    progressLabel: '{{expected}} kayıttan {{indexed}} tanesi dizinlendi',
    states: {
      building: 'Oluşturuluyor',
      active: 'Etkin',
      retired: 'Kullanımdan kalktı',
    },
    status: 'Dizinleme kuyruğu (sentetik)',
    pending: 'Bekleyen',
    failed: 'Başarısız',
    stored: 'Saklanan',
    empty: 'Dizin alanı yok.',
  },
  sample: {
    title: 'Örnek sorgu açıklaması',
    description:
      'Demo aramasını bir kez çalıştırır ve her adımı açıklar. Yalnızca sözcüksel adım vardır; diğerleri çalıştırılmadı olarak gösterilir.',
    query: 'Örnek sorgu',
    placeholder: 'Örneğin: rounding',
    run: 'Bu sorguyu açıkla',
    required: 'Önce bir sorgu girin.',
    steps: 'İşlem hattı adımları',
    step1: 'Çağıranı ve çalışma alanı kapsamını yetkilendir.',
    step2: 'Yalnızca uygun kayıtları tut: etkin, görünür ve karartılmamış.',
    step3: 'Tam sözcüklerle sözcüksel adayları getir ve puanla (sentetik puan).',
    step4: 'Yoğun adaylar: çalıştırılmadı, hiçbir yoğun dizin sunulmuyor.',
    step5: 'Sözcüksel ve yoğun sıraların birleştirilmesi: çalıştırılmadı, karma henüz yok.',
    step6: 'Sıralı kayıtları puanlarıyla döndür. Burada yalnızca başlıklar gösterilir.',
    results: 'Sonuçlar',
    caption: 'Örnek sorgunun sözcüksel sonuçları',
    rank: 'Sıra',
    memory: 'Bellek',
    score: 'Sentetik puan',
    none: 'Uygun bellek eşleşmedi. Gizli ve karartılmış kayıtlar asla sayılmaz.',
    note: 'Puan bir demo sayısıdır. Ölçülmüş bir alaka ya da gecikme değeri değildir.',
  },
};
