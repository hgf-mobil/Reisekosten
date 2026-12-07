let camStream = null, qrTimer = null, scanSeiten = [], erkannterQr = '', qrBelegDatei = null;
let zoomAktiv = false, rohCanvas = null, cropPunkte = [], dragIdx = -1;

async function scannerStarten() {
  scanSeiten = []; erkannterQr = ''; qrBelegDatei = null; zoomAktiv = false;
  document.getElementById('qr-banner').classList.add('hidden');
  document.getElementById('crop-box').classList.add('hidden');
  document.getElementById('scan-notiz').value = '';
  const zb = document.getElementById('btn-zoom'); if (zb) zb.textContent = '🔍 1× Zoom';
  aktualisiereThumbs();
  try {
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, focusMode: { ideal: 'continuous' } },
      audio: false
    });
    const v = document.getElementById('cam-video'); v.srcObject = camStream;
    const qc = document.createElement('canvas');
    qrTimer = setInterval(() => {
      if (erkannterQr || v.readyState < 2 || !v.videoWidth || typeof jsQR !== 'function') return;
      const scale = zoomAktiv ? 0.5 : 1.0;
      const sx = Math.round(v.videoWidth * (1 - scale) / 2), sy = Math.round(v.videoHeight * (1 - scale) / 2);
      const sw = Math.round(v.videoWidth * scale), sh = Math.round(v.videoHeight * scale);
      const w = Math.min(900, sw), h = Math.round(sh * (w / sw));
      qc.width = w; qc.height = h;
      const qctx = qc.getContext('2d', { willReadFrequently: true });
      qctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
      const img = qctx.getImageData(0, 0, w, h);
      const code = jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (code && code.data) verarbeiteQrCode(code.data);
    }, 450);
  } catch (_) {}
}

async function toggleZoom() {
  zoomAktiv = !zoomAktiv;
  const zb = document.getElementById('btn-zoom');
  if (zb) zb.textContent = zoomAktiv ? '🔍 2× Zoom' : '🔍 1× Zoom';
  const v = document.getElementById('cam-video');
  const track = camStream?.getVideoTracks?.()[0];
  if (track?.getCapabilities) {
    const caps = track.getCapabilities();
    if (caps.zoom) {
      try { await track.applyConstraints({ advanced: [{ zoom: zoomAktiv ? Math.min(2, caps.zoom.max) : caps.zoom.min }] }); return; } catch (_) {}
    }
  }
  v.style.transform = zoomAktiv ? 'scale(1.8)' : 'none';
}

function scannerStoppen() {
  if (qrTimer) { clearInterval(qrTimer); qrTimer = null; }
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
}

async function verarbeiteQrCode(wert) {
  erkannterQr = wert.trim();
  const b = document.getElementById('qr-banner'), st = document.getElementById('qr-status');
  if (/^https?:\/\//i.test(erkannterQr)) {
    b.classList.remove('hidden'); document.getElementById('qr-text').textContent = erkannterQr;
    st.textContent = '⏳ Prüfe verlinkten Originalbeleg...';
    try {
      const resp = await fetch(erkannterQr);
      if (resp.ok) {
        const blob = await resp.blob();
        const ext = (blob.type || '').includes('pdf') ? 'pdf' : ((blob.type || '').includes('png') ? 'png' : 'jpg');
        const r = new FileReader();
        r.onload = () => { qrBelegDatei = { ext, dataUrl: r.result }; st.textContent = `✅ Originalbeleg (${ext.toUpperCase()}) geladen!`; };
        r.readAsDataURL(blob);
        return;
      }
    } catch (_) {}
    st.textContent = 'ℹ️ Link hinterlegt – bitte Beleg zusätzlich fotografieren.';
  }
}
function erkenneStartEcken(ctx, w, h) {
  const step = 4, sw = Math.floor(w / step), sh = Math.floor(h / step);
  const d = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(sw * sh);
  let sum = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = ((y * step) * w + (x * step)) * 4;
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    lum[y * sw + x] = v; sum += v;
  }
  const schwelle = Math.min(210, Math.max(130, (sum / lum.length) + 20));
  let minX = sw, maxX = 0, minY = sh, maxY = 0, treffer = 0;
  for (let y = 3; y < sh - 3; y++) for (let x = 3; x < sw - 3; x++) {
    if (lum[y * sw + x] > schwelle) {
      treffer++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const flaeche = ((maxX - minX) * (maxY - minY)) / (sw * sh);
  if (treffer < 80 || flaeche < 0.08 || flaeche > 0.90) {
    const mx = Math.round(w * 0.08), my = Math.round(h * 0.08);
    return [{ x: mx, y: my }, { x: w - mx, y: my }, { x: w - mx, y: h - my }, { x: mx, y: h - my }];
  }
  const x1 = Math.max(0, minX * step), y1 = Math.max(0, minY * step);
  const x2 = Math.min(w, maxX * step), y2 = Math.min(h, maxY * step);
  return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
}

function oeffneZuschnittEditor(canvas) {
  rohCanvas = canvas;
  const ctx = rohCanvas.getContext('2d', { willReadFrequently: true });
  cropPunkte = erkenneStartEcken(ctx, rohCanvas.width, rohCanvas.height);
  document.getElementById('crop-box').classList.remove('hidden');
  zeichneCropVorschau();
}

function zeichneCropVorschau() {
  const cc = document.getElementById('crop-canvas');
  const maxW = 540, scale = Math.min(1, maxW / rohCanvas.width);
  cc.width = Math.round(rohCanvas.width * scale);
  cc.height = Math.round(rohCanvas.height * scale);
  const ctx = cc.getContext('2d');
  ctx.drawImage(rohCanvas, 0, 0, cc.width, cc.height);
  ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 3;
  ctx.beginPath();
  cropPunkte.forEach((p, i) => {
    const px = p.x * scale, py = p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  cropPunkte.forEach(p => {
    ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.arc(p.x * scale, p.y * scale, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
  });
}

function holeCanvasPos(ev) {
  const cc = document.getElementById('crop-canvas');
  const rect = cc.getBoundingClientRect();
  const t = ev.touches ? ev.touches[0] : ev;
  const scaleX = rohCanvas.width / rect.width, scaleY = rohCanvas.height / rect.height;
  return { x: Math.max(0, Math.min(rohCanvas.width, (t.clientX - rect.left) * scaleX)), y: Math.max(0, Math.min(rohCanvas.height, (t.clientY - rect.top) * scaleY)) };
}

window.addEventListener('DOMContentLoaded', () => {
  const cc = document.getElementById('crop-canvas');
  if (!cc) return;
  const startDrag = ev => {
    if (!rohCanvas) return;
    const pos = holeCanvasPos(ev);
    let best = -1, bestD = Infinity;
    cropPunkte.forEach((p, i) => { const d = Math.hypot(p.x - pos.x, p.y - pos.y); if (d < bestD) { bestD = d; best = i; } });
    if (bestD < rohCanvas.width * 0.14) { dragIdx = best; ev.preventDefault(); }
  };
  const moveDrag = ev => {
    if (dragIdx < 0 || !rohCanvas) return;
    cropPunkte[dragIdx] = holeCanvasPos(ev); zeichneCropVorschau(); ev.preventDefault();
  };
  const endDrag = () => { dragIdx = -1; };
  cc.addEventListener('touchstart', startDrag, { passive: false });
  cc.addEventListener('touchmove', moveDrag, { passive: false });
  cc.addEventListener('touchend', endDrag);
  cc.addEventListener('mousedown', startDrag);
  window.addEventListener('mousemove', moveDrag);
  window.addEventListener('mouseup', endDrag);
});
function zuschnittAbbrechen() {
  rohCanvas = null;
  document.getElementById('crop-box').classList.add('hidden');
}

function zuschnittUebernehmen() {
  if (!rohCanvas || cropPunkte.length !== 4) return;
  const [tl, tr, br, bl] = cropPunkte;
  const wTop = Math.hypot(tr.x - tl.x, tr.y - tl.y), wBot = Math.hypot(br.x - bl.x, br.y - bl.y);
  const hLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y), hRight = Math.hypot(br.x - tr.x, br.y - tr.y);
  const outW = Math.max(200, Math.round(Math.max(wTop, wBot)));
  const outH = Math.max(200, Math.round(Math.max(hLeft, hRight)));

  const srcCtx = rohCanvas.getContext('2d', { willReadFrequently: true });
  const srcData = srcCtx.getImageData(0, 0, rohCanvas.width, rohCanvas.height);
  const sW = rohCanvas.width, sH = rohCanvas.height, sD = srcData.data;

  const warpc = document.createElement('canvas'); warpc.width = outW; warpc.height = outH;
  const wctx = warpc.getContext('2d');
  const outImg = wctx.createImageData(outW, outH), oD = outImg.data;

  for (let y = 0; y < outH; y++) {
    const v = y / (outH - 1);
    const lx = tl.x + (bl.x - tl.x) * v, ly = tl.y + (bl.y - tl.y) * v;
    const rx = tr.x + (br.x - tr.x) * v, ry = tr.y + (br.y - tr.y) * v;
    for (let x = 0; x < outW; x++) {
      const u = x / (outW - 1);
      const sx = Math.min(sW - 1, Math.max(0, Math.round(lx + (rx - lx) * u)));
      const sy = Math.min(sH - 1, Math.max(0, Math.round(ly + (ry - ly) * u)));
      const si = (sy * sW + sx) * 4, di = (y * outW + x) * 4;
      oD[di] = sD[si]; oD[di + 1] = sD[si + 1]; oD[di + 2] = sD[si + 2]; oD[di + 3] = 255;
    }
  }
  wctx.putImageData(outImg, 0, 0);

  const c = document.getElementById('cam-canvas'); c.width = outW; c.height = outH;
  const ctx = c.getContext('2d');
  ctx.filter = document.getElementById('scan-modus').value === 'bw' ? 'grayscale(100%) contrast(160%) brightness(108%)' : 'none';
  ctx.drawImage(warpc, 0, 0);
  scanSeiten.push({ ext: 'jpg', dataUrl: c.toDataURL('image/jpeg', 0.88) });
  zuschnittAbbrechen();
  aktualisiereThumbs();
}

function aufnahmeMachen() {
  const v = document.getElementById('cam-video');
  if (!v.videoWidth) return;
  const tmp = document.createElement('canvas'); tmp.width = v.videoWidth; tmp.height = v.videoHeight;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(v, 0, 0);
  if (!erkannterQr && typeof jsQR === 'function') {
    const code = jsQR(tctx.getImageData(0, 0, tmp.width, tmp.height).data, tmp.width, tmp.height, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) verarbeiteQrCode(code.data);
  }
  oeffneZuschnittEditor(tmp);
}

function dateiAusGewaehlt(ev) {
  const f = ev.target.files?.[0]; if (!f) return;
  const ext = f.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'jpg';
  const r = new FileReader();
  r.onload = () => {
    if (ext === 'jpg') {
      const im = new Image();
      im.onload = () => {
        const tmp = document.createElement('canvas'); tmp.width = im.width; tmp.height = im.height;
        const tctx = tmp.getContext('2d', { willReadFrequently: true }); tctx.drawImage(im, 0, 0);
        if (!erkannterQr && typeof jsQR === 'function') {
          const code = jsQR(tctx.getImageData(0, 0, im.width, im.height).data, im.width, im.height, { inversionAttempts: 'attemptBoth' });
          if (code && code.data) verarbeiteQrCode(code.data);
        }
        oeffneZuschnittEditor(tmp);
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
