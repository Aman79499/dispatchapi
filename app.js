/* =====================================================================
 *  PIONEER CRANES – DISPATCH PACKING APP  (Phone app – app.js)
 *  Hosted on GitHub Pages. Talks to the Apps Script /exec link.
 * ===================================================================== */

/* ===== CONFIG (Ctrl+F: API_URL) ===== */
const API_URL = 'https://script.google.com/macros/s/AKfycbwlXh0n9VvQRI402sCksZIg2B-MZZCR1IiSTLYKtGz5gByKpElpcnYnqc-_dwn5RMlE/exec';
const UNITS = ['Nos', 'Set', 'Mtr', 'Box', 'Ltr', 'Kg'];
const MAX_PHOTO_SIDE = 1280;     // photo is resized to this before upload (~200 KB)
const PHOTO_QUALITY = 0.72;

/* ===== STATE ===== */
const S = {
  user: null, pin: null, list: [], meta: null,
  dispatch: null, items: [], filter: 'All',
  edit: null, editNA: false, photo: null, photoMeta: null,
  stream: null, watchId: null, pos: null, posErr: '', addr: '', addrKey: '', shot: null, shotMeta: null,
  back: null
};
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cls = s => String(s || '').replace(/[^A-Za-z]/g, '');
const isQC = () => S.user && (S.user.role === 'QC' || S.user.role === 'ADMIN');

/* ===== UI HELPERS ===== */
let toastT;
function toast(msg, bad) {
  const t = $('toast');
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastT); toastT = setTimeout(() => t.className = '', bad ? 4500 : 2500);
}
function busy(on, txt) {
  $('busyTxt').textContent = txt || 'Please wait…';
  $('busy').classList.toggle('hidden', !on);
}
function show(scr, title, back) {
  ['scrLogin', 'scrHome', 'scrNew', 'scrDetail'].forEach(s => $(s).classList.toggle('hidden', s !== scr));
  $('ttl').textContent = title;
  S.back = back || null;
  $('backBtn').classList.toggle('hidden', !back);
  $('logoutBtn').classList.toggle('hidden', scr === 'scrLogin');
  $('dActions').classList.toggle('hidden', scr !== 'scrDetail');
  window.scrollTo(0, 0);
}

/* ===== API (Ctrl+F: async function api) ===== */
async function api(action, payload) {
  if (API_URL.indexOf('PASTE_') === 0) throw new Error('Set API_URL in app.js first.');
  const body = JSON.stringify(Object.assign(
    { action, userId: S.user && S.user.userId, pin: S.pin }, payload || {}));
  let r;
  try {
    r = await fetch(API_URL, { method: 'POST', body, headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  } catch (e) {
    throw new Error('No internet / server not reachable.');
  }
  const j = await r.json().catch(() => ({ ok: false, error: 'Bad server reply. Check deployment.' }));
  if (!j.ok) throw new Error(j.error || 'Error');
  return j;
}

/* ===== SESSION / LOGIN (Ctrl+F: doLogin) ===== */
function saveSession() { try { localStorage.setItem('dp_session', JSON.stringify({ user: S.user, pin: S.pin })); } catch (e) { } }
function loadSession() {
  try {
    const j = JSON.parse(localStorage.getItem('dp_session') || 'null');
    if (j && j.user && j.pin) { S.user = j.user; S.pin = j.pin; return true; }
  } catch (e) { }
  return false;
}
async function doLogin() {
  const id = $('lgUser').value.trim(), pin = $('lgPin').value.trim();
  if (!id || !pin) return toast('Enter User ID and PIN', 1);
  busy(1, 'Logging in…');
  try {
    const r = await api('login', { userId: id, pin });
    S.user = r.user; S.pin = pin; saveSession();
    toast('Welcome ' + S.user.name);
    goHome();
  } catch (e) { toast(e.message, 1); } finally { busy(0); }
}
function logout() {
  if (!confirm('Logout from this phone?')) return;
  try { localStorage.removeItem('dp_session'); } catch (e) { }
  S.user = null; S.pin = null;
  $('lgPin').value = '';
  show('scrLogin', 'Dispatch Packing');
}

/* ===== HOME / DISPATCH LIST (Ctrl+F: goHome) ===== */
async function goHome() {
  show('scrHome', 'Dispatches – ' + S.user.name);
  await loadList();
}
async function loadList() {
  $('dispList').innerHTML = '<div class="empty">Loading…</div>';
  try {
    const r = await api('listDispatches');
    S.list = r.dispatches || [];
    renderList();
  } catch (e) {
    $('dispList').innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
    if (/login/i.test(e.message) || /PIN/i.test(e.message)) { try { localStorage.removeItem('dp_session'); } catch (x) { } show('scrLogin', 'Dispatch Packing'); }
  }
}
function renderList() {
  const q = $('homeSearch').value.trim().toLowerCase();
  const list = S.list.filter(d => !q ||
    [d.DispatchID, d.Customer, d.CraneSrNo, d.PO_SO].join(' ').toLowerCase().indexOf(q) >= 0);
  if (!list.length) { $('dispList').innerHTML = '<div class="empty">No dispatches yet. Tap "+ New Dispatch".</div>'; return; }
  $('dispList').innerHTML = list.map(d => {
    const pct = d.total ? Math.round(d.done * 100 / d.total) : 0;
    return `<div class="card disp" data-id="${esc(d.DispatchID)}">
      <div class="top"><div><b>${esc(d.Customer)}</b><div class="muted">${esc(d.DispatchID)} · Crane ${esc(d.CraneSrNo)}</div></div>
      <span class="pill p-${cls(d.Status)}">${esc(d.Status)}</span></div>
      <div class="muted" style="margin-top:6px">Packed ${d.done}/${d.total} · QC OK ${d.qcOk}${d.rejected ? ` · <span style="color:var(--red)">Rejected ${d.rejected}</span>` : ''}</div>
      <div class="bar"><i style="width:${pct}%"></i></div></div>`;
  }).join('');
  [...$('dispList').querySelectorAll('.disp')].forEach(el => el.onclick = () => openDispatch(el.dataset.id));
}

/* ===== NEW DISPATCH (Ctrl+F: openNew) ===== */
async function openNew() {
  show('scrNew', 'New Dispatch', goHome);
  [...$('newForm').querySelectorAll('[data-k]')].forEach(el => el.value = '');
  $('nDate').value = new Date().toISOString().slice(0, 10);
  if (!S.meta) {
    try { S.meta = await api('meta'); } catch (e) { toast(e.message, 1); S.meta = { craneTypes: [] }; }
  }
  const types = S.meta.craneTypes.length ? S.meta.craneTypes : ['Double Girder'];
  $('nCraneType').innerHTML = types.map(t => `<option>${esc(t)}</option>`).join('');
}
async function createDispatch() {
  const data = { CraneType: $('nCraneType').value };
  [...$('newForm').querySelectorAll('[data-k]')].forEach(el => data[el.dataset.k] = el.value.trim());
  if (!data.Customer) return toast('Enter Customer Name', 1);
  if (!data.CraneSrNo) return toast('Enter Crane Sr. No.', 1);
  busy(1, 'Creating dispatch…');
  try {
    const r = await api('createDispatch', { data });
    toast('Created ' + r.dispatchId);
    await openDispatch(r.dispatchId);
  } catch (e) { toast(e.message, 1); } finally { busy(0); }
}

/* ===== DISPATCH DETAIL (Ctrl+F: openDispatch) ===== */
async function openDispatch(id) {
  busy(1, 'Loading items…');
  try {
    const r = await api('getDispatch', { dispatchId: id });
    S.dispatch = r.dispatch; S.items = r.items; S.filter = 'All';
    show('scrDetail', S.dispatch.DispatchID, goHome);
    renderDetail();
  } catch (e) { toast(e.message, 1); } finally { busy(0); }
}
function renderDetail() {
  const d = S.dispatch, it = S.items;
  const done = it.filter(i => i.ItemStatus !== 'Pending').length;
  const qcOk = it.filter(i => i.QCStatus === 'OK').length;
  const rej = it.filter(i => i.QCStatus === 'Rejected').length;
  $('dHead').innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:8px">
      <div><b style="font-size:17px">${esc(d.Customer)}</b><div class="muted">${esc(d.CraneType)} · Crane ${esc(d.CraneSrNo)}</div></div>
      <span class="pill p-${cls(d.Status)}">${esc(d.Status)}</span></div>
    <div class="kv">
      <span>PO / SO</span><span>${esc(d.PO_SO) || '-'}</span>
      <span>Capacity / Span</span><span>${esc(d.Capacity) || '-'} T / ${esc(d.Span) || '-'} m</span>
      <span>Vehicle</span><span>${esc(d.VehicleNo) || '-'}</span>
      <span>Progress</span><span><b>${done}/${it.length}</b> packed · <b>${qcOk}</b> QC OK${rej ? ` · <b style="color:var(--red)">${rej} rejected</b>` : ''}</span>
    </div>
    <div class="bar"><i style="width:${it.length ? Math.round(done * 100 / it.length) : 0}%"></i></div>
    ${d.FolderURL ? `<div style="margin-top:8px"><a href="${esc(d.FolderURL)}" target="_blank" rel="noopener">Open photos folder</a></div>` : ''}`;

  const filters = ['All', 'Pending', 'Packed', 'N/A', 'Rejected'];
  $('chips').innerHTML = filters.map(f => `<button class="chip ${S.filter === f ? 'on' : ''}" data-f="${f}">${f}</button>`).join('');
  [...$('chips').querySelectorAll('.chip')].forEach(b => b.onclick = () => { S.filter = b.dataset.f; renderDetail(); });

  const list = it.filter(i => S.filter === 'All' ? true :
    S.filter === 'Rejected' ? i.QCStatus === 'Rejected' : i.ItemStatus === S.filter);
  let html = '', sec = '';
  list.forEach(i => {
    if (i.Section !== sec) { sec = i.Section; html += `<div class="sec">${esc(sec)}</div>`; }
    const rejCls = i.QCStatus === 'Rejected' ? ' rej' : '';
    html += `<div class="item ${cls(i.ItemStatus)}${rejCls}" data-k="${esc(i.ItemKey)}">
      ${i.Thumb ? `<img class="thumb" src="${esc(i.Thumb)}" loading="lazy" alt="">` : `<div class="thumb">&#128247;</div>`}
      <div class="info"><div class="name">${esc(i.SrNo)}. ${esc(i.Item)}</div>
        <div class="sub">${i.Qty !== '' ? esc(i.Qty) + ' ' + esc(i.Unit) : esc(i.Unit)}${i.BoxNo !== '' ? ' · Box ' + esc(i.BoxNo) : ''}</div>
        <div style="margin-top:4px"><span class="pill p-${cls(i.ItemStatus)}">${esc(i.ItemStatus)}</span>
        ${i.QCStatus ? ` <span class="pill p-${cls(i.QCStatus)}">QC ${esc(i.QCStatus)}</span>` : ''}</div>
      </div></div>`;
  });
  $('dItems').innerHTML = html || '<div class="empty">No items in this filter.</div>';
  [...$('dItems').querySelectorAll('.item')].forEach(el => el.onclick = () => openEdit(el.dataset.k));
  renderActions();
}
function renderActions() {
  const st = S.dispatch.Status;
  let h = '';
  if (st === 'Packing') h = `<button class="btn primary" id="aQC">Send to QC &#9654;</button>`;
  else if (st === 'QC Check' && isQC()) h = `<button class="btn" id="aBack">Back to Packing</button><button class="btn green" id="aDisp">Mark Dispatched &#10004;</button>`;
  else if (st === 'QC Check') h = `<div class="muted" style="flex:1;text-align:center;padding:10px">Waiting for QC check</div>`;
  else h = `<div style="flex:1;text-align:center;padding:10px;color:var(--green);font-weight:700">Dispatched &#10004;</div>`;
  $('dActions').innerHTML = h;
  if ($('aQC')) $('aQC').onclick = () => changeStatus('QC Check', 'Send this dispatch to QC?');
  if ($('aBack')) $('aBack').onclick = () => changeStatus('Packing', 'Send back to Packing team?');
  if ($('aDisp')) $('aDisp').onclick = () => changeStatus('Dispatched', 'Mark as DISPATCHED? No changes allowed after this.');
}
async function changeStatus(to, msg) {
  if (!confirm(msg)) return;
  busy(1, 'Updating…');
  try {
    await api('setStatus', { dispatchId: S.dispatch.DispatchID, status: to });
    S.dispatch.Status = to; renderDetail(); toast('Status: ' + to);
  } catch (e) { toast(e.message, 1); } finally { busy(0); }
}

/* ===== ITEM EDIT (Ctrl+F: openEdit) ===== */
function openEdit(key) {
  S.edit = S.items.find(i => i.ItemKey === key);
  if (!S.edit) return;
  S.editNA = S.edit.ItemStatus === 'N/A';
  S.photo = null; S.photoMeta = null;
  renderEdit();
  $('mEdit').classList.remove('hidden');
}
function closeEdit() { $('mEdit').classList.add('hidden'); S.edit = null; S.photo = null; }
function renderEdit() {
  const i = S.edit, locked = S.dispatch.Status === 'Dispatched';
  const hasPhoto = !!(S.photo || i.PhotoID);
  const img = S.photo ? `<img src="${S.photo}" alt="">`
    : i.Thumb ? `<a href="${esc(i.PhotoURL)}" target="_blank" rel="noopener"><img src="${esc(i.Thumb)}" alt=""></a>`
      : 'No photo yet';
  const meta = S.photoMeta ? `New photo · ${esc(S.photoMeta.photoTime)}${S.photoMeta.address ? ' · ' + esc(S.photoMeta.address) : ''}`
    : i.PhotoTime ? `Photo: ${esc(i.PhotoTime)} · by ${esc(i.PackedBy)}${i.Address ? '<br>' + esc(i.Address) : ''}` : '';
  const unitOpts = UNITS.concat(UNITS.indexOf(i.Unit) < 0 && i.Unit ? [i.Unit] : [])
    .map(u => `<option ${u === i.Unit ? 'selected' : ''}>${esc(u)}</option>`).join('');
  const canQC = isQC() && !locked && i.ItemStatus !== 'Pending' && !S.photo;

  $('editBody').innerHTML = `
    <div class="sheetHead"><div><b>${esc(i.SrNo)}. ${esc(i.Item)}</b><div class="muted">${esc(i.Section)}</div></div>
      <button class="x" id="eClose" aria-label="Close">&#10005;</button></div>
    <div class="photoBox">${img}</div>
    ${meta ? `<div class="muted" style="margin-top:6px">${meta}</div>` : ''}
    ${locked ? '' : `<button class="btn primary full" id="eCam">&#128247; ${hasPhoto ? 'Retake Live Photo' : 'Take Live Photo'}</button>`}
    <div class="grid2">
      <label>Qty<input id="eQty" inputmode="decimal" value="${esc(i.Qty)}" ${locked ? 'disabled' : ''}></label>
      <label>Unit<select id="eUnit" ${locked ? 'disabled' : ''}>${unitOpts}</select></label>
    </div>
    <label>Box / Package No.<input id="eBox" value="${esc(i.BoxNo)}" ${locked ? 'disabled' : ''}></label>
    <label>Remarks<input id="eRem" value="${esc(i.Remarks)}" ${locked ? 'disabled' : ''}></label>
    <label class="chk"><input type="checkbox" id="eNA" ${S.editNA ? 'checked' : ''} ${locked ? 'disabled' : ''}> Not applicable for this crane (N/A)</label>
    ${locked ? '' : `<button class="btn green full" id="eSave">Save Item</button>`}
    ${i.QCStatus ? `<div class="muted" style="margin-top:12px">QC: <span class="pill p-${cls(i.QCStatus)}">${esc(i.QCStatus)}</span> by ${esc(i.QCBy)} ${esc(i.QCAt)}${i.QCRemarks ? '<br>Remarks: ' + esc(i.QCRemarks) : ''}</div>` : ''}
    ${canQC ? `<div class="qcBox"><b>QC Check</b>
      <label>QC Remarks (required for reject)<input id="qRem"></label>
      <div class="row"><button class="btn red" style="flex:1" id="qRej">Reject</button><button class="btn green" style="flex:1" id="qOk">QC OK &#10004;</button></div></div>` : ''}`;

  $('eClose').onclick = closeEdit;
  if ($('eCam')) $('eCam').onclick = openCam;
  if ($('eNA')) $('eNA').onchange = e => S.editNA = e.target.checked;
  if ($('eSave')) $('eSave').onclick = saveEdit;
  if ($('qOk')) $('qOk').onclick = () => qcDo('OK');
  if ($('qRej')) $('qRej').onclick = () => qcDo('Rejected');
}
async function saveEdit() {
  const i = S.edit;
  const qty = $('eQty').value.trim();
  if (!S.editNA && !S.photo && !i.PhotoID) return toast('Take a live photo first (or tick N/A)', 1);
  if (!S.editNA && !qty) return toast('Enter Qty', 1);
  const req = {
    dispatchId: S.dispatch.DispatchID, itemKey: i.ItemKey, qty,
    unit: $('eUnit').value, boxNo: $('eBox').value.trim(), remarks: $('eRem').value.trim(),
    markNA: S.editNA
  };
  if (S.photo) Object.assign(req, { photo: S.photo }, S.photoMeta);
  busy(1, S.photo ? 'Uploading photo…' : 'Saving…');
  try {
    const r = await api('saveItem', req);
    replaceItem(r.item); closeEdit(); renderDetail(); toast('Saved');
  } catch (e) { toast(e.message, 1); } finally { busy(0); }
}
async function qcDo(status) {
  const remarks = $('qRem').value.trim();
  if (status === 'Rejected' && !remarks) return toast('Write the reason for rejection', 1);
  busy(1, 'Saving QC…');
  try {
    const r = await api('qcItem', { dispatchId: S.dispatch.DispatchID, itemKey: S.edit.ItemKey, status, remarks });
    replaceItem(r.item); closeEdit(); renderDetail(); toast('QC ' + status);
  } catch (e) { toast(e.message, 1); } finally { busy(0); }
}
function replaceItem(item) {
  const k = S.items.findIndex(x => x.ItemKey === item.ItemKey);
  if (k >= 0) S.items[k] = item;
}

/* ===== LIVE CAMERA + GPS (Ctrl+F: openCam) ===== */
async function openCam() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    return toast('Camera not supported. Open in Chrome.', 1);
  S.shot = null; S.shotMeta = null;
  $('mCam').classList.remove('hidden');
  camUI(false);
  startGPS();
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false
    });
    $('camVideo').srcObject = S.stream;
    await $('camVideo').play().catch(() => { });
  } catch (e) {
    closeCam();
    toast('Camera blocked. Allow Camera permission for this app in phone settings.', 1);
  }
}
function camUI(preview) {
  $('camVideo').classList.toggle('hidden', preview);
  $('camPreview').classList.toggle('hidden', !preview);
  $('camShot').classList.toggle('hidden', preview);
  $('camRetake').classList.toggle('hidden', !preview);
  $('camUse').classList.toggle('hidden', !preview);
  updateCamInfo();
}
function startGPS() {
  S.posErr = '';
  if (!navigator.geolocation) { S.posErr = 'Location not supported on this phone'; updateCamInfo(); return; }
  S.watchId = navigator.geolocation.watchPosition(p => {
    S.pos = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) };
    S.posErr = '';
    getAddress(); updateCamInfo();
  }, err => {
    S.posErr = err.code === 1 ? 'Location permission denied – allow Location to take photo'
      : 'Getting location… (' + err.message + ')';
    updateCamInfo();
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
}
async function getAddress() {
  if (!S.pos) return;
  const k = S.pos.lat.toFixed(3) + ',' + S.pos.lng.toFixed(3);
  if (k === S.addrKey) return;
  S.addrKey = k;   // ask server only when location changes ~100 m
  try { const r = await api('geocode', { lat: S.pos.lat, lng: S.pos.lng }); S.addr = r.address || ''; }
  catch (e) { S.addr = ''; }
  updateCamInfo();
}
function updateCamInfo() {
  $('camShot').disabled = !S.pos;
  $('camInfo').textContent = S.pos
    ? `GPS ${S.pos.lat}, ${S.pos.lng} (±${S.pos.acc} m)${S.addr ? ' · ' + S.addr : ''}`
    : (S.posErr || 'Getting location… please wait');
}
function wrapText(ctx, text, maxW) {
  const words = String(text).split(' '), out = [];
  let line = '';
  words.forEach(w => {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
  });
  if (line) out.push(line);
  return out;
}
function shoot() {
  const v = $('camVideo');
  if (!v.videoWidth) return toast('Camera not ready yet', 1);
  if (!S.pos) return toast('Waiting for location…', 1);
  const c = $('camCanvas');
  let w = v.videoWidth, h = v.videoHeight;
  const sc = Math.min(1, MAX_PHOTO_SIDE / Math.max(w, h));
  w = Math.round(w * sc); h = Math.round(h * sc);
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.drawImage(v, 0, 0, w, h);

  const time = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
  });
  const i = S.edit, d = S.dispatch;
  const fs = Math.max(14, Math.round(Math.min(w, h) / 30));
  const pad = Math.round(fs * 0.7), lh = Math.round(fs * 1.3), maxW = w - pad * 2;
  x.font = `${fs}px sans-serif`;
  const raw = [
    { t: 'PIONEER CRANES – DISPATCH PACKING', c: '#ffd54f', b: 1 },
    { t: `${i.SrNo}. ${i.Item}`, b: 1 },
    { t: `Crane: ${d.CraneSrNo || '-'} | ${d.Customer || ''} | ${d.DispatchID}` },
    { t: `Date: ${time}` },
    { t: `GPS: ${S.pos.lat}, ${S.pos.lng} (±${S.pos.acc} m)` }
  ];
  if (S.addr) raw.push({ t: 'Address: ' + S.addr });
  raw.push({ t: 'By: ' + S.user.name });
  const lines = [];
  raw.forEach(l => {
    x.font = `${l.b ? 'bold ' : ''}${fs}px sans-serif`;
    wrapText(x, l.t, maxW).forEach(t => lines.push({ t, c: l.c, b: l.b }));
  });
  const bandH = lines.length * lh + pad * 2;
  x.fillStyle = 'rgba(0,0,0,0.6)';
  x.fillRect(0, h - bandH, w, bandH);
  x.textBaseline = 'top';
  lines.forEach((l, k) => {
    x.font = `${l.b ? 'bold ' : ''}${fs}px sans-serif`;
    x.fillStyle = l.c || '#ffffff';
    x.fillText(l.t, pad, h - bandH + pad + k * lh);
  });

  S.shot = c.toDataURL('image/jpeg', PHOTO_QUALITY);
  S.shotMeta = { lat: S.pos.lat, lng: S.pos.lng, acc: S.pos.acc, address: S.addr, photoTime: time };
  $('camPreview').src = S.shot;
  camUI(true);
}
function retake() { S.shot = null; S.shotMeta = null; camUI(false); }
function usePhoto() {
  S.photo = S.shot; S.photoMeta = S.shotMeta;
  closeCam();
  if (S.editNA) S.editNA = false;   // a real photo means the item is packed
  renderEdit();
}
function closeCam() {
  if (S.stream) { S.stream.getTracks().forEach(t => t.stop()); S.stream = null; }
  if (S.watchId != null) { navigator.geolocation.clearWatch(S.watchId); S.watchId = null; }
  $('camVideo').srcObject = null;
  $('mCam').classList.add('hidden');
}

/* ===== START (Ctrl+F: INIT) ===== */
function init() {
  $('lgBtn').onclick = doLogin;
  $('lgPin').onkeydown = e => { if (e.key === 'Enter') doLogin(); };
  $('logoutBtn').onclick = logout;
  $('backBtn').onclick = () => S.back && S.back();
  $('newBtn').onclick = openNew;
  $('refreshBtn').onclick = loadList;
  $('homeSearch').oninput = renderList;
  $('createBtn').onclick = createDispatch;
  $('camShot').onclick = shoot;
  $('camRetake').onclick = retake;
  $('camUse').onclick = usePhoto;
  $('camClose').onclick = closeCam;
  $('mEdit').onclick = e => { if (e.target === $('mEdit')) closeEdit(); };

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  if (loadSession()) goHome(); else show('scrLogin', 'Dispatch Packing');
}
init();
