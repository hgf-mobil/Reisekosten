let camStream = null, qrTimer = null, scanSeiten = [], erkannterQr = '', qrBelegDatei = null;

async function scannerStarten() {
  scanSeiten = []; erkannterQr = ''; qrBelegDatei = null;
  document.getElementById('qr-banner').classList.add('hidden');
  document.getElementById('scan-notiz').value = '';
  aktualisiereThumbs();
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false });
    const v = document.getElementById('cam-video'); v.srcObject = camStream;
    if ('BarcodeDetector' in window) {
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      qrTimer = setInterval(async () => {
        if (erkannterQr || v.readyState < 2) return;
        try { const codes = await det.detect(v); if (codes.length && codes[0].rawValue) verarbeiteQrCode(codes[0].rawValue); } catch (_) {}
      }, 600);
    }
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
        r.onload = () => { qrBelegDatei = { ext, dataUrl: r.result }; st.textContent = `✅ Originalbeleg (${ext.toUpperCase()}) hinterlegt – wird automatisch mit hochgeladen!`; };
        r.readAsDataURL(blob);
        return;
      }
    } catch (_) {}
    st.textContent = 'ℹ️ Link wird als Hinweis mit dem Scan in handy_inbox hinterlegt.';
  } else {
    st.textContent = '✅ QR-Belegdaten erkannt und im Hinweis hinterlegt.';
  }
}
function aufnahmeMachen() {
  const v = document.getElementById('cam-video'), c = document.getElementById('cam-canvas');
  if (!v.videoWidth) return;
  c.width = v.videoWidth; c.height = v.videoHeight;
  const ctx = c.getContext('2d');
  ctx.filter = document.getElementById('scan-modus').value === 'bw' ? 'grayscale(100%) contrast(155%) brightness(108%)' : 'none';
  ctx.drawImage(v, 0, 0);
  scanSeiten.push({ ext: 'jpg', dataUrl: c.toDataURL('image/jpeg', 0.88) });
  aktualisiereThumbs();
}

function dateiAusGewaehlt(ev) {
  const f = ev.target.files?.[0]; if (!f) return;
  const ext = f.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'jpg';
  const r = new FileReader();
  r.onload = () => { scanSeiten.push({ ext, dataUrl: r.result }); aktualisiereThumbs(); };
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
