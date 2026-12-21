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
  LABEL_NAME: 'Kasa-Synced',
  MAX_THREADS_PER_RUN: 15,
};

const BASELINE_PROP_KEY = 'KASA_INITIALIZED_AT';

function getOrCreateLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function syncBcaEmailsToKasa() {
  const props = PropertiesService.getUserProperties();
  const label = getOrCreateLabel_(CONFIG.LABEL_NAME);
  const initializedAtStr = props.getProperty(BASELINE_PROP_KEY);

  // Run pertama: tandai semua email BCA lama sebagai Kasa-Synced tanpa mengirim ke webhook
  if (!initializedAtStr) {
    const oldThreads = GmailApp.search(
      `from:(bca@bca.co.id OR noreply@bca.co.id) newer_than:30d -label:${CONFIG.LABEL_NAME}`,
      0,
      50
    );
    for (const thread of oldThreads) {
      thread.addLabel(label);
    }
    props.setProperty(BASELINE_PROP_KEY, new Date().toISOString());
    Logger.log(
      `Baseline selesai: ${oldThreads.length} thread email lama ditandai ${CONFIG.LABEL_NAME} dan tidak dicatat ulang.`
    );
    return;
  }

  const initializedAtMs = Date.parse(initializedAtStr) || 0;
  const query = `from:(bca@bca.co.id OR noreply@bca.co.id) newer_than:2d -label:${CONFIG.LABEL_NAME}`;
  const threads = GmailApp.search(query, 0, CONFIG.MAX_THREADS_PER_RUN);

  for (const thread of threads) {
    const messages = thread.getMessages();
    let allSucceeded = true;

    for (const msg of messages) {
      // Skip email yang masuk sebelum waktu aktivasi skrip
      if (msg.getDate().getTime() < initializedAtMs) {
        continue;
      }

      const payload = {
        messageId: msg.getId(),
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
      if (code < 200 || code >= 300) {
        Logger.log(`Gagal kirim email ${msg.getId()}: HTTP ${code} ${res.getContentText()}`);
        allSucceeded = false;
      }
    }

    if (allSucceeded) {
      thread.addLabel(label);
    }
  }
}
