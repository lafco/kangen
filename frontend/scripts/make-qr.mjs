// Gera o QR code do APK Android (Agenda mobile) em `docs/qr-android.png`.
//
// O link aponta para o kangen-server no Tailscale, que serve o APK em
// /kangen-android.apk (veja scripts/publish-apk.sh). O repo é privado, então
// um link do GitHub daria 404 num celular sem sessão — por isso o QR usa o
// servidor. O QR só muda se o domínio mudar; publicar um APK novo não exige
// regenerá-lo.
//
// Uso: cd frontend && npm run qr
import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';

const DOWNLOAD_URL =
  'https://daily.taildfed10.ts.net/kangen-android.apk';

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
