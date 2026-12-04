let camStream = null, qrTimer = null, scanSeiten = [], erkannterQr = '', qrBelegDatei = null;

async function scannerStarten() {
  scanSeiten = []; erkannterQr = ''; qrBelegDatei = null;
  document.getElementById('qr-banner').classList.add('hidden');
  document.getElementById('scan-notiz').value = '';
  aktualisiereThumbs();
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false });
    const v = document.getElementById('cam-video'); v.srcObject = camStream;
    const qc = document.createElement('canvas');
    qrTimer = setInterval(() => {
      if (erkannterQr || v.readyState < 2 || !v.videoWidth) return;
      const w = Math.min(800, v.videoWidth), h = Math.round(v.videoHeight * (w / v.videoWidth));
      qc.width = w; qc.height = h;
      const qctx = qc.getContext('2d', { willReadFrequently: true });
      qctx.drawImage(v, 0, 0, w, h);
      if (typeof jsQR === 'function') {
        const img = qctx.getImageData(0, 0, w, h);
        const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
        if (code && code.data) verarbeiteQrCode(code.data);
      }
    }, 500);
  } catch (_) {}
}

function scannerStoppen() {
  if (qrTimer) { clearInterval(qrTimer); qrTimer = null; }
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
}

async function verarbeiteQrCode(wert) {
  erkannterQr = wert.trim();
  const b = document.getElementById('qr-banner'), st = document.getElementById('qr-status');
  b.classList.remove('hidden'); document.getElementById('qr-text').textContent = erkannterQr;
  if (/^https?:\/\//i.test(erkannterQr)) {
    st.textContent = '⏳ Lade verlinkten Originalbeleg automatisch herunter...';
    try {
      const resp = await fetch(erkannterQr);
      if (resp.ok) {
        const blob = await resp.blob();
        const ext = (blob.type || '').includes('pdf') ? 'pdf' : ((blob.type || '').includes('png') ? 'png' : 'jpg');
        const r = new FileReader();
        r.onload = () => { qrBelegDatei = { ext, dataUrl: r.result }; st.textContent = `✅ Originalbeleg (${ext.toUpperCase()}) hinterlegt – wird automatisch hochgeladen!`; };
        r.readAsDataURL(blob);
        return;
      }
    } catch (_) {}
    st.textContent = 'ℹ️ Link wird als Hinweis mit dem Scan in handy_inbox hinterlegt.';
  } else {
    st.textContent = '✅ QR-Belegdaten erkannt und im Hinweis hinterlegt.';
  }
}
function erkenneDokumentBereich(ctx, w, h) {
  const step = 4, sw = Math.floor(w / step), sh = Math.floor(h / step);
  const d = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(sw * sh);
  let sum = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = ((y * step) * w + (x * step)) * 4;
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    lum[y * sw + x] = v; sum += v;
  }
  const schwelle = Math.min(210, Math.max(125, (sum / lum.length) + 18));
  let minX = sw, maxX = 0, minY = sh, maxY = 0, treffer = 0;
  for (let y = 2; y < sh - 2; y++) for (let x = 2; x < sw - 2; x++) {
    if (lum[y * sw + x] > schwelle) {
      treffer++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const flaeche = ((maxX - minX) * (maxY - minY)) / (sw * sh);
  if (treffer < 80 || flaeche < 0.08 || flaeche > 0.92) return { x: 0, y: 0, w, h };
  const padX = Math.round(w * 0.025), padY = Math.round(h * 0.025);
  const rx = Math.max(0, minX * step - padX), ry = Math.max(0, minY * step - padY);
  const rw = Math.min(w - rx, (maxX - minX) * step + padX * 2);
  const rh = Math.min(h - ry, (maxY - minY) * step + padY * 2);
  return { x: rx, y: ry, w: rw, h: rh };
}

function aufnahmeMachen() {
  const v = document.getElementById('cam-video'), c = document.getElementById('cam-canvas');
  if (!v.videoWidth) return;
  const tmp = document.createElement('canvas');
  tmp.width = v.videoWidth; tmp.height = v.videoHeight;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(v, 0, 0);
  if (!erkannterQr && typeof jsQR === 'function') {
    const img = tctx.getImageData(0, 0, tmp.width, tmp.height);
    const code = jsQR(img.data, tmp.width, tmp.height);
    if (code && code.data) verarbeiteQrCode(code.data);
  }
  const box = erkenneDokumentBereich(tctx, tmp.width, tmp.height);
  c.width = box.w; c.height = box.h;
  const ctx = c.getContext('2d');
  ctx.filter = document.getElementById('scan-modus').value === 'bw' ? 'grayscale(100%) contrast(160%) brightness(108%)' : 'none';
  ctx.drawImage(tmp, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  scanSeiten.push({ ext: 'jpg', dataUrl: c.toDataURL('image/jpeg', 0.88) });
  aktualisiereThumbs();
}
function dateiAusGewaehlt(ev) {
  const f = ev.target.files?.[0]; if (!f) return;
  const ext = f.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'jpg';
  const r = new FileReader();
  r.onload = () => {
    if (ext === 'jpg' && typeof jsQR === 'function') {
      const im = new Image();
      im.onload = () => {
        const tmp = document.createElement('canvas'); tmp.width = im.width; tmp.height = im.height;
        const tctx = tmp.getContext('2d'); tctx.drawImage(im, 0, 0);
        if (!erkannterQr) {
          const code = jsQR(tctx.getImageData(0, 0, im.width, im.height).data, im.width, im.height);
          if (code && code.data) verarbeiteQrCode(code.data);
        }
        const box = erkenneDokumentBereich(tctx, im.width, im.height);
        const c = document.createElement('canvas'); c.width = box.w; c.height = box.h;
        const ctx = c.getContext('2d');
        ctx.filter = document.getElementById('scan-modus').value === 'bw' ? 'grayscale(100%) contrast(160%) brightness(108%)' : 'none';
        ctx.drawImage(tmp, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
        scanSeiten.push({ ext: 'jpg', dataUrl: c.toDataURL('image/jpeg', 0.88) });
        aktualisiereThumbs();
      };
      im.src = r.result;
    } else {
      scanSeiten.push({ ext, dataUrl: r.result }); aktualisiereThumbs();
    }
  };
  r.readAsDataURL(f);
}

function vorschauNeuZeichnen() { aktualisiereThumbs(); }

function aktualisiereThumbs() {
  document.getElementById('scan-seiten-info').value = `${scanSeiten.length} Seite(n)` + (qrBelegDatei ? ' + QR-Original' : '');
  document.getElementById('scan-thumbs').innerHTML = scanSeiten.map((s, i) =>
    s.ext === 'pdf' ? `<div style="padding:12px;border:1px solid #cbd5e1;border-radius:6px;">📄 PDF ${i + 1}</div>`
                    : `<img src="${s.dataUrl}" style="height:72px;border-radius:6px;border:1px solid #cbd5e1;">`
  ).join('');
}

function speichereScanBeleg() {
  if (!scanSeiten.length && !qrBelegDatei) { alert('Bitte zuerst mindestens eine Seite scannen oder wählen.'); return; }
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const notiz = document.getElementById('scan-notiz').value.trim();
  const outbox = ladeOutbox();
  scanSeiten.forEach((s, idx) => {
    const suffix = scanSeiten.length > 1 ? `_S${idx + 1}` : '';
    outbox.push({ id: `${ts}_${idx}`, dateiname: `scan_${ts}${suffix}.${s.ext}`, typ: 'file', dataUrl: s.dataUrl });
  });
  if (qrBelegDatei) outbox.push({ id: `${ts}_qr`, dateiname: `qr_original_${ts}.${qrBelegDatei.ext}`, typ: 'file', dataUrl: qrBelegDatei.dataUrl });
  if (notiz || erkannterQr) {
    outbox.push({ id: `${ts}_meta`, dateiname: `beleg_info_${ts}.json`, typ: 'json', inhalt: JSON.stringify({ typ: 'BELEG_HINWEIS', notiz, qr_code: erkannterQr, erfasst_am: new Date().toISOString() }, null, 2) });
  }
  speichereOutbox(outbox);
  scannerStoppen();
  verarbeiteOutbox();
  alert('Beleg gespeichert! Wird automatisch in handy_inbox übertragen.');
  zeigeView('home');
}
