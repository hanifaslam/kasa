/**
 * Google Apps Script — Kasa Auto-Catat Notifikasi Email BCA
 *
 * Cara pasang (100% di akun Google kamu sendiri, tanpa pihak ketiga):
 * 1. Buka https://script.google.com -> New project
 * 2. Paste seluruh kode ini, lalu isi CONFIG di bawah.
 * 3. Klik Run pada `syncBcaEmailsToKasa` sekali untuk memberi izin Gmail.
 *    (Run pertama otomatis menandai email lama agar TIDAK tercatat ulang.)
 * 4. Buka menu Triggers (ikon jam) -> Add Trigger:
 *    - Function: syncBcaEmailsToKasa
 *    - Event source: Time-driven
 *    - Type: Minutes timer -> Every 5 minutes
 */

const CONFIG = {
  WEBHOOK_URL: 'https://cdmuvtpwtnliukfqouap.supabase.co/functions/v1/email-webhook',
  WEBHOOK_SECRET: 'GANTI_DENGAN_SECRET_YANG_SAMA_DENGAN_SUPABASE',
  KASA_USER_EMAIL: 'email-akun-kasa-kamu@gmail.com',
  MAX_THREADS_PER_RUN: 15,
};

const BASELINE_PROP_KEY = 'KASA_INITIALIZED_AT';
const PROCESSED_IDS_KEY = 'KASA_PROCESSED_MSG_IDS';
const MAX_STORED_IDS = 150;

function loadProcessedIds_(props) {
  try {
    const raw = props.getProperty(PROCESSED_IDS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveProcessedIds_(props, ids) {
  const trimmed = ids.slice(-MAX_STORED_IDS);
  props.setProperty(PROCESSED_IDS_KEY, JSON.stringify(trimmed));
}

function syncBcaEmailsToKasa() {
  const props = PropertiesService.getUserProperties();
  const initializedAtStr = props.getProperty(BASELINE_PROP_KEY);
  const processedList = loadProcessedIds_(props);
  const processedSet = new Set(processedList);

  // Run pertama: catat ID semua email BCA lama tanpa mengirim ke webhook
  if (!initializedAtStr) {
    const oldThreads = GmailApp.search(
      'from:(bca@bca.co.id OR noreply@bca.co.id) newer_than:30d',
      0,
      30
    );
    for (const thread of oldThreads) {
      for (const msg of thread.getMessages()) {
        if (!processedSet.has(msg.getId())) {
          processedSet.add(msg.getId());
          processedList.push(msg.getId());
        }
      }
    }
    saveProcessedIds_(props, processedList);
    props.setProperty(BASELINE_PROP_KEY, new Date().toISOString());
    Logger.log(
      `Baseline selesai: ${processedList.length} pesan email lama ditandai dan tidak dicatat ulang.`
    );
    return;
  }

  const initializedAtMs = Date.parse(initializedAtStr) || 0;
  // Tidak pakai -label:Kasa-Synced karena Gmail menggabungkan semua email "Internet Transaction Journal" ke 1 thread
  const query = 'from:(bca@bca.co.id OR noreply@bca.co.id) newer_than:2d';
  const threads = GmailApp.search(query, 0, CONFIG.MAX_THREADS_PER_RUN);
  let sentCount = 0;

  for (const thread of threads) {
    const messages = thread.getMessages();

    for (const msg of messages) {
      const msgId = msg.getId();
      if (processedSet.has(msgId)) continue;

      if (msg.getDate().getTime() < initializedAtMs) {
        processedSet.add(msgId);
        processedList.push(msgId);
        continue;
      }

      const payload = {
        messageId: msgId,
        from: msg.getFrom(),
        subject: msg.getSubject(),
        body: msg.getPlainBody(),
        date: msg.getDate().toISOString(),
        userEmail: CONFIG.KASA_USER_EMAIL,
      };

      const res = UrlFetchApp.fetch(CONFIG.WEBHOOK_URL, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-kasa-secret': CONFIG.WEBHOOK_SECRET },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      });

      const code = res.getResponseCode();
      if (code >= 200 && code < 300) {
        processedSet.add(msgId);
        processedList.push(msgId);
        sentCount += 1;
        Logger.log(`Terkirim email ${msgId}: HTTP ${code} ${res.getContentText()}`);
      } else {
        Logger.log(`Gagal kirim email ${msgId}: HTTP ${code} ${res.getContentText()}`);
      }
    }
  }

  saveProcessedIds_(props, processedList);
  Logger.log(`Selesai syncBcaEmailsToKasa: ${sentCount} email baru diproses.`);
}
