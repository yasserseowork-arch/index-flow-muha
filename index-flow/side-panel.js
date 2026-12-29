// ── حالة اللوحة ──
var SCHEMA_VERSION = 5;
var STORAGE_KEY = "gscBulkIndexer.state";
var DEFAULT_OPERATION_DELAY_SECONDS = 10;
var DEFAULT_LIMIT_DELAY_SECONDS = 30 * 60;
var DEFAULT_SETTINGS = {
  sitemapUrl: "",
  indexMode: "both",
  delaySeconds: DEFAULT_OPERATION_DELAY_SECONDS,
  limitDelaySeconds: DEFAULT_LIMIT_DELAY_SECONDS
};
var EMPTY_STATS = {
  total: 0,
  pending: 0,
  processing: 0,
  requested: 0,
  skipped: 0,
  quotaBlocked: 0,
  errors: 0
};
function createDefaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    runState: { status: "idle", stopRequested: false },
    queue: [],
    processedUrls: {},
    stats: { ...EMPTY_STATS },
    logs: [],
    quotaBlocks: {},
    auth: { panelOpenCount: 0 }
  };
}
function computeStats(queue) {
  const stats = { ...EMPTY_STATS, total: queue.length };
  for (const item of queue) {
    switch (item.status) {
      case "pending":
        stats.pending += 1;
        break;
      case "processing":
        stats.processing += 1;
        break;
      case "request_sent":
        stats.requested += 1;
        break;
      case "skipped_mode":
        stats.skipped += 1;
        break;
      case "quota_blocked":
        stats.quotaBlocked += 1;
        break;
      case "error":
        stats.errors += 1;
        break;
    }
  }
  return stats;
}

// ── واجهة اللوحة الجانبية ──
var PAGE_SIZE = 11;

var isExtensionContext = typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
var state = createDefaultState();
var busyAction = null;
var queuePage = 1;
var toastTimeout;
var lastProcessingItemId;
var dictionary = {};
var fallbackDictionary = {
  "appTitle": "الفهرسة الجماعية لروابط جوجل · IndexFlow",
  "brandEyebrow": "IndexFlow · أدوات GSC",
  "appHeading": "الفهرسة الجماعية",
  "wizardSource": "المصدر",
  "wizardRules": "المراجعة",
  "wizardRun": "الإعدادات",
  "wizardIndexing": "التشغيل",
  "back": "رجوع",
  "next": "التالي",
  "continueToRules": "المتابعة إلى القواعد",
  "continueToRun": "المتابعة إلى التشغيل",
  "continueToLoad": "تحميل الخريطة",
  "continueToSettings": "الإعدادات",
  "sourceStep": "01 · المصدر",
  "loadStep": "02 · المراجعة",
  "loadTitle": "مصدر الروابط",
  "loadDescription": "أضف خريطة موقع. سيجد IndexFlow الروابط ويحذف المكرر.",
  "sitemapLabel": "رابط خريطة الموقع",
  "sitemapPlaceholder": "https://example.com/sitemap.xml",
  "loadButton": "تحميل",
  "sitemapHint": "يدعم XML وفهارس الخرائط وملفات gzip.",
  "sitemapReady": "خريطة الموقع جاهزة",
  "sitemapReadyCount": "{count} رابط جاهز",
  "documentsScanned": "تم فحص {count} مستند خريطة موقع",
  "found": "تم العثور",
  "queued": "في الطابور",
  "history": "السجل",
  "duplicates": "المكررات",
  "childFailures": "فشل {count} من الخرائط الفرعية. باقي الروابط جاهزة.",
  "rulesStep": "03 · الإعدادات",
  "rulesTitle": "إعدادات التشغيل",
  "indexModeLegend": "وضع الفهرسة",
  "statTotal": "إجمالي الروابط",
  "statQueue": "في الطابور",
  "statDup": "مكررة محذوفة",
  "statValid": "صالحة للإرسال",
  "chipAll": "الكل",
  "chipPending": "انتظار",
  "chipProcessing": "قيد",
  "chipDone": "تم",
  "chipError": "خطأ",
  "newTitle": "الجديدة فقط",
  "newDescription": "أرسل الصفحات غير المفهرسة في Google.",
  "reindexTitle": "إعادة الفهرسة",
  "reindexDescription": "حدّث الصفحات الموجودة على Google.",
  "bothTitle": "كلاهما",
  "bothDescription": "أرسل الصفحات الجديدة والمفهرسة.",
  "delayLabel": "التأخير بين الروابط",
  "delayHint": "انتظر بين طلبات Search Console.",
  "timingTitle": "سلوك الانتظار والتوقف",
  "skipDelayNote": "عند التخطي: انتظار 10 ثوانٍ فقط قبل الرابط التالي.",
  "successReturnNote": "بين الروابط: عودة للصفحة الرئيسية قبل التالي. عند الانتهاء: تبقى على آخر نتيجة.",
  "seconds": "ثانية",
  "runStep": "04 · التشغيل",
  "runTitle": "جاهز",
  "runLoadHint": "أضف مصدر روابط أولًا لتجهيز الطابور.",
  "startQueue": "بدء الطابور",
  "stop": "إيقاف",
  "reset": "إعادة ضبط",
  "liveOverview": "المتابعة",
  "queueProgress": "تقدم الطابور",
  "pending": "قيد الانتظار",
  "processing": "قيد المعالجة",
  "requested": "تم الإرسال",
  "skipped": "تم التخطي",
  "errors": "أخطاء",
  "quotaBlocked": "حصة منتهية",
  "noUrlsLoaded": "لم يتم تحميل روابط",
  "urlDetails": "تفاصيل الروابط",
  "queue": "الطابور",
  "searchQueue": "البحث في الطابور",
  "searchPlaceholder": "ابحث عن رابط…",
  "filterStatus": "تصفية حسب الحالة",
  "allStatuses": "كل الحالات",
  "queueEmptyTitle": "الطابور فارغ",
  "queueEmptyBody": "أضف مصدر روابط من الخطوة الأولى.",
  "diagnostics": "سجل التشغيل",
  "activity": "النشاط",
  "copyLog": "نسخ سجل النشاط",
  "clearLog": "مسح النشاط",
  "logShow": "إظهار سجل النشاط",
  "logHide": "إخفاء سجل النشاط",
  "logEmpty": "لا نشاط مسجّل بعد.",
  "copyright": "© 2026 IndexFlow. جميع الحقوق محفوظة.",
  "resetTitle": "إعادة ضبط كل شيء؟",
  "resetBody": "سيمسح الطابور والسجل والإعدادات والنشاط وبيانات الحصة. اللغة لا تتأثر.",
  "cancel": "إلغاء",
  "resetAll": "مسح كل البيانات",
  "statusIdle": "جاهز",
  "statusRunning": "قيد التشغيل",
  "statusStopping": "جارٍ الإيقاف",
  "statusStopped": "متوقف",
  "statusCompleted": "مكتمل",
  "gscNewPage": "صفحة جديدة",
  "gscOnGoogle": "على Google",
  "gscUnknown": "غير معروف",
  "runInspecting": "جارٍ فحص {url}",
  "runPreparing": "جارٍ تجهيز الرابط التالي...",
  "waitNormalReason": "انتظار دقيقة قبل الرابط التالي",
  "waitSkippedReason": "تم تخطي الرابط: انتظار 10 ثوانٍ",
  "waitQuotaReason": "تم الوصول للحد: إعادة المحاولة بعد 5 دقائق",
  "nextOperationAt": "موعد العملية التالية: {time}",
  "runStopping": "انتظار نقطة إيقاف آمنة...",
  "runComplete": "اكتملت كل الروابط المؤهلة في هذا الطابور.",
  "runUrlsReady": "{count} رابط جاهز للمعالجة.",
  "runQuotaWaiting": "{count} رابط ينتظر انتهاء فترة الحصة.",
  "progressFinished": "اكتمل {finished} من {total}",
  "queueCount": "{count} رابط",
  "pageOf": "الصفحة {page} من {pages}",
  "attempt": "المحاولة {count}",
  "waiting": "انتظار",
  "previousPage": "صفحة الطابور السابقة",
  "nextPage": "صفحة الطابور التالية",
  "actionFailed": "تعذر على الإضافة إكمال هذا الإجراء.",
  "invalidSitemap": "أدخل رابط HTTP(S) كاملًا لخريطة الموقع.",
  "sitemapLoaded": "تم تحميل خريطة الموقع",
  "delayError": "أدخل عدد ثوانٍ صحيحًا (10 ثوانٍ على الأقل).",
  "queueStarted": "بدأ الطابور",
  "stopRequested": "تم طلب الإيقاف",
  "allDataReset": "تمت إعادة ضبط البيانات مع الاحتفاظ باللغة.",
  "activityCopied": "تم نسخ النشاط",
  "copyFailed": "تعذر نسخ النشاط",
  "activityCleared": "تم مسح النشاط",
  "conversionLoadingTitle": "جارٍ قراءة السايت ماب",
  "conversionLoadingBody": "جارٍ جمع الروابط وإزالة المكرر…",
  "conversionSuccessTitle": "السايت ماب جاهز",
  "conversionSuccessBody": "الروابط جاهزة. افتح الإعدادات للمتابعة.",
  "conversionErrorTitle": "تعذر تحميل السايت ماب",
  "conversionErrorBody": "راجع الرابط وحاول مرة أخرى.",
  "retry": "إعادة المحاولة",
  "loadSitemapButton": "تحميل خريطة الموقع",
  "sourceIntro": "حدّد مصدر الروابط: خريطة موقع، ملف، أو لصق مباشر.",
  "directUrlsLabel": "أضف روابط",
  "sourcePaste": "لصق مباشر",
  "sourcePasteHint": "روابط",
  "sourceFile": "رفع ملف",
  "sourceFileHint": "txt · csv · json",
  "sourceSitemap": "خريطة موقع",
  "loadExample": "جرّب بمثال",
  "privacyNote": "كل حاجة بتشتغل داخل المتصفح، من غير أي خوادم وسيطة.",
  "directUrlsPlaceholder": "https://example.com/page-1\nhttps://example.com/page-2",
  "loadDirectUrlsButton": "إضافة الروابط",
  "uploadFileButton": "رفع ملف",
  "directUrlsHint": "رابط واحد في كل سطر: TXT أو CSV أو JSON.",
  "noDirectUrlsFound": "لم يتم العثور على روابط صالحة",
  "directUrlsAdded": "تمت إضافة الروابط",
  "indexDelayLabel": "الفاصل بين العمليات (ثوانٍ)",
  "indexDelayHint": "الحد الأدنى 10 ثوانٍ لحماية طلباتك من الرفض.",
  "customIndexDelayNote": "كل عملية تنتظر الفاصل الذي حددته، ناجحة أو فاشلة.",
  "customLimitDelayNote": "عند انتهاء الحصة يتوقف الطابور حتى تتجدد عند منتصف الليل.",
  "waitCustomIndexReason": "انتظار قبل الرابط التالي",
  "waitCustomLimitReason": "تم بلوغ الحد: انتظار إعادة المحاولة",
  "directSuccessTitle": "الروابط جاهزة",
  "directLinksMeta": "روابط مباشرة بدون فحص خريطة الموقع",
  "runElapsed": "مدة التشغيل {time}",
  "runEta": "متوقع الانتهاء: {time}",
  "retryErrors": "إعادة محاولة الأخطاء",
  "errorsRetried": "تمت إعادة {count} رابط فاشل إلى الطابور",
  "noErrorsToRetry": "مفيش روابط فاشلة تُعاد",
  "addMoreLinks": "إضافة روابط إضافية",
  "extraLinksHint": "نسيت رابط؟ الصقه هنا، وهيتضاف للطابور الحالي من غير ما يتأثر اللي موجود.",
  "extraLinksPlaceholder": "https://example.com/page-3\nhttps://example.com/page-4",
  "confirmExtraLinks": "إضافة للطابور",
  "extraLinksAdded": "تمت إضافة {count} رابط للطابور",
  "extraLinksNone": "مفيش روابط جديدة: كلها موجودة أو غير صالحة",
  "copyUrl": "نسخ الرابط",
  "urlCopied": "تم نسخ الرابط",
  "copyLinks": "نسخ الروابط",
  "linksCopied": "تم نسخ {count} رابط: كل رابط في سطر وفوقه سطر فارغ",
  "noLinksToCopy": "مفيش روابط للنسخ",
  "copyLinksFailed": "تعذر نسخ الروابط",
  "exportCsv": "تصدير CSV",
  "exportedCount": "تم تصدير {count} رابط في ملف CSV",
  "headerWaiting": "انتظار {time}",
  "quotaDialogTitle": "انتهت الحصة اليومية",
  "quotaDialogBody": "وصلت الإضافة لحد الفهرسة اليومي في Search Console وتوقف الطابور بأمان. جرّب غدًا بعد تجديد الحصة.",
  "quotaDialogOk": "تمام، هكمّل غدًا",
  "completionDialogTitle": "خلص الطابور!",
  "completionDialogBody": "تمت معالجة كل الروابط المؤهلة: {requested} تم إرسالها، {skipped} تم تخطيها، {errors} أخطاء.",
  "completionOk": "تمام",
  "stopBeforeSourceReset": "أوقف الطابور الأول قبل إعادة ضبط خطوة المصدر.",
  "sourceResetDone": "الخطوة الأولى جاهزة: أضف خريطة الموقع أو الصق روابطك.",
  "loadAll": "تحميل الكل",
  "directUrlsAddedCount": "تمت إضافة {count} رابط جديد للطابور",
  "aboutTitle": "IndexFlow · الفهرسة الجماعية",
  "aboutBody": "بتجمع روابطك من خريطة موقع أو ملف أو لصق مباشر وتفهرسها في Search Console تلقائيًا. واجهة عربية كاملة، بدون خوادم أو حسابات وسيطة.",
  "aboutOk": "فهمت",
  "aboutButton": "عن الإضافة",
  "directLoadingTitle": "جارٍ قراءة الروابط",
  "directLoadingBody": "جارٍ تجهيز الروابط وحذف المكرر وتتبع التحويلات..."
};
var activeLanguage = "ar";
var languageReady = false;
var wizardStep = 1;
var conversionStatus = "idle";
var conversionSource = "sitemap";
var conversionError = "";
var sitemapAutoLoadTimer;
function element(id) {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing UI element #${id}`);
  return found;
}
var ui = {
  wizardProgress: element("wizardProgress"),
  wizardControls: element("wizardControls"),
  wizardBackButton: element("wizardBackButton"),
  wizardNextButton: element("wizardNextButton"),
  wizardNextText: element("wizardNextText"),
  runTitle: element("runTitle"),
  headerPill: element("headerPill"),
  headerStatusText: element("headerStatusText"),
  headerQueueCount: element("headerQueueCount"),
  runElapsed: element("runElapsed"),
  runEta: element("runEta"),
  settingsEstimate: element("settingsEstimate"),
  sitemapForm: element("sitemapForm"),
  directUrls: element("directUrls"),
  directFile: element("directFile"),
  directFileName: element("directFileName"),
  loadDirectUrls: element("loadDirectUrls"),
  loadExampleButton: element("loadExampleButton"),
  statTotal: element("statTotal"),
  statQueue: element("statQueue"),
  statDup: element("statDup"),
  statValid: element("statValid"),
  ringFill: element("ringFill"),
  ringPct: element("ringPct"),
  indexDelayRange: element("indexDelayRange"),
  queueFilterChips: element("queueFilterChips"),
  loadSitemapButton: element("loadSitemapButton"),
  sitemapUrl: element("sitemapUrl"),
  formError: element("formError"),
  conversionCard: element("conversionCard"),
  conversionIcon: element("conversionIcon"),
  conversionTitle: element("conversionTitle"),
  conversionBody: element("conversionBody"),
  retryConversionButton: element("retryConversionButton"),
  discoverySummary: element("discoverySummary"),
  addMoreWrap: element("addMoreWrap"),
  addMoreLinksButton: element("addMoreLinksButton"),
  addMorePanel: element("addMorePanel"),
  extraLinksInput: element("extraLinksInput"),
  confirmExtraLinksButton: element("confirmExtraLinksButton"),
  cancelExtraLinksButton: element("cancelExtraLinksButton"),
  discoveryHeadline: element("discoveryHeadline"),
  discoveryMeta: element("discoveryMeta"),
  discoveryMetrics: element("discoveryMetrics"),
  discoveryWarning: element("discoveryWarning"),
  indexModeFieldset: element("indexModeFieldset"),
  indexDelaySeconds: element("indexDelaySeconds"),
  startButton: element("startButton"),
  stopButton: element("stopButton"),
  resetButton: element("resetButton"),
  runHelper: element("runHelper"),
  waitProgress: element("waitProgress"),
  waitReason: element("waitReason"),
  waitCountdown: element("waitCountdown"),
  waitProgressBar: element("waitProgressBar"),
  waitProgressFill: element("waitProgressFill"),
  waitNextAt: element("waitNextAt"),
  pendingCount: element("pendingCount"),
  processingCount: element("processingCount"),
  requestedCount: element("requestedCount"),
  skippedCount: element("skippedCount"),
  errorCount: element("errorCount"),
  progressLabel: element("progressLabel"),
  progressPercent: element("progressPercent"),
  progressBar: element("progressBar"),
  progressFill: element("progressFill"),
  queueTotalBadge: element("queueTotalBadge"),
  exportCsvButton: element("exportCsvButton"),
  copyLinksButton: element("copyLinksButton"),
  retryErrorsButton: element("retryErrorsButton"),
  quotaDialog: element("quotaDialog"),
  quotaDialogClose: element("quotaDialogClose"),
  completionDialog: element("completionDialog"),
  completionDialogClose: element("completionDialogClose"),
  completionCopyLinks: element("completionCopyLinks"),
  aboutDialog: element("aboutDialog"),
  aboutAvatar: element("aboutAvatar"),
  aboutClose: element("aboutClose"),
  aboutButton: element("aboutButton"),
  brandAvatar: element("brandAvatar"),
  queueSearch: element("queueSearch"),
  queueFilter: element("queueFilter"),
  queueList: element("queueList"),
  queueEmpty: element("queueEmpty"),
  pagination: element("pagination"),
  previousPage: element("previousPage"),
  nextPage: element("nextPage"),
  pageLabel: element("pageLabel"),
  activityLog: element("activityLog"),
  logEmpty: element("logEmpty"),
  logBody: element("logBody"),
  toggleLogButton: element("toggleLogButton"),
  copyLogsButton: element("copyLogsButton"),
  clearLogsButton: element("clearLogsButton"),
  resetDialog: element("resetDialog"),
  toast: element("toast")
};
function makePreviewState() {
  const preview = createDefaultState();
  preview.settings = {
    sitemapUrl: "https://example.com/sitemap_index.xml",
    indexMode: "both",
    delaySeconds: DEFAULT_OPERATION_DELAY_SECONDS,
    limitDelaySeconds: DEFAULT_LIMIT_DELAY_SECONDS,
    language: "auto"
  };
  preview.runState = { status: "running", runId: "preview", stopRequested: false, currentItemId: "preview-2", startedAt: Date.now() - 92e3 };
  const statuses = ["request_sent", "processing", "pending", "pending", "skipped_mode", "error"];
  preview.queue = statuses.map((status, index) => ({
    id: `preview-${index + 1}`,
    url: `https://example.com/${["guides/getting-started", "blog/technical-seo", "products/site-audit", "resources/checklist", "about", "archive/old-page"][index] ?? index}`,
    normalizedUrl: `https://example.com/page-${index}`,
    status,
    gscPageStatus: index === 0 || index === 4 ? "indexed_page" : index === 1 ? "new_page" : "unknown",
    outcome: status === "request_sent" ? "Indexing request accepted" : status === "skipped_mode" ? "Skipped by New only mode" : status === "error" ? "Inspection timed out" : void 0,
    attemptCount: status === "pending" ? 0 : 1,
    createdAt: Date.now() - (index + 1) * 45e3,
    startedAt: status === "processing" ? Date.now() - 8e3 : void 0,
    finishedAt: status !== "pending" && status !== "processing" ? Date.now() - index * 12e3 : void 0
  }));
  preview.stats = computeStats(preview.queue);
  preview.discovery = {
    sourceUrl: preview.settings.sitemapUrl,
    sitemapCount: 8,
    discoveredCount: 246,
    duplicateCount: 12,
    historySkippedCount: 31,
    invalidCount: 0,
    queuedCount: preview.queue.length,
    failures: [],
    loadedAt: Date.now()
  };
  preview.logs = [
    { id: "l1", timestamp: Date.now() - 8e4, level: "success", message: "تم تحميل خريطة الموقع: 203 رابطًا في الطابور، 31 طُلبت سابقًا، 12 مكررًا." },
    { id: "l2", timestamp: Date.now() - 32e3, level: "info", message: "بدأ الطابور بـ 203 رابطًا في الانتظار." },
    { id: "l3", timestamp: Date.now() - 8e3, level: "info", message: "جارٍ فحص https://example.com/blog/technical-seo" }
  ];
  return preview;
}
async function send(message) {
  if (!isExtensionContext) return { success: true, state };
  return chrome.runtime.sendMessage(message);
}
function localeUrl() {
  const relative = "i18n/ar.json";
  return isExtensionContext ? chrome.runtime.getURL(relative) : new URL(relative, document.baseURI).toString();
}
async function loadDictionary() {
  const response = await fetch(localeUrl());
  if (!response.ok) throw new Error("تعذر تحميل ملف الترجمة العربية.");
  return response.json();
}
function t(key, replacements = {}) {
  const template = dictionary[key] ?? fallbackDictionary[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_match, name) => String(replacements[name] ?? `{${name}}`));
}
function applyTranslations() {
  document.documentElement.lang = "ar";
  document.documentElement.dir = "rtl";
  document.title = t("appTitle");
  for (const node of document.querySelectorAll("[data-i18n]")) {
    const key = node.dataset.i18n;
    if (key) node.textContent = t(key);
  }
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) {
    const key = node.dataset.i18nPlaceholder;
    if (key) node.setAttribute("placeholder", t(key));
  }
  ui.previousPage.setAttribute("aria-label", t("previousPage"));
  ui.nextPage.setAttribute("aria-label", t("nextPage"));
  ui.copyLogsButton.setAttribute("aria-label", t("copyLog"));
  ui.copyLogsButton.title = t("copyLog");
  ui.clearLogsButton.setAttribute("aria-label", t("clearLog"));
  ui.clearLogsButton.title = t("clearLog");
  ui.toggleLogButton.setAttribute("aria-label", t("logShow"));
  ui.toggleLogButton.title = t("logShow");
  ui.exportCsvButton.setAttribute("aria-label", t("exportCsv"));
  ui.exportCsvButton.title = t("exportCsv");
  ui.copyLinksButton.setAttribute("aria-label", t("copyLinks"));
  ui.copyLinksButton.title = t("copyLinks");
  ui.retryErrorsButton.setAttribute("aria-label", t("retryErrors"));
  ui.retryErrorsButton.title = t("retryErrors");
  ui.aboutButton.setAttribute("aria-label", t("aboutButton"));
  ui.aboutButton.title = t("aboutButton");
}
async function initLanguage() {
  if (languageReady) return;
  try {
    dictionary = await loadDictionary();
  } catch (error) {
    console.error(error);
  }
  languageReady = true;
  applyTranslations();
  render();
}
function flyAvatarHome() {
  const dialog = ui.aboutDialog;
  const avatar = ui.aboutAvatar;
  const target = ui.brandAvatar;
  const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || !avatar || !target) {
    dialog.close();
    return;
  }
  const from = avatar.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  dialog.close();
  if (from.width === 0 || to.width === 0) return;
  const clone = avatar.cloneNode(false);
  clone.removeAttribute("id");
  clone.className = "about-fly-avatar";
  clone.style.position = "fixed";
  clone.style.left = `${from.left}px`;
  clone.style.top = `${from.top}px`;
  clone.style.width = `${from.width}px`;
  clone.style.height = `${from.height}px`;
  clone.style.margin = "0";
  clone.style.zIndex = "99";
  clone.style.pointerEvents = "none";
  document.body.append(clone);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = to.width / from.width;
  const lift = 42;
  const animation = clone.animate([
    { transform: "translate(0px, 0px) scale(1) rotate(0deg)" },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(${(1 + scale) / 2}) rotate(-4deg)`, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(-9deg)` }
  ], { duration: 500, easing: "cubic-bezier(.3,.7,.3,1)", fill: "forwards" });
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    clone.remove();
    try {
      target.animate([{ transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 220, easing: "ease-out" });
    } catch {
    }
  };
  animation.onfinish = settle;
  animation.oncancel = settle;
  const onHidden = () => {
    if (document.hidden) {
      try {
        animation.cancel();
      } catch {
      }
      settle();
    }
  };
  document.addEventListener("visibilitychange", onHidden, { once: true });
  window.setTimeout(() => {
    document.removeEventListener("visibilitychange", onHidden);
    settle();
  }, 950);
}
function showToast(message, level = "normal") {
  window.clearTimeout(toastTimeout);
  ui.toast.textContent = message;
  ui.toast.className = `toast visible${level === "error" ? " error" : ""}`;
  toastTimeout = window.setTimeout(() => {
    ui.toast.className = "toast";
  }, 3200);
}
function setFormError(message = "") {
  ui.formError.textContent = message;
}
function setBusy(action) {
  busyAction = action;
  renderControls();
}
function runStatusLabel(status) {
  const keys = {
    idle: "statusIdle",
    running: "statusRunning",
    stopping: "statusStopping",
    stopped: "statusStopped",
    completed: "statusCompleted"
  };
  return t(keys[status]);
}
function statusLabel(status) {
  const keys = {
    pending: "pending",
    processing: "processing",
    request_sent: "requested",
    skipped_mode: "skipped",
    quota_blocked: "quotaBlocked",
    error: "errors"
  };
  return t(keys[status]);
}
function gscStatusLabel(status) {
  if (status === "new_page") return t("gscNewPage");
  if (status === "indexed_page") return t("gscOnGoogle");
  return t("gscUnknown");
}
function formatTime(timestamp) {
  if (!timestamp) return "";
  return new Intl.DateTimeFormat(activeLanguage, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(timestamp);
}
function formatCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1e3));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
function formatClockDuration(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1e3));
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
var lastWaitSig = "";
function renderWaitProgress() {
  const wait = state.runState.wait;
  const now = Date.now();
  const active = state.runState.status === "running" && wait !== void 0 && wait.until > now;
  const countdown = active ? formatCountdown(wait.until - now) : "";
  const duration = active ? Math.max(1, wait.until - wait.startedAt) : 1;
  const percent = active ? Math.round(Math.min(duration, Math.max(0, now - wait.startedAt)) / duration * 100) : 0;
  const elapsedActive = (state.runState.status === "running" || state.runState.status === "stopping") && Number.isFinite(state.runState.startedAt);
  const elapsedText = elapsedActive ? formatClockDuration(now - state.runState.startedAt) : "";
  const headerText = active ? t("headerWaiting", { time: countdown }) : runStatusLabel(state.runState.status);
  const sig = [state.runState.status, active, countdown, percent, elapsedText, headerText].join("|");
  if (sig === lastWaitSig) return;
  lastWaitSig = sig;
  ui.waitProgress.hidden = !active;
  renderRunElapsed();
  ui.headerStatusText.textContent = headerText;
  if (!active || !wait) return;
  const reason = wait.reason === "quota" ? t("waitCustomLimitReason") : wait.reason === "skipped" ? t("waitSkippedReason") : t("waitCustomIndexReason");
  ui.waitProgress.dataset.reason = wait.reason;
  ui.waitReason.textContent = reason;
  ui.waitCountdown.textContent = countdown;
  ui.waitProgressFill.style.width = `${percent}%`;
  ui.waitProgressBar.setAttribute("aria-label", reason);
  ui.waitProgressBar.setAttribute("aria-valuenow", String(percent));
  ui.waitProgressBar.setAttribute("aria-valuetext", countdown);
  ui.waitNextAt.textContent = t("nextOperationAt", { time: formatTime(wait.until) });
}
function formatEtaMinutes(minutes) {
  if (minutes < 60) return `${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} ساعة و${rest} دقيقة` : `${hours} ساعة`;
}
function renderRunElapsed() {
  const runState = state.runState;
  const active = (runState.status === "running" || runState.status === "stopping") && Number.isFinite(runState.startedAt);
  ui.runElapsed.hidden = !active;
  if (active) ui.runElapsed.textContent = t("runElapsed", { time: formatClockDuration(Date.now() - runState.startedAt) });
  const remaining = state.stats.pending + state.stats.processing;
  const showEta = runState.status === "running" && remaining > 0;
  ui.runEta.hidden = !showEta;
  if (showEta) {
    const minutes = Math.max(1, Math.round(remaining * (state.settings.delaySeconds + 25) / 60));
    ui.runEta.textContent = t("runEta", { time: formatEtaMinutes(minutes) });
  }
}
function renderHeader() {
  ui.runTitle.textContent = runStatusLabel(state.runState.status);
  ui.headerPill.dataset.status = state.runState.status;
  ui.headerStatusText.textContent = runStatusLabel(state.runState.status);
  const total = state.stats.total;
  ui.headerQueueCount.hidden = total === 0;
  if (total > 0) ui.headerQueueCount.textContent = t("queueCount", { count: total.toLocaleString(activeLanguage) });
}
function setWizardStep(step) {
  if (step < 1 || step > 4) return;
  if (step === 2 && conversionStatus === "idle") return;
  if (step >= 3 && !state.discovery) return;
  wizardStep = step;
  renderWizard();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
async function backToSourceStep() {
  if (state.runState.status === "running" || state.runState.status === "stopping") {
    showToast(t("stopBeforeSourceReset"), "error");
    return;
  }
  wizardStep = 1;
  conversionStatus = "idle";
  conversionError = "";
  ui.directUrls.value = "";
  ui.directFile.value = "";
  ui.directFileName.hidden = true;
  ui.directFileName.textContent = "";
  try {
    await applyResponse(await send({ type: "RESET_SOURCE" }), t("sourceResetDone"));
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  } finally {
    render();
  }
}
function goBackOneStep() {
  if (wizardStep === 1) return;
  if (wizardStep === 2) {
    void backToSourceStep();
    return;
  }
  if (conversionStatus === "idle" && state.discovery) conversionStatus = "success";
  wizardStep = wizardStep - 1;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function renderWizard() {
  for (const panel of document.querySelectorAll("[data-wizard-step]")) {
    const isCurrent = String(panel.dataset.wizardStep).split(" ").map(Number).includes(wizardStep);
    panel.hidden = !isCurrent;
  }
  for (const button of ui.wizardProgress.querySelectorAll(".wizard-step")) {
    const step = Number(button.dataset.step);
    button.classList.toggle("active", step === wizardStep);
    button.classList.toggle("complete", step < wizardStep);
    button.disabled = step === 2 ? conversionStatus === "idle" : step >= 3 ? !state.discovery : false;
    if (step === wizardStep) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  ui.wizardBackButton.hidden = wizardStep === 1;
  const hasSitemapValue = Boolean(ui.sitemapUrl.value.trim());
  const hasDirectValue = parseDirectLinks(ui.directUrls.value).length > 0;
  const bothSourcesOnStepOne = wizardStep === 1 && hasSitemapValue && hasDirectValue;
  ui.wizardNextButton.hidden = wizardStep === 4 || wizardStep === 1 && !bothSourcesOnStepOne;
  ui.wizardNextButton.disabled = busyAction !== null || wizardStep === 2 && conversionStatus !== "success";
  if (wizardStep === 3) {
    const pendingCount = state.queue.filter((item) => item.status === "pending").length;
    const estimateMinutes = Math.max(1, Math.round(pendingCount * (state.settings.delaySeconds + 25) / 60));
    ui.settingsEstimate.textContent = pendingCount > 0 ? `حوالي ${formatEtaMinutes(estimateMinutes)}` : "0 دقيقة";
  }
  ui.wizardNextText.textContent = wizardStep === 1 ? t("loadAll") : wizardStep === 2 ? t("continueToSettings") : t("next");
}
function renderConversion() {
  ui.conversionCard.dataset.status = conversionStatus;
  ui.conversionIcon.classList.toggle("spinning", conversionStatus === "loading");
  ui.retryConversionButton.hidden = conversionStatus !== "error";
  ui.retryConversionButton.disabled = busyAction !== null;
  if (conversionStatus === "success") {
    ui.conversionTitle.textContent = state.discovery?.sourceUrl === "direct-links" ? t("directSuccessTitle") : t("conversionSuccessTitle");
    ui.conversionBody.textContent = t("conversionSuccessBody");
  } else if (conversionStatus === "error") {
    ui.conversionTitle.textContent = t("conversionErrorTitle");
    ui.conversionBody.textContent = conversionError || t("conversionErrorBody");
  } else if (conversionSource === "direct") {
    ui.conversionTitle.textContent = t("directLoadingTitle");
    ui.conversionBody.textContent = t("directLoadingBody");
  } else {
    ui.conversionTitle.textContent = t("conversionLoadingTitle");
    ui.conversionBody.textContent = t("conversionLoadingBody");
  }
}
function renderDiscovery() {
  const discovery = state.discovery;
  const showSummary = Boolean(discovery) && conversionStatus === "success";
  ui.discoverySummary.hidden = !showSummary;
  ui.addMoreWrap.hidden = !showSummary;
  if (!showSummary) {
    ui.addMorePanel.hidden = true;
    ui.addMoreLinksButton.setAttribute("aria-expanded", "false");
  }
  if (!discovery) return;
  ui.discoveryHeadline.textContent = t("sitemapReadyCount", { count: state.stats.total.toLocaleString(activeLanguage) });
  ui.discoveryMeta.textContent = discovery.sourceUrl === "direct-links" ? t("directLinksMeta") : t("documentsScanned", { count: discovery.sitemapCount.toLocaleString(activeLanguage) });
  ui.discoveryMetrics.replaceChildren();
  const metrics = [
    ["found", discovery.discoveredCount],
    ["queued", state.stats.total],
    ["history", discovery.historySkippedCount],
    ["duplicates", discovery.duplicateCount]
  ];
  for (const [key, value] of metrics) {
    const chip = document.createElement("span");
    chip.className = "metric-chip";
    const strong = document.createElement("strong");
    strong.textContent = value.toLocaleString(activeLanguage);
    chip.append(strong, ` ${t(key)}`);
    ui.discoveryMetrics.append(chip);
  }
  const warningCount = discovery.failures.length;
  ui.discoveryWarning.hidden = warningCount === 0;
  ui.discoveryWarning.textContent = warningCount > 0 ? t("childFailures", { count: warningCount.toLocaleString(activeLanguage) }) : "";
}
function renderSettings() {
  if (document.activeElement !== ui.sitemapUrl) ui.sitemapUrl.value = state.settings.sitemapUrl;
  for (const input of document.querySelectorAll('input[name="indexMode"]')) {
    input.checked = input.value === state.settings.indexMode;
  }
  if (document.activeElement !== ui.indexDelaySeconds) ui.indexDelaySeconds.value = String(state.settings.delaySeconds);
  ui.indexDelayRange.value = String(Math.min(600, Math.max(10, state.settings.delaySeconds)));
}
function renderControls() {
  const running = state.runState.status === "running" || state.runState.status === "stopping";
  const pending = state.stats.pending;
  const disabled = busyAction !== null;
  ui.sitemapUrl.disabled = disabled;
  ui.indexModeFieldset.disabled = running || disabled;
  ui.indexDelaySeconds.disabled = running || disabled;
  ui.startButton.disabled = running || pending === 0 || disabled;
  ui.stopButton.disabled = !running || state.runState.status === "stopping" || disabled;
  ui.resetButton.disabled = disabled;
  ui.clearLogsButton.disabled = state.logs.length === 0 || disabled;
  ui.copyLogsButton.disabled = state.logs.length === 0;
  ui.exportCsvButton.disabled = state.stats.total === 0;
  ui.copyLinksButton.disabled = state.stats.total === 0;
  ui.retryErrorsButton.disabled = state.stats.errors === 0 || running || disabled;
  ui.addMoreLinksButton.disabled = disabled;
  ui.confirmExtraLinksButton.disabled = disabled;
  if (state.runState.status === "running") {
    const current = state.queue.find((item) => item.status === "processing");
    ui.runHelper.textContent = current ? t("runInspecting", { url: current.url }) : t("runPreparing");
  } else if (state.runState.status === "stopping") {
    ui.runHelper.textContent = t("runStopping");
  } else if (state.runState.status === "completed") {
    ui.runHelper.textContent = t("runComplete");
  } else if (pending > 0) {
    ui.runHelper.textContent = t("runUrlsReady", { count: pending.toLocaleString(activeLanguage) });
  } else if (state.stats.quotaBlocked > 0) {
    ui.runHelper.textContent = t("runQuotaWaiting", { count: state.stats.quotaBlocked.toLocaleString(activeLanguage) });
  } else {
    ui.runHelper.textContent = t("runLoadHint");
  }
}
function renderStats() {
  ui.pendingCount.textContent = (state.stats.pending + state.stats.quotaBlocked).toLocaleString(activeLanguage);
  ui.processingCount.textContent = state.stats.processing.toLocaleString(activeLanguage);
  ui.requestedCount.textContent = state.stats.requested.toLocaleString(activeLanguage);
  ui.skippedCount.textContent = state.stats.skipped.toLocaleString(activeLanguage);
  ui.errorCount.textContent = state.stats.errors.toLocaleString(activeLanguage);
  const terminal = state.stats.requested + state.stats.skipped + state.stats.errors;
  const percent = state.stats.total === 0 ? 0 : Math.round(terminal / state.stats.total * 100);
  ui.progressLabel.textContent = state.stats.total === 0 ? t("noUrlsLoaded") : t("progressFinished", {
    finished: terminal.toLocaleString(activeLanguage),
    total: state.stats.total.toLocaleString(activeLanguage)
  });
  ui.progressPercent.textContent = `${percent.toLocaleString(activeLanguage)}%`;
  ui.progressFill.style.width = `${percent}%`;
  ui.progressBar.setAttribute("aria-valuenow", String(percent));
  const ringLength = 2 * Math.PI * 27;
  ui.ringFill.style.strokeDasharray = String(ringLength);
  ui.ringFill.style.strokeDashoffset = String(ringLength * (1 - percent / 100));
  ui.ringPct.textContent = `${percent.toLocaleString(activeLanguage)}%`;
  const total = state.stats.total;
  const pendingTotal = state.stats.pending + state.stats.quotaBlocked;
  const duplicates = state.discovery?.duplicateCount ?? 0;
  ui.statTotal.textContent = total.toLocaleString(activeLanguage);
  ui.statQueue.textContent = pendingTotal.toLocaleString(activeLanguage);
  ui.statDup.textContent = duplicates.toLocaleString(activeLanguage);
  ui.statValid.textContent = Math.max(0, total - state.stats.skipped).toLocaleString(activeLanguage);
}
function filteredQueue() {
  const search = ui.queueSearch.value.trim().toLowerCase();
  const filter = ui.queueFilter.value;
  return state.queue.filter((item) => {
    const matchesSearch = !search || item.url.toLowerCase().includes(search) || (item.outcome ?? "").toLowerCase().includes(search);
    const matchesStatus = filter === "all" || item.status === filter;
    return matchesSearch && matchesStatus;
  });
}
function createQueueRow(item, absoluteIndex) {
  const row = document.createElement("article");
  row.className = "queue-item";
  row.dataset.status = item.status;
  row.dataset.itemId = item.id;
  const index = document.createElement("span");
  index.className = "queue-index";
  index.textContent = item.status === "processing" ? "\u25B6" : String(absoluteIndex + 1);
  const copy = document.createElement("div");
  copy.className = "queue-copy";
  const url = document.createElement("span");
  url.className = "queue-url";
  const term = ui.queueSearch.value.trim().toLowerCase();
  const termIndex = term ? item.url.toLowerCase().indexOf(term) : -1;
  if (termIndex === -1) {
    url.textContent = item.url;
  } else {
    const lower = item.url.toLowerCase();
    let cursor = 0;
    let idx = termIndex;
    while (idx !== -1) {
      if (idx > cursor) url.append(document.createTextNode(item.url.slice(cursor, idx)));
      const mark = document.createElement("mark");
      mark.textContent = item.url.slice(idx, idx + term.length);
      url.append(mark);
      cursor = idx + term.length;
      idx = lower.indexOf(term, cursor);
    }
    if (cursor < item.url.length) url.append(document.createTextNode(item.url.slice(cursor)));
  }
  url.title = item.url;
  const meta = document.createElement("div");
  meta.className = "queue-meta";
  const time = document.createElement("span");
  time.textContent = formatTime(item.finishedAt ?? item.startedAt ?? item.createdAt);
  const outcome = document.createElement("span");
  outcome.className = "queue-outcome";
  outcome.textContent = item.outcome ?? (item.attemptCount ? t("attempt", { count: item.attemptCount }) : t("waiting"));
  outcome.title = item.outcome ?? "";
  meta.append(time, outcome);
  copy.append(url, meta);
  const badges = document.createElement("div");
  badges.className = "status-stack";
  const status = document.createElement("span");
  status.className = `status-badge ${item.status}`;
  status.textContent = statusLabel(item.status);
  badges.append(status);
  if (item.gscPageStatus !== "unknown") {
    const page = document.createElement("span");
    page.className = "page-badge";
    page.textContent = gscStatusLabel(item.gscPageStatus);
    badges.append(page);
  }
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "icon-button row-copy";
  copyBtn.setAttribute("aria-label", t("copyUrl"));
  copyBtn.title = t("copyUrl");
  copyBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
  copyBtn.addEventListener("click", () => {
    void navigator.clipboard.writeText(item.url).then(() => showToast(t("urlCopied")), () => showToast(t("copyFailed"), "error"));
  });
  badges.append(copyBtn);
  row.append(index, copy, badges);
  return row;
}
function renderQueue() {
  const items = filteredQueue();
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  queuePage = Math.min(queuePage, pages);
  const start = (queuePage - 1) * PAGE_SIZE;
  const pageItems = items.slice(start, start + PAGE_SIZE);
  ui.queueTotalBadge.textContent = t("queueCount", { count: state.queue.length.toLocaleString(activeLanguage) });
  for (const chip of ui.queueFilterChips.querySelectorAll(".fchip")) {
    const active = chip.dataset.filter === ui.queueFilter.value;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", String(active));
  }
  ui.queueList.replaceChildren(...pageItems.map((item, index) => createQueueRow(item, start + index)));
  ui.queueEmpty.hidden = pageItems.length > 0;
  ui.pagination.hidden = items.length <= PAGE_SIZE;
  ui.pageLabel.textContent = t("pageOf", { page: queuePage.toLocaleString(activeLanguage), pages: pages.toLocaleString(activeLanguage) });
  ui.previousPage.disabled = queuePage <= 1;
  ui.nextPage.disabled = queuePage >= pages;
  const processing = pageItems.find((item) => item.status === "processing");
  if (processing && processing.id !== lastProcessingItemId) {
    lastProcessingItemId = processing.id;
    window.requestAnimationFrame(() => {
      ui.queueList.querySelector(`[data-item-id="${CSS.escape(processing.id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  } else if (!processing) {
    lastProcessingItemId = void 0;
  }
}
function renderLogs() {
  const entries = state.logs.slice(-100);
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    const row = document.createElement("div");
    row.className = `log-entry ${entry.level}`;
    const time = document.createElement("time");
    time.dateTime = new Date(entry.timestamp).toISOString();
    time.textContent = formatTime(entry.timestamp);
    const message = document.createElement("span");
    message.textContent = entry.message;
    row.append(time, message);
    fragment.append(row);
  }
  ui.activityLog.replaceChildren(fragment);
  ui.activityLog.hidden = entries.length === 0;
  ui.logEmpty.hidden = entries.length > 0;
  if (entries.length > 0) ui.activityLog.scrollTop = ui.activityLog.scrollHeight;
}
var lastQuotaNoticeShown = 0;
var lastCompletionShown = 0;
function maybeShowCompletionDialog() {
  const notice = state.completionNotice;
  if (!notice || !Number.isFinite(notice.at) || notice.at === lastCompletionShown) return;
  lastCompletionShown = notice.at;
  if (Date.now() - notice.at > 3e5) return;
  if (ui.queueFilter.value === "processing" || ui.queueFilter.value === "pending") {
    ui.queueFilter.value = "all";
    queuePage = 1;
  }
  ui.completionDialogBody.textContent = t("completionDialogBody", {
    requested: Number(notice.requested ?? 0).toLocaleString(activeLanguage),
    skipped: Number(notice.skipped ?? 0).toLocaleString(activeLanguage),
    errors: Number(notice.errors ?? 0).toLocaleString(activeLanguage)
  });
  if (!ui.completionDialog.open && typeof ui.completionDialog.showModal === "function") ui.completionDialog.showModal();
}
function maybeShowQuotaDialog() {
  const notice = state.quotaNotice;
  if (!notice || !Number.isFinite(notice.at) || notice.at === lastQuotaNoticeShown) return;
  lastQuotaNoticeShown = notice.at;
  if (!ui.quotaDialog.open && typeof ui.quotaDialog.showModal === "function") ui.quotaDialog.showModal();
}
var renderCoalesceTimer = 0;
function scheduleRender() {
  if (renderCoalesceTimer) return;
  renderCoalesceTimer = window.setTimeout(() => {
    renderCoalesceTimer = 0;
    render();
  }, 400);
}
function render() {
  state.stats = computeStats(state.queue);
  maybeShowQuotaDialog();
  maybeShowCompletionDialog();
  renderHeader();
  renderConversion();
  renderDiscovery();
  renderSettings();
  renderControls();
  renderWaitProgress();
  renderStats();
  renderQueue();
  renderLogs();
  renderWizard();
}
async function applyResponse(response, successMessage) {
  if (!response.success) throw new Error(response.error ?? t("actionFailed"));
  if (response.state) state = response.state;
  render();
  if (successMessage) showToast(successMessage);
}
async function stopCurrentQueueForReplacement() {
  if (state.runState.status !== "running" && state.runState.status !== "stopping") return;
  if (!isExtensionContext) {
    state.runState = { status: "stopped", stopRequested: false, stoppedAt: Date.now() };
    return;
  }
  await applyResponse(await send({ type: "STOP_QUEUE" }));
  const deadline = Date.now() + 55e3;
  while (Date.now() < deadline) {
    const response = await send({ type: "GET_STATE" });
    if (!response.success) throw new Error(response.error ?? t("actionFailed"));
    if (response.state) state = response.state;
    if (state.runState.status !== "running" && state.runState.status !== "stopping") return;
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  }
  throw new Error(t("actionFailed"));
}
function parseDirectLinks(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return [...new Set(parsed.map((value) => String(value).trim()).filter((value) => /^https?:\/\//i.test(value)))];
      }
    } catch {
    }
  }
  return [...new Set(trimmed.split(/\r?\n|,|\s+(?=https?:\/\/)/).map((value) => value.trim().replace(/^[<([\]]+/, "").replace(/[>)\]]+$/, "").replace(/^(?:[-*•·]|[0-9]+[.)-])\s*/, "").replace(/["']/g, "").trim()).filter((value) => /^https?:\/\//i.test(value)))];
}
async function loadDirect() {
  if (busyAction === "load") return;
  const urls = parseDirectLinks(ui.directUrls.value);
  if (urls.length === 0) {
    showToast(t("noDirectUrlsFound"), "error");
    return;
  }
  setFormError();
  conversionError = "";
  conversionSource = "direct";
  conversionStatus = "loading";
  wizardStep = 2;
  setBusy("load");
  render();
  try {
    await stopCurrentQueueForReplacement();
    await applyResponse(await send({ type: "LOAD_DIRECT_URLS", urls }), t("directUrlsAddedCount", { count: Number(state.discovery?.queuedCount ?? 0).toLocaleString(activeLanguage) }));
    conversionStatus = "success";
    if (ui.completionDialog.open) ui.completionDialog.close();
    ui.directUrls.value = "";
    ui.directFile.value = "";
    ui.directFileName.hidden = true;
    ui.directFileName.textContent = "";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    conversionStatus = "error";
    conversionError = message;
    showToast(message, "error");
  } finally {
    setBusy(null);
    render();
  }
}
async function addExtraLinks() {
  if (busyAction === "addMore") return;
  const urls = parseDirectLinks(ui.extraLinksInput.value);
  if (urls.length === 0) {
    showToast(t("noDirectUrlsFound"), "error");
    return;
  }
  const beforeTotal = state.stats.total;
  setBusy("addMore");
  try {
    const response = await send({ type: "LOAD_DIRECT_URLS", urls });
    const added = Math.max(0, (response.state?.stats?.total ?? beforeTotal) - beforeTotal);
    await applyResponse(response, added > 0 ? t("extraLinksAdded", { count: added.toLocaleString(activeLanguage) }) : t("extraLinksNone"));
    if (added > 0) ui.extraLinksInput.value = "";
    ui.addMorePanel.hidden = true;
    ui.addMoreLinksButton.setAttribute("aria-expanded", "false");
    ui.addMoreLinksButton.focus();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  } finally {
    setBusy(null);
    render();
  }
}
async function handlePrimaryLoad(scope = "auto") {
  if (busyAction === "load") return;
  const sitemapUrl = ui.sitemapUrl.value.trim();
  const hasDirect = parseDirectLinks(ui.directUrls.value).length > 0;
  if (scope === "sitemap") {
    if (sitemapUrl) {
      await handleLoadSitemap();
      return;
    }
    if (hasDirect) {
      await loadDirect();
      return;
    }
    if (state.discovery && conversionStatus !== "error") {
      setWizardStep(2);
      return;
    }
    setFormError(t("invalidSitemap"));
    ui.sitemapUrl.focus();
    return;
  }
  let loadedAnything = false;
  if (sitemapUrl) {
    await handleLoadSitemap();
    loadedAnything = conversionStatus === "success";
  }
  if (parseDirectLinks(ui.directUrls.value).length > 0) {
    await loadDirect();
    loadedAnything = loadedAnything || conversionStatus === "success";
  }
  if (!loadedAnything && !sitemapUrl && !hasDirect) {
    if (state.discovery && conversionStatus !== "error") {
      setWizardStep(2);
      return;
    }
    setFormError(t("invalidSitemap"));
    ui.sitemapUrl.focus();
  }
}
async function handleLoadSitemap() {
  if (busyAction === "load") return;
  window.clearTimeout(sitemapAutoLoadTimer);
  const sitemapUrl = ui.sitemapUrl.value.trim();
  try {
    const parsed = new URL(sitemapUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
  } catch {
    setFormError(t("invalidSitemap"));
    ui.sitemapUrl.focus();
    return;
  }
  setFormError();
  conversionError = "";
  conversionSource = "sitemap";
  conversionStatus = "loading";
  wizardStep = 2;
  setBusy("load");
  render();
  try {
    await stopCurrentQueueForReplacement();
    await applyResponse(await send({ type: "LOAD_SITEMAP", sitemapUrl }), `${t("sitemapLoaded")} · ${t("sitemapReadyCount", { count: Number(state.discovery?.queuedCount ?? 0).toLocaleString(activeLanguage) })}`);
    conversionStatus = "success";
    if (ui.completionDialog.open) ui.completionDialog.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    conversionStatus = "error";
    conversionError = message;
    showToast(message, "error");
  } finally {
    setBusy(null);
    render();
  }
}
async function saveSettings(settings) {
  try {
    await applyResponse(await send({ type: "UPDATE_SETTINGS", settings }));
    return true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
    const response = await send({ type: "GET_STATE" });
    if (response.state) state = response.state;
    render();
    return false;
  }
}
async function runAction(action) {
  setBusy(action);
  try {
    const response = await send({ type: action === "start" ? "START_QUEUE" : "STOP_QUEUE" });
    await applyResponse(response, action === "start" ? t("queueStarted") : t("stopRequested"));
    if (action === "start" && ui.completionDialog.open) ui.completionDialog.close();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "error");
  } finally {
    setBusy(null);
  }
}
function logText() {
  return state.logs.map((entry) => `[${new Date(entry.timestamp).toLocaleString(activeLanguage)}] ${entry.level.toUpperCase()}: ${entry.message}`).join("\n");
}
function collectLinksForCopy() {
  const sent = state.queue.filter((item) => item.status === "request_sent").map((item) => item.url);
  const source = sent.length > 0 ? sent : state.queue.map((item) => item.url);
  return [...new Set(source)];
}
function fallbackCopyText(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-9999px";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
  }
  area.remove();
  return copied;
}
function formatLinksForCopy(links) {
  return links.join("\n\n");
}
async function copyLinksList() {
  const links = collectLinksForCopy();
  if (links.length === 0) {
    showToast(t("noLinksToCopy"), "error");
    return;
  }
  const text = formatLinksForCopy(links);
  let copied;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    copied = fallbackCopyText(text);
  }
  if (copied) showToast(t("linksCopied", { count: String(links.length) }));
  else showToast(t("copyLinksFailed"), "error");
}
function exportCsv() {
  const items = filteredQueue();
  if (items.length === 0) return;
  const escapeCell = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = [["الرابط", "الحالة", "حالة Google", "النتيجة", "المحاولات", "تاريخ الإنشاء", "تاريخ الانتهاء"]];
  for (const item of items) {
    rows.push([
      item.url,
      statusLabel(item.status),
      gscStatusLabel(item.gscPageStatus),
      item.outcome ?? "",
      item.attemptCount ?? 0,
      item.createdAt ? new Date(item.createdAt).toISOString() : "",
      item.finishedAt ? new Date(item.finishedAt).toISOString() : ""
    ]);
  }
  const csv = "\uFEFF" + rows.map((row) => row.map(escapeCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `indexflow-queue-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 4e3);
  showToast(t("exportedCount", { count: items.length.toLocaleString(activeLanguage) }));
}
async function ingestFile(file) {
  ui.directFileName.hidden = false;
  ui.directFileName.textContent = file.name;
  ui.directFileName.title = file.name;
  try {
    ui.directUrls.value = await file.text();
  } catch {
    showToast(t("noDirectUrlsFound"), "error");
    return;
  }
  await loadDirect();
}
function bindEvents() {
  ui.loadDirectUrls.addEventListener("click", () => void loadDirect());
  ui.loadExampleButton.addEventListener("click", () => {
    ui.directUrls.value = "https://example.com/page-1\nhttps://example.com/page-2\nhttps://example.com/page-3";
    ui.directUrls.dispatchEvent(new Event("input"));
    ui.directUrls.focus();
  });
  for (const card of document.querySelectorAll("[data-source]")) {
    card.addEventListener("click", () => {
      const source = card.dataset.source;
      if (source === "file") ui.directFile.click();
      else if (source === "sitemap") ui.sitemapUrl.focus();
      else ui.directUrls.focus();
    });
  }
  ui.directUrls.addEventListener("input", () => renderWizard());
  ui.directFile.addEventListener("change", () => {
    const file = ui.directFile.files?.[0];
    if (file) void ingestFile(file);
  });
  const dropBox = ui.directUrls.closest(".direct-links-box");
  if (dropBox) {
    for (const dragType of ["dragenter", "dragover"]) {
      dropBox.addEventListener(dragType, (event) => {
        event.preventDefault();
        dropBox.classList.add("dragging");
      });
    }
    dropBox.addEventListener("dragleave", () => dropBox.classList.remove("dragging"));
    dropBox.addEventListener("drop", (event) => {
      event.preventDefault();
      dropBox.classList.remove("dragging");
      const file = event.dataTransfer?.files?.[0];
      if (file) void ingestFile(file);
    });
  }
  ui.sitemapForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void handlePrimaryLoad("sitemap");
  });
  for (const input of document.querySelectorAll('input[name="indexMode"]')) {
    input.addEventListener("click", () => {
      if (!input.checked) return;
      void saveSettings({ indexMode: input.value });
    });
  }
  const saveDelayInput = (input, setting) => {
    input.addEventListener("change", () => {
      const seconds = Number(input.value);
      if (!Number.isInteger(seconds) || !input.checkValidity()) {
        showToast(t("delayError"), "error");
        renderSettings();
        return;
      }
      void saveSettings({ [setting]: seconds });
    });
  };
  saveDelayInput(ui.indexDelaySeconds, "delaySeconds");
  for (const preset of document.querySelectorAll("[data-delay]")) {
    preset.addEventListener("click", () => {
      ui.indexDelaySeconds.value = preset.dataset.delay;
      ui.indexDelaySeconds.dispatchEvent(new Event("change"));
    });
  }
  ui.indexDelayRange.addEventListener("input", () => {
    ui.indexDelaySeconds.value = ui.indexDelayRange.value;
  });
  ui.indexDelayRange.addEventListener("change", () => {
    ui.indexDelaySeconds.value = ui.indexDelayRange.value;
    ui.indexDelaySeconds.dispatchEvent(new Event("change"));
  });
  for (const chip of ui.queueFilterChips.querySelectorAll(".fchip")) {
    chip.addEventListener("click", () => {
      ui.queueFilter.value = chip.dataset.filter;
      ui.queueFilter.dispatchEvent(new Event("change"));
    });
  }
  ui.sitemapUrl.addEventListener("input", (event) => {
    window.clearTimeout(sitemapAutoLoadTimer);
    renderWizard();
    if (wizardStep !== 1 || busyAction !== null) return;
    const inputType = event.inputType ?? "";
    if (inputType !== "" && inputType !== "insertFromPaste" && inputType !== "insertFromDrop") return;
    try {
      const url = new URL(ui.sitemapUrl.value.trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
    } catch {
      return;
    }
    sitemapAutoLoadTimer = window.setTimeout(() => void handleLoadSitemap(), 700);
  });
  ui.sitemapUrl.addEventListener("change", () => {
    if (wizardStep !== 1 || busyAction !== null) return;
    if (!ui.sitemapUrl.value.trim()) return;
    window.clearTimeout(sitemapAutoLoadTimer);
    void handleLoadSitemap();
  });
  ui.retryConversionButton.addEventListener("click", () => void handlePrimaryLoad("auto"));
  for (const button of ui.wizardProgress.querySelectorAll(".wizard-step")) {
    button.addEventListener("click", () => {
      const step = Number(button.dataset.step);
      if (step === 1 && wizardStep !== 1) void backToSourceStep();
      else setWizardStep(step);
    });
  }
  ui.wizardBackButton.addEventListener("click", goBackOneStep);
  ui.wizardNextButton.addEventListener("click", () => {
    if (wizardStep === 1) void handlePrimaryLoad("auto");
    else if (wizardStep === 2) setWizardStep(3);
    else if (wizardStep === 3) setWizardStep(4);
  });
  ui.startButton.addEventListener("click", () => void runAction("start"));
  ui.stopButton.addEventListener("click", () => void runAction("stop"));
  ui.resetButton.addEventListener("click", () => ui.resetDialog.showModal());
  ui.resetDialog.addEventListener("close", () => {
    if (ui.resetDialog.returnValue !== "confirm") return;
    void (async () => {
      setBusy("reset");
      try {
        await applyResponse(await send({ type: "RESET_ALL" }), t("allDataReset"));
        ui.queueSearch.value = "";
        ui.queueFilter.value = "all";
        ui.directUrls.value = "";
        ui.directFile.value = "";
        ui.directFileName.hidden = true;
        ui.directFileName.textContent = "";
        queuePage = 1;
        wizardStep = 1;
        conversionStatus = "idle";
        conversionError = "";
        render();
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
      } finally {
        setBusy(null);
      }
    })();
  });
  ui.queueSearch.addEventListener("input", () => {
    queuePage = 1;
    renderQueue();
  });
  for (const card of document.querySelectorAll(".stat-card[data-filter]")) {
    const applyFilter = () => {
      ui.queueFilter.value = card.dataset.filter;
      queuePage = 1;
      if (wizardStep !== 4) setWizardStep(4);
      renderQueue();
    };
    card.addEventListener("click", applyFilter);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        applyFilter();
      }
    });
  }
  ui.queueFilter.addEventListener("change", () => {
    queuePage = 1;
    renderQueue();
  });
  ui.previousPage.addEventListener("click", () => {
    queuePage = Math.max(1, queuePage - 1);
    renderQueue();
  });
  ui.nextPage.addEventListener("click", () => {
    queuePage += 1;
    renderQueue();
  });
  ui.toggleLogButton.addEventListener("click", () => {
    const expanded = ui.toggleLogButton.getAttribute("aria-expanded") === "true";
    const next = !expanded;
    ui.toggleLogButton.setAttribute("aria-expanded", String(next));
    ui.logBody.hidden = !next;
    ui.toggleLogButton.setAttribute("aria-label", t(next ? "logHide" : "logShow"));
    ui.toggleLogButton.title = t(next ? "logHide" : "logShow");
  });
  ui.copyLogsButton.addEventListener("click", () => {
    void navigator.clipboard.writeText(logText()).then(() => showToast(t("activityCopied")), () => showToast(t("copyFailed"), "error"));
  });
  ui.clearLogsButton.addEventListener("click", () => {
    void send({ type: "CLEAR_LOGS" }).then((response) => applyResponse(response, t("activityCleared")));
  });
  ui.exportCsvButton.addEventListener("click", exportCsv);
  ui.retryErrorsButton.addEventListener("click", () => {
    void send({ type: "RETRY_ERRORS" }).then((response) =>
      applyResponse(response, response.count > 0 ? t("errorsRetried", { count: String(response.count) }) : t("noErrorsToRetry"))
    );
  });
  ui.copyLinksButton.addEventListener("click", copyLinksList);
  ui.addMoreLinksButton.addEventListener("click", () => {
    const willOpen = ui.addMorePanel.hidden;
    ui.addMorePanel.hidden = !willOpen;
    ui.addMoreLinksButton.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) ui.extraLinksInput.focus();
  });
  ui.cancelExtraLinksButton.addEventListener("click", () => {
    ui.addMorePanel.hidden = true;
    ui.addMoreLinksButton.setAttribute("aria-expanded", "false");
    ui.addMoreLinksButton.focus();
  });
  ui.confirmExtraLinksButton.addEventListener("click", () => void addExtraLinks());
  ui.extraLinksInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void addExtraLinks();
    }
  });
  ui.completionCopyLinks.addEventListener("click", copyLinksList);
  ui.quotaDialogClose.addEventListener("click", () => ui.quotaDialog.close());
  ui.completionDialogClose.addEventListener("click", () => ui.completionDialog.close());
  ui.aboutButton.addEventListener("click", () => {
    if (!ui.aboutDialog.open && typeof ui.aboutDialog.showModal === "function") ui.aboutDialog.showModal();
  });
  ui.aboutClose.addEventListener("click", () => flyAvatarHome());
}
function ensureCairoFont() {
  try {
    if (!document.fonts || typeof document.fonts.load !== "function") return;
    void document.fonts.load('12px "Cairo"', "محمد Muhammed 0123").then(() => {
      try {
        if (document.fonts.check('12px "Cairo"')) return;
      } catch {
      }
      if (document.querySelector('link[data-cairo-fallback]')) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.dataset.cairoFallback = "1";
      link.href = "https://fonts.googleapis.com/css2?family=Cairo:wght@200..1000&display=swap";
      document.head.append(link);
    }).catch(() => {
      if (document.querySelector('link[data-cairo-fallback]')) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.dataset.cairoFallback = "1";
      link.href = "https://fonts.googleapis.com/css2?family=Cairo:wght@200..1000&display=swap";
      document.head.append(link);
    });
  } catch {
  }
}
async function initialize() {
  ensureCairoFont();
  bindEvents();
  window.setInterval(renderWaitProgress, 1e3);
  if (!isExtensionContext) {
    state = makePreviewState();
    const params = new URLSearchParams(location.search);
    const previewConversion = params.get("conversion");
    conversionStatus = previewConversion === "loading" ? "loading" : previewConversion === "error" ? "error" : "success";
    conversionError = conversionStatus === "error" ? "تعذر تحميل الروابط." : "";
    wizardStep = params.get("step") === "1" ? 1 : params.get("step") === "2" ? 2 : params.get("step") === "3" ? 3 : 4;
    await initLanguage();
    return;
  }
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const changed = changes[STORAGE_KEY]?.newValue;
    if (!changed) return;
    state = changed;
    if (changed.discovery && conversionStatus === "idle") conversionStatus = "success";
    scheduleRender();
  });
  try {
    const response = await send({ type: "GET_STATE" });
    if (!response.success || !response.state) throw new Error(response.error ?? "تعذر تحميل حالة الإضافة.");
    state = response.state;
    conversionStatus = state.discovery ? "success" : "idle";
    wizardStep = state.runState.status === "running" || state.runState.status === "stopping" || state.runState.status === "completed" ? 4 : state.discovery ? 3 : 1;
    await initLanguage();
    try {
      const aboutFlag = await chrome.storage.local.get("ui.aboutShown");
      if (!aboutFlag["ui.aboutShown"]) {
        ui.aboutDialog.showModal();
        void chrome.storage.local.set({ "ui.aboutShown": true });
      }
    } catch {
    }
  } catch (error) {
    await initLanguage();
    showToast(error instanceof Error ? error.message : String(error), "error");
    render();
  }
}
void initialize();
