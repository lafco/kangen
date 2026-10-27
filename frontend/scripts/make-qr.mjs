// Gera o QR code do APK Android (Agenda mobile) em `docs/qr-android.png`.
//
// O link usa a tag fixa `android-latest` (mantida pelo workflow "Android app"),
// então o QR code nunca precisa ser regenerado quando uma nova versão sai.
//
// Uso: cd frontend && npm run qr
import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';

const DOWNLOAD_URL =
  'https://github.com/lafco/kangen/releases/download/android-latest/kangen-android.apk';

// `frontend/scripts/make-qr.mjs` -> raiz do repo (`../..`).
const out = new URL('../../docs/qr-android.png', import.meta.url);

const png = await QRCode.toBuffer(DOWNLOAD_URL, {
  type: 'png',
  margin: 2,
  width: 480,
  errorCorrectionLevel: 'M',
});

await writeFile(out, png);
console.log(`QR gerado em ${out.pathname}`);
