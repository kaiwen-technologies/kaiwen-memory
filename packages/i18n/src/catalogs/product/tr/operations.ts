import type { operationsEn } from '../en/operations';
import type { DeepString } from '../../types';

/** Turkish strings of the operations feature (exactly the keys of the English source). */
export const operationsTr: DeepString<typeof operationsEn> = {
  title: 'İşlemler ve kurtarma',
  description: 'Sonucu bilinen, bekleyen veya bilinmeyen yazma işlemleri.',
  notice: {
    title: 'Simüle kurtarma',
    body: 'İşlemler sentetik demo kayıtlarıdır. Durum denetimi yalnızca demo deposuna sorar. Hiçbir şey kendiliğinden yeniden oynatılmaz ve yalnızca sahibe özgü kurtarma eylemleri burada sunulmaz.',
  },
  list: {
    title: 'İşlem geçmişi',
    caption: 'Bu çalışma alanının işlemleri',
    id: 'İşlem',
    tool: 'Araç',
    state: 'Durum',
    result: 'Sonuç',
    when: 'İşlenme',
    select: '{{id}} işlemini göster',
    selected: 'seçili',
    empty: 'Gösterilecek işlem yok.',
    redactedTool: 'Karartılmış',
    notCommitted: 'İşlenmedi',
    pending: 'Beklemede',
    committed: 'İşlendi',
    never: 'Henüz işlenmedi',
  },
  detail: {
    title: '{{id}} işlemi',
    none: 'Ne anlama geldiğini görmek için bir işlem seçin.',
    tool: 'Araç',
    session: 'Oturum',
    generation: 'Nesil',
    currentGeneration: 'Güncel nesil',
    resultRef: 'Sonuç başvurusu',
    recorded: 'Hizmet tarafından kaydedildi',
    yes: 'Evet',
    no: 'Hayır',
    redactedTitle: 'Ayrıntılar karartıldı',
    redactedBody: 'Bu işlemin ayrıntıları karartıldı. Yalnızca durumu kaldı.',
    generationChanged:
      'Bu işlem çalıştığından beri nesil değişti; bu yüzden yeniden deneme farklı bir durumla karşılaşabilir.',
  },
  explain: {
    confirmed: {
      title: 'Sonuç biliniyor',
      body: 'Hizmet bu işlemi onayladı. Yapılacak bir şey yok.',
    },
    dispatched: {
      title: 'İşlem gönderildi ve hâlâ beklemede',
      body: 'Henüz yanıt gelmedi. Bekleyin, sonra durumu denetleyin. Aynı değişikliği yeni bir istek olarak yeniden göndermeyin.',
    },
    unknown: {
      title: 'UnknownOutcome: bunun uygulanıp uygulanmadığını kimse bilmiyor',
      why: 'Neden: istek istemciden çıktı ama onay yitirildi (örneğin zaman aşımı). Yazma işlenmiş olabilir de olmayabilir de. Bunu yalnızca hizmet bilir; tahmin asla güvenli değildir.',
      safeTitle: 'Güvenli olanlar',
      safe1: 'Bu işlemin durumunu denetleyin. Yalnızca okur.',
      safe2:
        'Durum bilinmez kalırsa aynı isteği aynı idempotency anahtarıyla yineleyin. Hizmet bunu en çok bir kez uygular.',
      unsafeTitle: 'Güvenli olmayanlar',
      unsafe1:
        'Değişikliği yeni bir idempotency anahtarıyla yeniden göndermek: iki kez uygulanabilir.',
      unsafe2: 'Denetlemeden başarısız olduğunu ya da başarılı olduğunu varsaymak.',
      key: 'Özgün isteğin idempotency anahtarını onu gönderen istemci tutar. Bu ekran onu tutmaz; bu yüzden yalnızca durumu denetleyebilir.',
    },
  },
  check: {
    action: 'Durumu denetle (simüle)',
    running: 'Denetleniyor',
    key: 'Bu denetimin idempotency anahtarı: {{key}}',
    resolved: 'Durum denetlendi: işlem işlenmemiş. Hiçbir şey uygulanmadı.',
    errorTimeout:
      'Yanıt gelmedi; bu yüzden durum denetiminin kendisi de bilinmiyor. Yalnızca durumu okur; yeniden denetlemek güvenlidir.',
    errorForbidden:
      'İşlemleri denetleme veya kurtarma yetkiniz yok. Bir sahibe başvurun; bu ekran sahibe özgü eylem sunmaz.',
    errorConflict: 'Bu işlemin sonucu zaten biliniyor. Görmek için listeyi yenileyin.',
    errorOther: 'Denetim başarısız oldu ({{code}}). Yeniden deneyebilirsiniz.',
    done: 'Durum denetimi tamamlandı.',
  },
  guidance: {
    title: 'Kurtarma rehberi',
    step1: 'Önce durumu okuyun: onaylandı, beklemede (gönderildi) ya da sonucu bilinmiyor.',
    step2: 'Sonucu bilinmeyen bir işlemde, başka bir şey yapmadan önce durumu denetleyin.',
    step3: 'Yalnızca aynı idempotency anahtarıyla yeniden deneyin, asla yeni anahtarla değil.',
    step4: 'Asla kendiliğinden yeniden oynatmayın. Durumu okuduktan sonra bir kişi karar verir.',
    step5: 'Sahibi gerektiren kurtarma sahibinde kalır.',
  },
  errors: {
    title: 'Sık görülen hata yanıtları',
    conflictTitle: 'Çakışma (kayıt değişti)',
    conflictBody:
      'Siz okuduktan sonra bir başkası kaydı değiştirdi. Hiçbir şeyin üzerine yazılmadı. Kaydı yenileyin, yeni revizyonu inceleyin ve değişikliğinizi yeniden uygulayın.',
    authTitle: 'Yetkisiz',
    authBody:
      'Erişiminiz bu eyleme izin vermiyor. Yanıt, kaydın var olup olmadığını söylemez. Bir sahipten erişim isteyin; yeniden denemeyin.',
    timeoutTitle: 'Zaman aşımı (sonuç bilinmiyor)',
    timeoutBody:
      'İstek uygulanmış olabilir de olmayabilir de. İşlem durumunu denetleyin, sonra yalnızca aynı idempotency anahtarıyla yeniden deneyin.',
    staleTitle: 'Eskimiş plan veya çakışma',
    staleBody:
      'Planın dayandığı durum değişti. Güncel durumdan yeni bir plan oluşturun; eskisini zorlamayın.',
  },
};
