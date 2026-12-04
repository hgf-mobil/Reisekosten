const PCLOUD_EU = 'https://e' + '://pcloud.com';
const PCLOUD_US = 'https://' + '://pcloud.com';
const BMF_SAETZE = [
  { code: 'DE', name: 'Deutschland', t8: 14, t24: 28 },
  { code: 'AT', name: 'Österreich', t8: 33, t24: 50 },
  { code: 'CH', name: 'Schweiz', t8: 43, t24: 64 },
  { code: 'FR', name: 'Frankreich (ohne Paris)', t8: 36, t24: 53 },
  { code: 'FR-PAR', name: 'Frankreich (Paris)', t8: 39, t24: 58 },
  { code: 'IT', name: 'Italien (ohne Rom/Mailand)', t8: 28, t24: 42 },
  { code: 'NL', name: 'Niederlande', t8: 32, t24: 47 },
  { code: 'BE', name: 'Belgien', t8: 39, t24: 59 },
  { code: 'LU', name: 'Luxemburg', t8: 42, t24: 63 },
  { code: 'PL', name: 'Polen', t8: 23, t24: 34 },
  { code: 'CZ', name: 'Tschechien', t8: 21, t24: 32 },
  { code: 'ES', name: 'Spanien (ohne Madrid/Barc.)', t8: 23, t24: 34 },
  { code: 'UK', name: 'Großbritannien (ohne London)', t8: 35, t24: 52 }
];
let uebernachtungFolgt = false;
let strecken = [{ text: 'Oettingen → Kunde', km: 0 }];
function ladeCfg() { return JSON.parse(localStorage.getItem('bm_cfg') || JSON.stringify({ server: PCLOUD_EU, ordner: '/hgf-verwaltung-daten' })); }
function speichereCfg(c) { localStorage.setItem('bm_cfg', JSON.stringify(c)); }
function ladeOutbox() { return JSON.parse(localStorage.getItem('bm_outbox') || '[]'); }
function speichereOutbox(list) { localStorage.setItem('bm_outbox', JSON.stringify(list)); aktualisiereSyncUI(); }
function zeigeView(name) {
  ['home', 'reise', 'scanner', 'settings'].forEach(v => document.getElementById('view-' + v).classList.toggle('hidden', v !== name));
  if (name === 'reise') initReiseMaske();
  if (name === 'scanner') scannerStarten();
}
function holeSpesenSaetze() {
  try { const s = JSON.parse(localStorage.getItem('bm_spesen')); if (Array.isArray(s) && s.length) return s; } catch (_) {}
  return BMF_SAETZE;
}
function initReiseMaske() {
  const dEl = document.getElementById('r-datum');
  if (!dEl.value) dEl.value = new Date().toISOString().slice(0, 10);
  const lEl = document.getElementById('r-land');
  const altLand = lEl.value || 'DE';
  lEl.innerHTML = holeSpesenSaetze().map(s => `<option value="${s.code}">${s.name} (${s.t8} € / ${s.t24} €)</option>`).join('');
  lEl.value = altLand;
  const kEl = document.getElementById('r-kunde');
  const kunden = JSON.parse(localStorage.getItem('bm_kunden') || '[]');
  kEl.innerHTML = '<option value="0">Allgemein / kein Kunde</option>' + kunden.map(k => `<option value="${k.id}">${k.firma}</option>`).join('');
  rendereStrecken(); berechneReise();
}
function setzeUebernachtung(ja) {
  uebernachtungFolgt = ja;
  document.getElementById('pill-ueb-nein').classList.toggle('active', !ja);
  document.getElementById('pill-ueb-ja').classList.toggle('active', ja);
  berechneReise();
}
function rendereStrecken() {
  document.getElementById('r-strecken-liste').innerHTML = strecken.map((s, i) => `
    <div style="border:1px solid #e2e8f0; border-radius:8px; padding:8px; margin-bottom:8px;">
      <input type="text" value="${s.text}" placeholder="Von → Nach" oninput="strecken[${i}].text=this.value">
      <div class="row2" style="margin-top:6px;">
        <input type="number" step="1" value="${s.km || ''}" placeholder="km" oninput="strecken[${i}].km=parseFloat(this.value)||0; berechneReise()">
        <button type="button" class="btn btn-sec btn-sm" style="margin:0;" onclick="strecken[${i}].km=Math.round((strecken[${i}].km||0)*2); rendereStrecken(); berechneReise()">×2 Hin &amp; Zurück</button>
      </div>
    </div>`).join('');
}
function fuegeStreckeHinzu() { strecken.push({ text: 'Kunde → Baustelle → Kunde', km: 0 }); rendereStrecken(); }
function berechneReise() {
  const datum = document.getElementById('r-datum').value;
  const s = document.getElementById('r-start').value || '00:00';
  const e = document.getElementById('r-ende').value || '00:00';
  const [sh, sm] = s.split(':').map(Number); const [eh, em] = e.split(':').map(Number);
  let dauer = ((eh * 60 + em) - (sh * 60 + sm)) / 60;
  if (dauer < 0) dauer += 24;
  document.getElementById('r-std-gesamt').value = dauer.toFixed(2);
  const abzug = parseFloat(document.getElementById('r-std-abzug').value) || 0;
  const nettoStd = Math.max(0, dauer - abzug);
  document.getElementById('r-std-ergebnis').innerHTML = `Abrechenbare Stunden: <strong>${nettoStd.toFixed(2).replace('.', ',')} Std.</strong>`;
  const gesKm = strecken.reduce((a, b) => a + (parseFloat(b.km) || 0), 0);
  document.getElementById('r-km-ergebnis').innerHTML = `Gesamt-Kilometer: <strong>${gesKm} km</strong>`;

  const hotelAktiv = JSON.parse(localStorage.getItem('bm_hotel_aktiv') || 'null');
  const vortagWarHotel = hotelAktiv && hotelAktiv.datum < datum;
  const infoEl = document.getElementById('vortag-hotel-info');
  infoEl.classList.toggle('hidden', !vortagWarHotel);
  if (vortagWarHotel) infoEl.innerHTML = `🏨 <strong>Übernachtung vom Vortag aktiv:</strong> Reisezeit läuft heute automatisch ab <strong>00:00 Uhr</strong>.`;

  const landCode = document.getElementById('r-land').value || 'DE';
  const satzObj = holeSpesenSaetze().find(x => x.code === landCode) || BMF_SAETZE[0];
  let basis = 0, art = 'Keine (< 8 Std.)';
  if (vortagWarHotel && uebernachtungFolgt) { basis = satzObj.t24; art = `${satzObj.name} – Ganzer Tag (24h ab 00:00)`; }
  else if (vortagWarHotel && !uebernachtungFolgt) { basis = satzObj.t8; art = `${satzObj.name} – Abreisetag (ab 00:00)`; }
  else if (!vortagWarHotel && uebernachtungFolgt) { basis = satzObj.t8; art = `${satzObj.name} – Anreisetag (Übernachtung)`; }
  else if (dauer > 8.0) { basis = satzObj.t8; art = `${satzObj.name} – Eintägig (> 8 Std.)`; }

  const kuerzung = parseFloat(document.getElementById('r-abzug-mahlzeit').value) || 0;
  const endSpesen = Math.max(0, Math.round((basis * (1 - kuerzung)) * 100) / 100);
  document.getElementById('r-spesen-art').value = art;
  document.getElementById('r-spesen-eur').value = endSpesen.toFixed(2);
}

function speichereReiseEinsatz() {
  const datum = document.getElementById('r-datum').value;
  const kEl = document.getElementById('r-kunde');
  const kunde_id = parseInt(kEl.value) || 0;
  const kunde_name = kEl.options[kEl.selectedIndex]?.text || '';
  const zweck = document.getElementById('r-zweck').value.trim() || 'Einsatz';
  const start = document.getElementById('r-start').value, ende = document.getElementById('r-ende').value;
  const dauer = parseFloat(document.getElementById('r-std-gesamt').value) || 0;
  const abzug = parseFloat(document.getElementById('r-std-abzug').value) || 0;
  const nettoStd = Math.max(0, dauer - abzug);
  const gesKm = strecken.reduce((a, b) => a + (parseFloat(b.km) || 0), 0);
  const spesen = parseFloat(document.getElementById('r-spesen-eur').value) || 0;
  const spesenArt = document.getElementById('r-spesen-art').value;
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const eintraege = [];

  if (nettoStd > 0) eintraege.push({ datum, kunde_id, kunde_name, typ: 'STUNDEN', beschreibung: `${zweck} (${start}–${ende}${abzug > 0 ? ', abzgl. ' + abzug + 'h' : ''})`, menge: nettoStd, einheit: 'Std.', einzelpreis: 0, status: 'Offen' });
  if (gesKm > 0) {
    const etappen = strecken.filter(s => s.km > 0).map(s => `${s.text}: ${s.km} km`).join(' | ');
    eintraege.push({ datum, kunde_id, kunde_name, typ: 'FAHRT_KM', beschreibung: `${zweck} (${etappen})`, menge: gesKm, einheit: 'km', einzelpreis: 0.30, status: 'Offen' });
  }
  if (spesen > 0) eintraege.push({ datum, kunde_id, kunde_name, typ: 'VERPFLEGUNG', beschreibung: `${spesenArt} – ${zweck}`, menge: 1, einheit: 'Pauschal', einzelpreis: spesen, status: 'Offen' });

  if (uebernachtungFolgt) localStorage.setItem('bm_hotel_aktiv', JSON.stringify({ datum, land: document.getElementById('r-land').value }));
  else localStorage.removeItem('bm_hotel_aktiv');

  const outbox = ladeOutbox();
  outbox.push({ id: ts, dateiname: `einsatz_${datum}_${ts}.json`, typ: 'json', inhalt: JSON.stringify({ quelle: 'beleg-reise-mobil', erfasst_am: new Date().toISOString(), eintraege }, null, 2) });
  speichereOutbox(outbox);
  verarbeiteOutbox();

  document.getElementById('r-zweck').value = '';
  document.getElementById('r-std-abzug').value = '0';
  document.getElementById('r-abzug-mahlzeit').value = '0';
  strecken = [{ text: 'Oettingen → Kunde', km: 0 }];
  setzeUebernachtung(false);
  alert('Einsatz gespeichert! Wird automatisch in handy_inbox übertragen.');
  zeigeView('home');
}
function extrahierePcloudLink(urlStr) {
  try {
    const u = new URL(urlStr.trim());
    const code = u.searchParams.get('code');
    const api = u.hostname.startsWith('e.') ? PCLOUD_EU : PCLOUD_US;
    return code ? { code, api } : null;
  } catch (_) { return null; }
}

async function pcloudLinkSpeichern() {
  const up = document.getElementById('cfg-upload-link').value.trim();
  const ku = document.getElementById('cfg-kunden-link').value.trim();
  const st = document.getElementById('cfg-status'); st.classList.remove('hidden');
  const parsed = extrahierePcloudLink(up);
  if (!parsed) { st.textContent = '❌ Bitte einen gültigen pCloud „Dateien anfordern“-Link mit ?code=... einfügen.'; return; }
  const cfg = { uploadLink: up, kundenLink: ku, code: parsed.code, server: parsed.api };
  speichereCfg(cfg);
  if (ku) {
    const kp = extrahierePcloudLink(ku);
    if (kp) {
      try {
        const lr = await (await fetch(`${kp.api}/getpublinkdownload?code=${encodeURIComponent(kp.code)}`)).json();
        if (lr.result === 0 && lr.hosts && lr.path) {
          const dr = await fetch(`https://${lr.hosts[0]}${lr.path}`);
          if (dr.ok) localStorage.setItem('bm_kunden', await dr.text());
        }
      } catch (_) {}
    }
  }
  st.textContent = '✅ Link gespeichert! Teste Verbindung...';
  aktualisiereSyncUI(); await verarbeiteOutbox();
  st.textContent = '✅ Verbunden! Alle Belege & Einsätze gehen jetzt direkt in handy_inbox.';
}

async function verarbeiteOutbox(manuell = false) { const stEl = document.getElementById("outbox-status"); if (stEl && manuell) stEl.textContent = "Sende..."; if (!ladeCfg().code && stEl && manuell) { stEl.textContent = "⚠️ Kein pCloud-Link gespeichert! Bitte unter Cloud & Kundenliste einfügen."; return; }
  const cfg = ladeCfg(); const list = ladeOutbox();
  aktualisiereSyncUI();
  if (!cfg.code || !list.length || !navigator.onLine) return;
  const rest = [];
  for (const item of list) {
    try {
      if (!cfg.uploadlinkid) {
        const info = await (await fetch(`${cfg.server}/showpublink?code=${encodeURIComponent(cfg.code)}`)).json();
        if (info.uploadlinkid) { cfg.uploadlinkid = info.uploadlinkid; speichereCfg(cfg); }
      }
      const fd = new FormData();
      const blob = item.typ === 'json' ? new Blob([item.inhalt], { type: 'application/json' }) : await (await fetch(item.dataUrl)).blob();
      fd.append('file', blob, item.dateiname);
      const u = cfg.uploadlinkid ? `${cfg.server}/uploadtolink?uploadlinkid=${cfg.uploadlinkid}&names=BelegReise` : `${cfg.server}/uploadtolink?code=${encodeURIComponent(cfg.code)}&names=BelegReise`;
      const res = await (await fetch(u, { method: 'POST', body: fd })).json();
      if (res.result !== 0) { item.err = res.error || ('Code ' + res.result); rest.push(item); }
    } catch (e) { item.err = e.message || 'Netz/CORS'; rest.push(item); }
  }
  speichereOutbox(rest);
}

function aktualisiereSyncUI() {
  const cfg = ladeCfg(); const list = ladeOutbox();
  const b = document.getElementById('sync-badge');
  if (!cfg.code) { b.textContent = '☁️ Nicht verbunden'; b.className = 'badge'; }
  else if (list.length) { b.textContent = `⏳ ${list.length} wartet`; b.className = 'badge'; }
  else { b.textContent = '☁️ Sync OK'; b.className = 'badge ok'; }
  const card = document.getElementById('outbox-card');
  if (card) { card.classList.toggle('hidden', !list.length); document.getElementById('outbox-liste').innerHTML = list.map(x => `<div>• ${x.dateiname}${x.err ? ' <small style="color:#b91c1c">(' + x.err + ')</small>' : ''}</div>`).join(''); }
}

window.addEventListener('online', verarbeiteOutbox);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') verarbeiteOutbox(); });
window.addEventListener('pagehide', verarbeiteOutbox);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.addEventListener('DOMContentLoaded', () => { const c = ladeCfg(); if (c.uploadLink) document.getElementById('cfg-upload-link').value = c.uploadLink; if (c.kundenLink) document.getElementById('cfg-kunden-link').value = c.kundenLink; aktualisiereSyncUI(); verarbeiteOutbox(); });
