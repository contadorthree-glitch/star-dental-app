// PEGA AQUI LA URL DE TU WEB APP DE APPS SCRIPT (termina en /exec)
const API_URL = 'https://script.google.com/macros/s/AKfycbxOmdFGXmAyv6Y_-bBzoZ90ublo8P_QKbsIeVv14YNKMoaid3jsX_4mCZAVMfakOWAR/exec';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { }));
}

let _deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _deferredPrompt = e;
  const b = document.getElementById('btnInstall');
  if (b) {
    b.classList.remove('hidden');
    b.onclick = async () => {
      _deferredPrompt.prompt();
      await _deferredPrompt.userChoice;
      _deferredPrompt = null;
      b.classList.add('hidden');
    };
  }
});

const S = {
  token: sessionStorage.getItem('sd_tok') || '',
  user: null,
  perms: {},
  cfg: window.CFG_PUBLICA || {},
  vista: 'dashboard',
  charts: []
};

const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => Array.from(p.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hoy = () => new Date().toISOString().slice(0, 10);
const puede = (mod, min = 1) => (S.perms[mod] || 0) >= min;
const esAdmin = () => S.user && S.user.rol === 'Administrador';
const esContabilidad = () => S.user && S.user.rol === 'Contabilidad';

function toast(msg, tipo = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + tipo;
  t.innerHTML = `<span class="ms">${tipo === 'err' ? 'error' : 'check_circle'}</span><span>${esc(msg)}</span>`;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

function busy(on) { $('#busy').classList.toggle('on', !!on); }

async function rpc(fn, ...args) {
  if (!API_URL || API_URL.includes('PEGA_AQUI')) throw new Error('Configura API_URL en app.js con la URL /exec de tu Apps Script.');
  const r = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ fn, args })
  });
  const res = await r.json();
  if (res && res.ok) return res.data;
  const err = new Error((res && res.error) || 'Error inesperado');
  err.code = (res && res.code) || '';
  if (err.code === 'SESION') { cerrarLocal(); toast(err.message, 'err'); }
  else if (err.code === 'CAMBIO') { modalCambioPwd(true); }
  throw err;
}

/* ---------- Modal ---------- */
function abrirModal(titulo, html, botones = '', lg = false) {
  $('#modalRoot').innerHTML = `
      <div class="modal-bg" id="mBg">
        <div class="modal ${lg ? 'lg' : ''}">
          <div class="modal-hd"><h3>${esc(titulo)}</h3>
            <button class="ic-btn light" id="mClose"><span class="ms">close</span></button>
          </div>
          <div class="modal-bd" id="mBd">${html}</div>
          ${botones ? `<div class="modal-ft" id="mFt">${botones}</div>` : ''}
        </div>
      </div>`;
  $('#mClose').onclick = cerrarModal;
  $('#mBg').onclick = (e) => { if (e.target.id === 'mBg') cerrarModal(); };
  mejorarFechas($('#mBd'));
}

function mejorarFechas(root = document) {
  $$('input[type="date"]', root).forEach((inp) => {
    if (inp.dataset.df) return;
    inp.dataset.df = '1';
    inp.type = 'text';
    inp.placeholder = 'AAAA-MM-DD o DD/MM/AAAA';
    const wrap = document.createElement('div');
    wrap.className = 'inp-ic';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    inp.style.paddingLeft = '12px'; inp.style.paddingRight = '36px';
    const pik = document.createElement('input');
    pik.type = 'date'; pik.value = inp.value; pik.tabIndex = -1;
    pik.style.cssText = 'position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;right:8px';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ic-btn sm'; btn.tabIndex = -1; btn.title = 'Elegir en calendario';
    btn.innerHTML = '<span class="ms" style="font-size:18px;color:var(--cobre)">calendar_month</span>';
    btn.onclick = () => { if (pik.showPicker) pik.showPicker(); else pik.click(); };
    pik.onchange = () => { inp.value = pik.value; inp.dispatchEvent(new Event('change', { bubbles: true })); };
    inp.addEventListener('blur', () => {
      const m = inp.value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (m) { inp.value = `${m[3]}-${m[2]}-${m[1]}`; inp.dispatchEvent(new Event('change', { bubbles: true })); }
      if (/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) pik.value = inp.value;
    });
    wrap.appendChild(pik); wrap.appendChild(btn);
  });
}
function cerrarModal() { $('#modalRoot').innerHTML = ''; }

/* ---------- Badge de estatus ---------- */
function badge(v) {
  const s = String(v || '');
  const map = {
    Activo: 'ok', Activa: 'ok', Pagado: 'ok', Aceptada: 'ok', Atendida: 'ok', Confirmada: 'ok',
    Borrador: 'navy', Programada: 'navy', Enviada: 'cobre', Parcial: 'warn', Pendiente: 'warn',
    Bloqueado: 'err', Inactivo: 'err', Inactiva: 'err', Cancelada: 'err', Cancelado: 'err', Rechazada: 'err', Vencida: 'err', 'No asistió': 'err'
  };
  return `<span class="bdg ${map[s] || ''}">${esc(s)}</span>`;
}

/* ---------- Exportar CSV ---------- */
function exportarCSV(nombre, cols, rows) {
  const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = '\uFEFF' + [cols.map(q).join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = nombre + '.csv';
  a.click();
}

function descargarBase64(info) {
  const bin = atob(info.base64), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([arr], { type: info.mime }));
  const a = document.createElement('a');
  a.href = url; a.download = info.nombre; a.click();
}

function leerArchivo(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res({ nombre: file.name, mime: file.type || 'application/octet-stream', base64: r.result.split(',')[1] });
    r.onerror = () => rej(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(file);
  });
}

/* ---------- Navegación y menú ---------- */
const MENU = [
  { id: 'dashboard', lbl: 'Inicio', ic: 'dashboard', sec: 'Principal' },
  { id: 'expediente', lbl: 'Expediente clínico', ic: 'folder_shared', mod: 'Expediente', sec: 'Operación' },
  { id: 'notas', lbl: 'Notas de Evolución', ic: 'clinical_notes', mod: 'Expediente', sec: 'Operación' },
  { id: 'recetas', lbl: 'Recetas', ic: 'prescriptions', mod: 'Expediente', sec: 'Operación' },
  { id: 'agenda', lbl: 'Agenda', ic: 'calendar_month', mod: 'Agenda', sec: 'Operación' },
  { id: 'cotizaciones', lbl: 'Cotizaciones', ic: 'request_quote', mod: 'Cotizaciones', sec: 'Operación' },
  { id: 'consulta', lbl: 'Consulta', ic: 'medical_services', mod: 'Consulta', sec: 'Operación' },
  { id: 'precios', lbl: 'Precios', ic: 'sell', mod: 'Precios', sec: 'Catálogos' },
  { id: 'promociones', lbl: 'Promociones', ic: 'local_offer', mod: 'Promociones', sec: 'Catálogos' },
  { id: 'gastos', lbl: 'Gastos', ic: 'receipt_long', mod: 'Gastos', sec: 'Finanzas' },
  { id: 'costos', lbl: 'Costos (material)', ic: 'inventory_2', mod: 'Costos', sec: 'Finanzas' },
  { id: 'contabilidad', lbl: 'Contabilidad y Finanzas', ic: 'account_balance', finanzas: true, sec: 'Finanzas' },
  { id: 'admin', lbl: 'Administración', ic: 'admin_panel_settings', admin: true, sec: 'Sistema' }
];

function renderMenu() {
  let sec = '', html = '';
  MENU.forEach((m) => {
    if (m.mod && !puede(m.mod, 1)) return;
    if (m.finanzas && !esAdmin() && !esContabilidad()) return;
    if (m.admin && !esAdmin()) return;
    if (m.sec !== sec) { sec = m.sec; html += `<div class="sb-sec">${sec}</div>`; }
    html += `<button class="nav-it ${S.vista === m.id ? 'act' : ''}" data-v="${m.id}"><span class="ms">${m.ic}</span><span>${m.lbl}</span></button>`;
  });
  $('#sbNav').innerHTML = html;
  $$('.nav-it', $('#sbNav')).forEach((b) => {
    b.onclick = () => { irA(b.dataset.v); $('#sb').classList.remove('open'); $('#sbBack').classList.remove('open'); };
  });

  // Barra inferior móvil (máx 4 accesos directos + botón Más)
  const mobBar = $('#mobBar');
  if (mobBar) {
    const favoritos = ['dashboard', 'agenda', 'cotizaciones', 'consulta'];
    const items = MENU.filter((m) => favoritos.includes(m.id) && (!m.mod || puede(m.mod, 1)));
    mobBar.innerHTML = items.map((m) =>
      `<button class="mob-it ${S.vista === m.id ? 'act' : ''}" data-v="${m.id}"><span class="ms">${m.ic}</span><span>${m.lbl.split(' ')[0]}</span></button>`
    ).join('') + `<button class="mob-it" id="mobMas"><span class="ms">apps</span><span>Más</span></button>`;
    $$('.mob-it[data-v]', mobBar).forEach((b) => { b.onclick = () => irA(b.dataset.v); });
    $('#mobMas').onclick = () => { $('#sb').classList.toggle('open'); $('#sbBack').classList.toggle('open'); };
  }
}

function limpiarCharts() {
  S.charts.forEach((c) => { try { c.destroy(); } catch (e) { } });
  S.charts = [];
}

function irA(vista, param) {
  S.vista = vista;
  limpiarCharts();
  renderMenu();
  const m = MENU.find((x) => x.id === vista) || { lbl: 'Búsqueda global' };
  $('#vTitle').textContent = m.lbl;
  $('#vSub').textContent = S.cfg.NOMBRE_CONSULTORIO || 'STAR DENTAL';
  if (window.VISTAS && window.VISTAS[vista]) window.VISTAS[vista](param);
}

/* ---------- Sesión y Login ---------- */
function entrarApp(p) {
  S.token = p.token;
  S.user = p.usuario;
  S.perms = p.permisos;
  S.cfg = p.cfg || S.cfg;
  sessionStorage.setItem('sd_tok', p.token);
  if ($('#sbLogo') && $('#imgLogo')) $('#sbLogo').src = $('#imgLogo').src;
  if ($('#busyImg') && $('#imgCarga')) $('#busyImg').src = $('#imgCarga').src;
  $('#sbName').textContent = S.user.nombre;
  $('#sbRole').textContent = S.user.rol;
  renderAvatar();
  $('#sbAv').style.cursor = 'pointer'; $('#sbAv').onclick = modalPerfil;
  $('.sb-uinfo').style.cursor = 'pointer'; $('.sb-uinfo').onclick = modalPerfil;
  if ($('#topDate')) $('#topDate').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  if (p.cambiar) { modalCambioPwd(true); return; }
  iniciarNotifAgenda();
  irA('dashboard');
}

function renderAvatar() {
  const f = S.user && S.user.perfil && S.user.perfil.foto;
  $('#sbAv').innerHTML = f ? `<img src="${f}" style="width:100%;height:100%;border-radius:50%;object-fit:cover">` : esc((S.user.nombre || 'U').charAt(0).toUpperCase());
}

window.modalPerfil = () => {
  const pf = (S.user && S.user.perfil) || {};
  abrirModal(`Mi Perfil · ${S.user.nombre}`, `
    <form id="fPerf" class="grid g-2">
      <div style="grid-column:1/-1;display:flex;align-items:center;gap:14px;background:var(--hueso);padding:12px 14px;border-radius:12px">
        <img id="pfPrev" src="${pf.foto || ''}" class="${pf.foto ? '' : 'hidden'}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">
        <div>
          <b style="font-size:13.5px;display:block;margin-bottom:4px">Foto de perfil</b>
          <label class="btn btn-sm btn-soft" style="cursor:pointer"><span class="ms">photo_camera</span>Cambiar foto<input type="file" id="pfInp" accept="image/*" capture="user" class="hidden"></label>
        </div>
      </div>
      <label class="fld"><span>Edad</span><input type="number" min="1" max="120" id="pfEdad" value="${esc(pf.edad || '')}"></label>
      <label class="fld"><span>Cumpleaños</span><input type="date" id="pfCump" value="${esc(pf.cumple || '')}"></label>
      <label class="fld" style="grid-column:1/-1"><span>Qué le gusta / Intereses</span><input id="pfGustos" value="${esc(pf.gustos || '')}" placeholder="Ej. Música, café, lectura…"></label>
      <label class="fld" style="grid-column:1/-1"><span>Notas personales</span><textarea id="pfNotas" rows="2" placeholder="Información privada solo visible para ti">${esc(pf.notas || '')}</textarea></label>
      <div style="grid-column:1/-1;display:flex;gap:8px">
        <button type="button" class="btn btn-soft" onclick="modalEquipo()"><span class="ms">groups</span>Ver equipo</button>
        <button class="btn btn-primary" style="flex:1" type="submit">Guardar mi perfil</button>
      </div>
    </form>`);
  let foto = pf.foto || '';
  $('#pfInp').onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = 150; cv.height = 150;
      const ctx = cv.getContext('2d'), s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 150, 150);
      foto = cv.toDataURL('image/jpeg', 0.72);
      $('#pfPrev').src = foto; $('#pfPrev').classList.remove('hidden');
    };
    img.src = URL.createObjectURL(f);
  };
  $('#fPerf').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const nuevo = { foto, edad: $('#pfEdad').value, cumple: $('#pfCump').value, gustos: $('#pfGustos').value, notas: $('#pfNotas').value };
      S.user.perfil = await rpc('apiGuardarPerfil', S.token, nuevo);
      renderAvatar(); cerrarModal(); toast('Perfil actualizado');
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

let _notifTimer = null, _citasHoy = [];
const notifLeidas = () => { try { return JSON.parse(localStorage.getItem('sd_notif_leidas') || '[]'); } catch (e) { return []; } };
const marcarNotifLeida = (id) => {
  const l = notifLeidas(); if (!l.includes(id)) l.push(id);
  try { localStorage.setItem('sd_notif_leidas', JSON.stringify(l.slice(-100))); } catch (e) { }
  _citasHoy = _citasHoy.filter((c) => c.ID_Cita !== id);
  const bdg = $('#notifBadge');
  if (bdg) { bdg.textContent = _citasHoy.length; bdg.classList.toggle('hidden', !_citasHoy.length); }
};
async function revisarCitasHoy() {
  if (!S.token || !puede('Agenda', 1)) return;
  try {
    const h = hoy(), leidas = notifLeidas();
    const rows = await rpc('apiListar', S.token, 'Citas', { desde: h, hasta: h, soloActivos: true });
    _citasHoy = rows.filter((c) => (c.Estatus === 'Programada' || c.Estatus === 'Confirmada') && !leidas.includes(c.ID_Cita))
      .sort((a, b) => String(a.Hora_Inicio).localeCompare(String(b.Hora_Inicio)));
    const bdg = $('#notifBadge');
    if (bdg) { bdg.textContent = _citasHoy.length; bdg.classList.toggle('hidden', !_citasHoy.length); }
    const ahora = new Date(), minAhora = ahora.getHours() * 60 + ahora.getMinutes();
    _citasHoy.forEach((c) => {
      const [hh, mm] = String(c.Hora_Inicio || '00:00').split(':').map(Number);
      const diff = (hh * 60 + mm) - minAhora;
      const key = 'sd_not_' + c.ID_Cita;
      if (diff >= 0 && diff <= 60 && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        toast(`Cita próxima (${c.Hora_Inicio}): ${c.Paciente}`);
      }
    });
  } catch (e) { }
}
function iniciarNotifAgenda() {
  if (_notifTimer) clearInterval(_notifTimer);
  revisarCitasHoy();
  _notifTimer = setInterval(revisarCitasHoy, 180000);
  if ($('#btnNotif')) $('#btnNotif').onclick = () => {
    const renderNotif = () => {
      const html = _citasHoy.length
        ? _citasHoy.map((c) => `<div class="card" onclick="quitarNotif('${c.ID_Cita}')" style="padding:10px 12px;margin-bottom:8px;background:var(--hueso);cursor:pointer;display:flex;justify-content:space-between;align-items:center">
            <div><b>${esc(c.Hora_Inicio)}–${esc(c.Hora_Fin)}</b> · ${esc(c.Paciente)}<br><small style="color:var(--salvia)">${esc(c.Servicio || 'Consulta')} · ${esc(c.Profesional)}</small></div>
            <span class="ms" style="font-size:18px;color:var(--salvia)" title="Marcar como vista">close</span>
          </div>`).join('')
        : '<div class="empty"><span class="ms">event_available</span>Sin notificaciones pendientes.</div>';
      abrirModal(`Citas de hoy (${_citasHoy.length})`, html);
    };
    window.quitarNotif = (id) => { marcarNotifLeida(id); renderNotif(); };
    renderNotif();
  };
}

function cerrarLocal() {
  S.token = ''; S.user = null; S.perms = {};
  sessionStorage.removeItem('sd_tok');
  limpiarCharts();
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
}

function modalCambioPwd(obligatorio = false) {
  abrirModal(obligatorio ? 'Cambio de contraseña obligatorio' : 'Cambiar contraseña', `
      <form id="fPwd">
        <p style="margin-top:0;font-size:13px;color:var(--salvia)">Mínimo 8 caracteres, incluyendo letras y números.</p>
        <label class="fld"><span>Contraseña actual</span><input id="pAct" type="password" required></label>
        <label class="fld"><span>Nueva contraseña</span><input id="pNew" type="password" required></label>
        <label class="fld"><span>Confirmar nueva contraseña</span><input id="pNew2" type="password" required></label>
        <div class="lg-err" id="pErr"></div>
        <button class="btn btn-primary btn-block" type="submit">Guardar contraseña</button>
      </form>
    `);
  if (obligatorio) $('#mClose').style.display = 'none';
  $('#fPwd').onsubmit = async (e) => {
    e.preventDefault();
    if ($('#pNew').value !== $('#pNew2').value) { $('#pErr').textContent = 'Las contraseñas no coinciden.'; return; }
    busy(true);
    try {
      const res = await rpc('apiCambiarContrasena', S.token, $('#pAct').value, $('#pNew').value);
      cerrarModal(); toast('Contraseña actualizada');
      entrarApp(res);
    } catch (err) { $('#pErr').textContent = err.message; } finally { busy(false); }
  };
}

/* ---------- Color del logo: tornasol / azul / verde ---------- */
const LOGO_MODOS = ['tornasol', 'azul', 'verde'];
const LOGO_TXT = { tornasol: 'Logo: tornasol', azul: 'Logo: azul', verde: 'Logo: verde' };
function aplicarModoLogo(modo) {
  if (LOGO_MODOS.indexOf(modo) < 0) modo = 'tornasol';
  $$('.logo-fx').forEach((el) => { el.dataset.modo = modo; });
  const t = $('#logoModo'); if (t) t.textContent = LOGO_TXT[modo] + ' · clic para cambiar';
  try { localStorage.setItem('sd_logo', modo); } catch (e) { }
}
function siguienteModoLogo() {
  const act = ($('.logo-fx') && $('.logo-fx').dataset.modo) || 'tornasol';
  aplicarModoLogo(LOGO_MODOS[(LOGO_MODOS.indexOf(act) + 1) % LOGO_MODOS.length]);
}

/* ---------- Arranque ---------- */
window.addEventListener('DOMContentLoaded', async () => {
  let modoGuardado = 'tornasol';
  try { modoGuardado = localStorage.getItem('sd_logo') || 'tornasol'; } catch (e) { }
  aplicarModoLogo(modoGuardado);
  $$('.logo-fx').forEach((el) => { el.onclick = siguienteModoLogo; });
  if ($('#lgInfo')) $('#lgInfo').textContent = [S.cfg.TELEFONO, S.cfg.DIRECCION].filter(Boolean).join(' · ');
  if ($('#lgFoot')) $('#lgFoot').textContent = `${S.cfg.nombre || 'STAR DENTAL'} · Portal v${S.cfg.version || '1.0'}`;
  $('#lgEye').onclick = () => { const i = $('#lgPass'); i.type = i.type === 'password' ? 'text' : 'password'; };
  $('#btnMenu').onclick = () => { $('#sb').classList.toggle('open'); $('#sbBack').classList.toggle('open'); };
  $('#sbBack').onclick = () => { $('#sb').classList.remove('open'); $('#sbBack').classList.remove('open'); };
  $('#btnLogout').onclick = async () => { try { await rpc('apiLogout', S.token); } catch (e) { } cerrarLocal(); };
  $('#btnPwd').onclick = () => modalCambioPwd(false);
  $('#topSearch').onsubmit = (e) => { e.preventDefault(); const q = $('#gSearch').value.trim(); if (q) irA('busqueda', q); };

  $('#lgForm').onsubmit = async (e) => {
    e.preventDefault();
    $('#lgErr').textContent = ''; $('#lgBtn').disabled = true; busy(true);
    try {
      const res = await rpc('apiLogin', $('#lgUser').value, $('#lgPass').value);
      $('#lgPass').value = '';
      entrarApp(res);
    } catch (err) { $('#lgErr').textContent = err.message; }
    finally { $('#lgBtn').disabled = false; busy(false); }
  };

  const msgs = ['Preparando tu consultorio…', 'Verificando sesión…', 'Cargando interfaz…'];
  let mi = 0; const iv = setInterval(() => { mi = (mi + 1) % msgs.length; if ($('#ldMsg')) $('#ldMsg').textContent = msgs[mi]; }, 900);

  try {
    if (S.token) {
      const res = await rpc('apiSesion', S.token);
      entrarApp(res);
    } else {
      $('#login').classList.remove('hidden');
    }
  } catch (e) {
    cerrarLocal();
  } finally {
    clearInterval(iv);
    setTimeout(() => $('#loader').classList.add('out'), 850);
  }
});
window.VISTAS = {};

function chart(id, cfg) {
  const el = document.getElementById(id);
  if (!el || typeof Chart === 'undefined') return;
  const c = new Chart(el.getContext('2d'), cfg);
  S.charts.push(c);
  return c;
}

function tabla(cols, rows, vacio = 'Sin registros para mostrar.') {
  if (!rows.length) return `<div class="empty"><span class="ms">inbox</span>${esc(vacio)}</div>`;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th class="${c.cls || ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.cls || ''}">${c.html ? c.html(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ==================== DASHBOARD ==================== */
VISTAS.dashboard = async () => {
  $('#view').innerHTML = '<div class="empty"><span class="ms">hourglass_top</span>Cargando dashboard…</div>';
  try {
    const d = await rpc('apiDashboard', S.token);
    const kpis = [];
    if (puede('Agenda')) kpis.push(`<div class="kpi navy"><div class="kpi-ic"><span class="ms">calendar_today</span></div><div><div class="kpi-val">${d.citasHoy || 0}</div><div class="kpi-lbl">Citas hoy</div><div class="kpi-sub">${d.citasPendientesHoy || 0} por atender</div></div></div>`);
    if (esAdmin() && puede('Consulta')) kpis.push(`<div class="kpi ok"><div class="kpi-ic"><span class="ms">payments</span></div><div><div class="kpi-val">${money(d.ingresosMes)}</div><div class="kpi-lbl">Ingresos del mes</div><div class="kpi-sub">Hoy: ${money(d.ingresosHoy)}</div></div></div>`);
    if (esAdmin() && puede('Gastos')) kpis.push(`<div class="kpi"><div class="kpi-ic"><span class="ms">receipt_long</span></div><div><div class="kpi-val">${money(d.gastosMes)}</div><div class="kpi-lbl">Gastos del mes</div><div class="kpi-sub">${puede('Consulta') ? 'Balance: ' + money((d.ingresosMes || 0) - (d.gastosMes || 0)) : ''}</div></div></div>`);
    if (puede('Cotizaciones')) kpis.push(`<div class="kpi salvia"><div class="kpi-ic"><span class="ms">request_quote</span></div><div><div class="kpi-val">${d.cotAbiertas || 0}</div><div class="kpi-lbl">Cotizaciones abiertas</div><div class="kpi-sub">${money(d.cotMontoAbierto)}</div></div></div>`);
    if (puede('Expediente')) kpis.push(`<div class="kpi navy"><div class="kpi-ic"><span class="ms">groups</span></div><div><div class="kpi-val">${d.pacientesActivos || 0}</div><div class="kpi-lbl">Pacientes activos</div><div class="kpi-sub">+${d.pacientesNuevosMes || 0} este mes</div></div></div>`);

    $('#view').innerHTML = `
        <div class="grid g-kpi" style="margin-bottom:18px">${kpis.join('')}</div>
        <div class="grid g-2" style="margin-bottom:18px">
          ${esAdmin() && (puede('Consulta') || puede('Gastos')) ? `<div class="card"><div class="card-hd"><h3><span class="ms">monitoring</span>Ingresos vs Egresos (6 meses)</h3></div><div class="chart-box"><canvas id="chFin"></canvas></div></div>` : ''}
          ${puede('Agenda') ? `<div class="card"><div class="card-hd"><h3><span class="ms">date_range</span>Citas de la semana</h3></div><div class="chart-box"><canvas id="chCit"></canvas></div></div>` : ''}
        </div>
        <div class="grid g-2">
          ${puede('Agenda') ? `<div class="card"><div class="card-hd"><h3><span class="ms">schedule</span>Próximas citas</h3><button class="btn btn-sm btn-soft" onclick="irA('agenda')">Ver agenda</button></div>${tabla([
      { t: 'Fecha', k: 'Fecha' }, { t: 'Hora', html: (r) => `${esc(r.Hora_Inicio)}–${esc(r.Hora_Fin)}` },
      { t: 'Paciente', k: 'Paciente' }, { t: 'Estatus', html: (r) => badge(r.Estatus) }
    ], d.proximas || [], 'Sin citas próximas.')}</div>` : ''}
          ${puede('Cotizaciones') ? `<div class="card"><div class="card-hd"><h3><span class="ms">request_quote</span>Cotizaciones recientes</h3><button class="btn btn-sm btn-soft" onclick="irA('cotizaciones')">Ir a cotizador</button></div>${tabla([
      { t: 'Folio', k: 'Folio' }, { t: 'Paciente', k: 'Paciente' },
      { t: 'Total', cls: 'num', html: (r) => money(r.Total) }, { t: 'Estatus', html: (r) => badge(r.Estatus) }
    ], d.cotRecientes || [], 'Sin cotizaciones.')}</div>` : ''}
        </div>
        ${(d.alertasMateriales && d.alertasMateriales.length) ? `<div class="card" style="margin-top:16px"><div class="card-hd"><h3><span class="ms">warning</span>Materiales con costo desactualizado</h3></div>${tabla([
      { t: 'ID', k: 'ID_Material' }, { t: 'Material', k: 'Descripcion' }, { t: 'Último costo', cls: 'num', html: (r) => money(r.Costo_Unitario) }, { t: 'Fecha', k: 'Fecha_Ultimo_Costo' }
    ], d.alertasMateriales)}</div>` : ''}
      `;

    if (esAdmin() && (puede('Consulta') || puede('Gastos'))) {
      const ds = [];
      if (puede('Consulta')) ds.push({ label: 'Ingresos', data: d.ingresosSerie || [], backgroundColor: '#292B35', borderRadius: 6 });
      if (puede('Gastos')) ds.push({ label: 'Gastos', data: d.gastosSerie || [], backgroundColor: '#B58B73', borderRadius: 6 });
      chart('chFin', { type: 'bar', data: { labels: d.meses, datasets: ds }, options: { responsive: true, maintainAspectRatio: false } });
    }
    if (puede('Agenda')) {
      chart('chCit', { type: 'line', data: { labels: (d.semana || []).map((x) => x.slice(5)), datasets: [{ label: 'Citas', data: d.citasSemana || [], borderColor: '#B58B73', backgroundColor: 'rgba(181,139,115,.18)', fill: true, tension: .35 }] }, options: { responsive: true, maintainAspectRatio: false } });
    }
  } catch (e) { toast(e.message, 'err'); }
};

/* ==================== EXPEDIENTE ==================== */
VISTAS.expediente = async () => {
  const rows = await rpc('apiListar', S.token, 'Pacientes', {});
  const render = (q = '') => {
    const f = rows.filter((r) => `${r.ID_Paciente} ${r.Nombre} ${r.Apellidos} ${r.Telefono}`.toLowerCase().includes(q.toLowerCase()));
    $('#expTbl').innerHTML = tabla([
      { t: 'ID', k: 'ID_Paciente' },
      { t: 'Foto', html: (r) => { let f = ''; try { f = JSON.parse(r.Cuestionario_Medico || '{}').foto || ''; } catch (e) { } return f ? `<img src="${f}" onclick="verFotoPac('${r.ID_Paciente}')" style="width:34px;height:34px;border-radius:50%;object-fit:cover;cursor:pointer;border:1.5px solid var(--cobre)">` : '<div class="av" style="width:34px;height:34px;font-size:12px;background:var(--arena);color:var(--navy)">' + esc((r.Nombre || 'P').charAt(0)) + '</div>'; } },
      { t: 'Paciente', html: (r) => `<b>${esc(r.Nombre)} ${esc(r.Apellidos)}</b>` },
      { t: 'Celular', k: 'Celular' },
      { t: 'Estatus', html: (r) => puede('Expediente', 2)
        ? `<button class="bdg-btn" title="Cambiar estatus" onclick="modalEstatusPac('${r.ID_Paciente}','${r.Estatus}')">${badge(r.Estatus)}<span class="ms">expand_more</span></button>`
        : badge(r.Estatus) },
      { t: 'Acciones', cls: 'acts', html: (r) => {
        const comp = !r.Cuestionario_Medico || r.Cuestionario_Medico === '{}' ? `<button class="btn btn-sm btn-primary" onclick="modalPaciente('${r.ID_Paciente}')">Completar expediente</button>` : '';
        return comp + `<button class="btn btn-sm btn-soft" onclick="verPdfExpediente('${r.ID_Paciente}')">Ver</button><button class="btn btn-sm btn-cobre" onclick="pdfExpediente('${r.ID_Paciente}')">PDF</button>`;
      } }
    ], f);
  };
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><div class="search-box"><span class="ms">search</span><input id="qPac" placeholder="Buscar paciente…"></div></div>
        <div class="tb-right">
          ${puede('Expediente', 3) ? `<button class="btn btn-ghost" id="btnExpPac"><span class="ms">download</span>Exportar</button>` : ''}
          ${puede('Expediente', 2) ? `<button class="btn btn-soft" onclick="modalCargaPacientes()"><span class="ms">upload_file</span>Carga masiva</button>` : ''}
        ${puede('Expediente', 2) ? `<button class="btn btn-primary" onclick="modalPaciente()"><span class="ms">person_add</span>Nuevo paciente</button>` : ''}
        </div>
      </div>
      <div class="card" id="expTbl"></div>`;
  $('#qPac').oninput = (e) => render(e.target.value);
  if ($('#btnExpPac')) $('#btnExpPac').onclick = () => exportarCSV('Pacientes', ['ID_Paciente', 'Nombre', 'Apellidos', 'Telefono', 'Correo', 'Estatus'], rows);
  render();
  window._pacs = rows;
};

window.modalEstatusPac = (id, actual) => {
  const opts = ['Activo', 'Recurrente', 'Inactivo'];
  abrirModal(`Estatus · ${id}`, `<div class="est-list">${opts.map((e) =>
    `<button class="est-opt ${e === actual ? 'act' : ''}" onclick="cambiarEstatusPac('${id}','${e}')"><span><b>${e}</b></span></button>`
  ).join('')}</div>`);
};
window.cambiarEstatusPac = async (id, estatus) => {
  busy(true);
  try { await rpc('apiGuardar', S.token, 'Pacientes', { ID_Paciente: id, Estatus: estatus }); cerrarModal(); toast(`Estatus → ${estatus}`); VISTAS.expediente(); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.verFotoPac = (id) => {
  const p = (window._pacs || []).find((x) => x.ID_Paciente === id); if (!p) return;
  let f = ''; try { f = JSON.parse(p.Cuestionario_Medico || '{}').foto || ''; } catch (e) { }
  if (f) abrirModal(`${p.Nombre} ${p.Apellidos}`, `<div style="text-align:center"><img src="${f}" style="max-width:100%;max-height:70vh;border-radius:14px"></div>`);
};

window.modalCargaPacientes = () => {
  abrirModal('Carga masiva de pacientes (Excel / CSV)', `
    <form id="fMasPac">
      <p style="margin-top:0;font-size:12.5px;color:var(--salvia)">Copia las filas desde <b>Excel</b> y pégalas abajo (o sube un archivo <code>.csv</code>). La historia clínica quedará pendiente.<br>
      <b>Orden de columnas:</b> Nombre | Apellidos | Fecha Nac. (AAAA-MM-DD) | Sexo | Teléfono | Celular | Correo | Domicilio | Ocupación | Seguro | Contacto Emerg. | Parentesco</p>
      <label class="fld"><span>Subir archivo .csv (opcional)</span><input type="file" id="masCsv" accept=".csv,.txt"></label>
      <label class="fld"><span>Pegar datos desde Excel *</span><textarea id="masTxt" rows="7" placeholder="Juan&#9;Pérez&#9;1990-05-12&#9;Masculino&#9;5512345678"></textarea></label>
      <button class="btn btn-primary btn-block" type="submit">Importar pacientes</button>
    </form>`, '', true);
  $('#masCsv').onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader(); r.onload = () => { $('#masTxt').value = r.result; }; r.readAsText(f);
  };
  $('#fMasPac').onsubmit = async (e) => {
    e.preventDefault();
    const raw = $('#masTxt').value.trim(); if (!raw) return toast('Pega o sube al menos una fila.', 'err');
    const filas = raw.split(/\r?\n/).filter(Boolean).map((l) => l.includes('\t') ? l.split('\t') : l.split(','));
    busy(true);
    try {
      const res = await rpc('apiCargaMasivaPacientes', S.token, filas);
      cerrarModal(); toast(`Importados: ${res.agregados} · Omitidos: ${res.omitidos}`); VISTAS.expediente();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

/* ==================== NOTAS DE EVOLUCIÓN ==================== */
VISTAS.notas = async () => {
  const pacs = await rpc('apiListar', S.token, 'Pacientes', {});
  const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const filaVacia = `<tr><th style="width:14%">Fecha</th><th colspan="2" style="width:22%">Signos</th><th style="width:36%">Procedimiento</th><th style="width:12%">Pago</th><th style="width:16%">Firma</th></tr>
    <tr><td rowspan="3"></td><td style="width:8%">SpO2</td><td style="width:14%"></td><td rowspan="3"></td><td rowspan="3"></td><td rowspan="3"></td></tr>
    <tr><td>T/A</td><td></td></tr><tr><td>Temp.</td><td></td></tr>`;
  let bloques = ''; for (let i = 0; i < 8; i++) bloques += filaVacia;

  $('#view').innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <label class="fld" style="margin:0"><span>Buscar paciente</span>
        <div class="ac-wrap">
          <input id="notPacTxt" placeholder="Escribe nombre, teléfono o ID…" autocomplete="off">
          <div class="ac-list" id="notPacList"></div>
        </div>
      </label>
    </div>
    <div id="notPreview"></div>`;

  const mostrar = (p) => {
    $('#notPreview').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><h3 style="margin:0">Vista previa · ${esc(p.Nombre)} ${esc(p.Apellidos)}</h3></div>
        <div class="tb-right"><button class="btn btn-primary" onclick="pdfNotas('${p.ID_Paciente}')"><span class="ms">print</span>Imprimir PDF</button></div>
      </div>
      <div class="card">
        <div style="background:#f4f9fa;border:1px solid #d5e6eb;padding:10px 14px;border-radius:8px;margin-bottom:12px;font-size:13px">
          <b>Paciente:</b> ${esc(p.Nombre)} ${esc(p.Apellidos)} (${esc(p.ID_Paciente)}) &nbsp;·&nbsp; <b>Edad:</b> ${esc(p.Edad || '—')} &nbsp;·&nbsp; <b>Tel:</b> ${esc(p.Telefono || p.Celular || '—')}
        </div>
        <div class="tbl-wrap"><table class="tbl" style="border:1px solid #292B35">${bloques}</table></div>
      </div>`;
  };

  const renderList = (q = '') => {
    const nq = normTxt(q.trim());
    const hits = pacs.filter((p) => !nq || normTxt(`${p.Nombre} ${p.Apellidos} ${p.Telefono || ''} ${p.ID_Paciente}`).includes(nq)).slice(0, 20);
    $('#notPacList').innerHTML = hits.length
      ? hits.map((p, i) => `<div class="ac-item" data-i="${i}"><span><b>${esc(p.Nombre)} ${esc(p.Apellidos)}</b></span><small>${esc(p.Telefono || p.ID_Paciente)}</small></div>`).join('')
      : '<div class="ac-item" style="color:var(--salvia);cursor:default">Sin coincidencias</div>';
    $$('.ac-item[data-i]', $('#notPacList')).forEach((el) => {
      el.onmousedown = () => {
        const p = hits[Number(el.dataset.i)];
        $('#notPacTxt').value = `${p.Nombre} ${p.Apellidos}`;
        $('#notPacList').classList.remove('open');
        mostrar(p);
      };
    });
  };
  $('#notPacTxt').onfocus = () => { renderList($('#notPacTxt').value); $('#notPacList').classList.add('open'); };
  $('#notPacTxt').oninput = (e) => { renderList(e.target.value); $('#notPacList').classList.add('open'); };
  $('#notPacTxt').onblur = () => setTimeout(() => $('#notPacList') && $('#notPacList').classList.remove('open'), 150);
};

window.pdfNotas = async (id) => {
  busy(true);
  try { descargarBase64(await rpc('apiGenerarPdfNotas', S.token, id)); toast('PDF de Notas generado'); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

const PREG_MED = [
  '¿Tiene dificultad para masticar?', '¿Tiene sangrado de encías?', '¿Padece vómitos?', '¿Padece gastritis?',
  '¿Padece colitis?', '¿Tiene diarrea frecuente?', '¿Tiene problemas para respirar?', '¿Gripa 2 o más veces por año?',
  '¿Padece asma?', '¿Sangrado nasal sin causa?', '¿Tos con sangre?', '¿Tiene problemas de corazón?',
  '¿Tiene presión alta o baja?', '¿Ha sufrido infartos?', '¿Se cansa fácilmente?', '¿Tiene dolor en los huesos?',
  '¿Tiene dolor en los músculos?', '¿Aparecen granos o manchas en la piel?', '¿Tiene dolor o sangrado al orinar?',
  '¿Tiene problemas de riñón?', '¿Enfermedades de transmisión sexual?', '¿VIH o SIDA?',
  '¿Aparecen moretones fácilmente?', '¿Sangrado excesivo en las heridas?', '¿Problemas en la cicatrización?',
  '¿Problemas de hígado o hepatitis?', '¿Problema de tiroides?', '¿Sufre de diabetes?', '¿Padece cáncer?',
  '¿Sufre de migraña?', '¿Padece algún síndrome?', '¿Padece insomnio?', '¿Sufre convulsiones o ataques?',
  '¿Está bajo control médico?', '¿Ha tenido operaciones?', '¿Alérgico a medicamentos?', '¿Alérgico a sustancias?',
  '¿Transfusiones de sangre?', '¿Fuma?', '¿Toma alcohol con frecuencia?', '¿Consume drogas?'
];
const PREG_DEN = [
  'Rechina los dientes', 'Ha tenido ortodoncia', 'Ha tenido anestesia sin complicaciones', 'Presenta sensibilidad'
];

window.modalPaciente = (id) => {
  const p = (window._pacs || []).find((x) => x.ID_Paciente === id) || {};
  let cm = {};
  try { if (p.Cuestionario_Medico) cm = JSON.parse(p.Cuestionario_Medico); } catch (e) { }
  const radioSiNo = (name, val) => `
      <label style="display:inline-flex;align-items:center;gap:4px;margin-right:10px;cursor:pointer"><input type="radio" name="${name}" value="SI" ${val === 'SI' ? 'checked' : ''}> SI</label>
      <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="${name}" value="NO" ${val === 'NO' ? 'checked' : ''}> NO</label>`;

  abrirModal(id ? 'Editar paciente' : 'Nuevo paciente', `
      <form id="fPac" class="grid g-2">
        <div style="grid-column:1/-1;display:flex;align-items:center;gap:14px;background:var(--hueso);padding:10px 14px;border-radius:12px">
          <img id="pFotoPrev" src="${cm.foto || ''}" class="${cm.foto ? '' : 'hidden'}" style="width:60px;height:60px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">
          <div style="flex:1">
            <b style="font-size:13px;display:block;margin-bottom:4px">Foto del paciente</b>
            <label class="btn btn-sm btn-soft" style="cursor:pointer"><span class="ms">photo_camera</span>Tomar / Subir foto<input type="file" id="pFotoInp" accept="image/*" capture="user" class="hidden"></label>
          </div>
        </div>
        <label class="fld"><span>Nombre *</span><input name="Nombre" value="${esc(p.Nombre)}" required></label>
        <label class="fld"><span>Apellidos *</span><input name="Apellidos" value="${esc(p.Apellidos)}" required></label>
        <label class="fld"><span>Fecha</span><input type="date" name="Fecha_Registro" value="${esc(p.Fecha_Registro || hoy())}"></label>
        <label class="fld"><span>Sexo</span><select name="Sexo"><option value="">—</option><option ${p.Sexo === 'Femenino' ? 'selected' : ''}>Femenino</option><option ${p.Sexo === 'Masculino' ? 'selected' : ''}>Masculino</option></select></label>
        <label class="fld"><span>Fecha de nacimiento</span><input type="date" name="Fecha_Nacimiento" id="pNac" value="${esc(p.Fecha_Nacimiento)}"></label>
        <label class="fld"><span>Edad</span><input type="number" min="0" max="120" name="Edad" id="pEdad" value="${esc(p.Edad)}"></label>
        <label class="fld"><span>Ocupación</span><input name="Ocupacion" value="${esc(p.Ocupacion)}"></label>
        <label class="fld"><span>Seguro Médico</span><input name="Seguro_Medico" value="${esc(p.Seguro_Medico)}"></label>
        <label class="fld" style="grid-column:1/-1"><span>Domicilio</span><input name="Domicilio" value="${esc(p.Domicilio)}"></label>
        <label class="fld"><span>Celular</span><input name="Celular" value="${esc(p.Celular)}"></label>
        <label class="fld"><span>Número de contacto</span><input name="Telefono" value="${esc(p.Telefono)}"></label>
        <label class="fld"><span>Contacto de Emergencia</span><input name="Contacto_Emergencia" value="${esc(p.Contacto_Emergencia)}"></label>
        <label class="fld"><span>Parentesco</span><input name="Contacto_Parentesco" value="${esc(p.Contacto_Parentesco)}"></label>

        <details style="grid-column:1/-1;background:var(--hueso);border:1.5px solid var(--arena);border-radius:12px;padding:12px" open>
          <summary style="cursor:pointer;font-weight:700;color:var(--navy);font-size:14px">Historia Clínica · Cuestionario Médico</summary>
          <p style="font-size:12px;color:var(--salvia);margin:8px 0">Marque la respuesta que corresponda con su padecimiento actual:</p>
          <div style="display:grid;gap:6px;max-height:260px;overflow-y:auto;padding-right:6px;margin-bottom:12px">
            ${PREG_MED.map((q, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:#fff;border-radius:8px;font-size:12.5px"><span>${esc(q)}</span><span style="white-space:nowrap">${radioSiNo('pm_' + i, cm['pm_' + i])}</span></div>`).join('')}
          </div>
          <div class="grid g-2">
            <label class="fld" style="grid-column:1/-1"><span>¿Alguna condición médica no descrita?</span><input name="cm_cond" value="${esc(cm.cond || '')}"></label>
            <label class="fld" style="grid-column:1/-1"><span>Medicamentos que toma actualmente</span><input name="cm_meds" value="${esc(cm.meds || '')}"></label>
            <label class="fld"><span>MUJERES: ¿Se encuentra embarazada?</span><select name="cm_emb"><option value="">—</option><option ${cm.emb === 'SI' ? 'selected' : ''}>SI</option><option ${cm.emb === 'NO' ? 'selected' : ''}>NO</option></select></label>
            <label class="fld"><span>Meses</span><input name="cm_meses" value="${esc(cm.meses || '')}"></label>
            <label class="fld" style="grid-column:1/-1"><span>Motivo de la consulta</span><input name="cm_motivo" value="${esc(cm.motivo || '')}"></label>
            <label class="fld"><span>Último tratamiento dental</span><input name="cm_ult" value="${esc(cm.ult || '')}"></label>
            <label class="fld"><span>Fecha último tratamiento</span><input type="date" name="cm_ult_f" value="${esc(cm.ult_f || '')}" placeholder="Texto o fecha"></label>
            <label class="fld" style="grid-column:1/-1"><span>Frecuencia del cepillado</span><select name="cm_cep"><option value="">—</option><option ${cm.cep === 'Tres veces al día' ? 'selected' : ''}>Tres veces al día</option><option ${cm.cep === 'Dos veces al día' ? 'selected' : ''}>Dos veces al día</option><option ${cm.cep === 'Una vez al día' ? 'selected' : ''}>Una vez al día</option></select></label>
          </div>
          <div style="display:grid;gap:6px;margin-top:6px">
            ${PREG_DEN.map((q, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:#fff;border-radius:8px;font-size:12.5px"><span>${esc(q)}</span><span style="white-space:nowrap">${radioSiNo('pd_' + i, cm['pd_' + i])}</span></div>`).join('')}
          </div>
        </details>

        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
          <button class="btn btn-soft" type="button" id="pSoloGuardar">Guardar (dejar historia pendiente)</button>
          <button class="btn btn-primary" type="submit">Guardar y continuar</button>
        </div>
      </form>`, '', true);

  let fotoB64 = cm.foto || '';
  $('#pFotoInp').onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = 180; cv.height = 180;
      const ctx = cv.getContext('2d'), s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 180, 180);
      fotoB64 = cv.toDataURL('image/jpeg', 0.72);
      $('#pFotoPrev').src = fotoB64; $('#pFotoPrev').classList.remove('hidden');
    };
    img.src = URL.createObjectURL(f);
  };

  $('#pNac').onchange = (e) => {
    const v = e.target.value; if (!v) return;
    const nac = new Date(v), h = new Date();
    let edad = h.getFullYear() - nac.getFullYear();
    if (h.getMonth() < nac.getMonth() || (h.getMonth() === nac.getMonth() && h.getDate() < nac.getDate())) edad--;
    if (edad >= 0) $('#pEdad').value = edad;
  };

  const guardarPac = async (irAConsentimiento) => {
    if (!$('#fPac').reportValidity()) return;
    busy(true);
    try {
      const raw = Object.fromEntries(new FormData($('#fPac')));
      const quest = {
        foto: fotoB64, cond: raw.cm_cond || '', meds: raw.cm_meds || '', emb: raw.cm_emb || '', meses: raw.cm_meses || '',
        motivo: raw.cm_motivo || '', ult: raw.cm_ult || '', ult_f: raw.cm_ult_f || '', cep: raw.cm_cep || ''
      };
      PREG_MED.forEach((_, i) => { if (raw['pm_' + i]) quest['pm_' + i] = raw['pm_' + i]; delete raw['pm_' + i]; });
      PREG_DEN.forEach((_, i) => { if (raw['pd_' + i]) quest['pd_' + i] = raw['pd_' + i]; delete raw['pd_' + i]; });
      ['cm_cond', 'cm_meds', 'cm_emb', 'cm_meses', 'cm_motivo', 'cm_ult', 'cm_ult_f', 'cm_cep'].forEach((k) => delete raw[k]);
      raw.Cuestionario_Medico = irAConsentimiento ? JSON.stringify(quest) : '';
      if (id) raw.ID_Paciente = id;
      const saved = await rpc('apiGuardar', S.token, 'Pacientes', raw);
      toast('Paciente guardado');
      if (irAConsentimiento) modalConsentimiento(saved, quest);
      else { cerrarModal(); VISTAS.expediente(); }
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
  $('#pSoloGuardar').onclick = () => guardarPac(false);
  $('#fPac').onsubmit = (e) => { e.preventDefault(); guardarPac(true); };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalConsentimiento = (p, quest = {}) => {
  const nombre = `${p.Nombre || ''} ${p.Apellidos || ''}`.trim();
  abrirModal('Consentimiento Informado', `
      <form id="fCons" style="font-size:13px;line-height:1.55">
        <div style="background:var(--hueso);padding:14px;border-radius:12px;max-height:240px;overflow-y:auto;margin-bottom:12px;border:1px solid var(--arena)">
          <p style="margin-top:0">Declaro que se me ha informado, de manera clara y completa, la alteración o enfermedad bucal que padezco, así como los tratamientos que pudieran realizarse para su atención, seleccionando los propuestos facultativos en su plan de tratamiento.</p>
          <p>Se me ha prevenido de las consecuencias de no seguir dicho tratamiento y se me ha explicado de manera clara todas sus ventajas y desventajas.</p>
          <p>Hago constar que estoy en conocimiento que durante el tratamiento se pueden presentar complicaciones y/o molestias y/o riesgos posibles. Para lo cual puede ser necesario modificar, quitar o agregar procedimientos, debido a que, al trabajar con los dientes y sus estructuras contiguas, se pueden encontrar anomalías que no se encontraron al momento del examen. Autorizo al odontólogo a realizar los cambios o agregados necesarios.</p>
          <p>Se me ha explicado que para mejorar mi padecimiento buco-dental es necesario el uso de anestésicos locales, antibióticos, analgésicos y cualquier otro medicamento que el tratamiento requiera.</p>
          <p>Así mismo estoy en pleno conocimiento de que tengo la libertad de retirar mi consentimiento en cualquier momento que lo juzgue conveniente.</p>
          <p style="margin-bottom:0">Por mi parte garantizo que la información vertida en los interrogatorios es de toda mi veracidad y bajo mis plenas facultades. Estando conforme con la información que se me ha dado, doy mi consentimiento que se realicen los tratamientos indicados, firmando para ello de manera libre y voluntaria.</p>
        </div>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="ciFoto" ${quest.ci_foto ? 'checked' : ''} style="margin-top:3px">
          <span>Doy mi consentimiento para que se me tomen fotografías, videos o cualquier otro medio de registro o reproducción de imágenes. Por la presente, autorizo el uso con fines didácticos o educativos.</span>
        </label>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;cursor:pointer">
          <input type="checkbox" id="ciWa" ${quest.ci_wa ? 'checked' : ''} style="margin-top:3px">
          <span>Doy mi consentimiento a StarDental a comunicarse conmigo mediante llamada telefónica o mensajes de WhatsApp para el seguimiento de mi tratamiento y recordatorios de cita.</span>
        </label>
        <div class="grid g-2">
          <label class="fld"><span>Nombre del paciente</span><input value="${esc(nombre)}" readonly></label>
          <label class="fld"><span>Fecha</span><input type="date" id="ciFecha" value="${hoy()}" required></label>
        </div>
        <div class="fld">
          <span style="display:flex;justify-content:space-between;align-items:center">Firma del paciente <button type="button" class="btn btn-sm btn-ghost" id="ciLimpiar">Limpiar firma</button></span>
          <canvas id="ciFirma" width="360" height="90" style="width:100%;height:110px;border:1.5px solid var(--arena);border-radius:10px;background:#fff;touch-action:none"></canvas>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn btn-ghost" onclick="cerrarModal();VISTAS.expediente()">Omitir</button>
          <button type="submit" class="btn btn-primary">Guardar Consentimiento</button>
        </div>
      </form>`, '', true);

  const cv = $('#ciFirma'), ctx = cv.getContext('2d');
  ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = '#292B35';
  let dibujando = false, firmo = false;
  const pos = (e) => {
    const r = cv.getBoundingClientRect(), t = e.touches ? e.touches[0] : e;
    return { x: (t.clientX - r.left) * (cv.width / r.width), y: (t.clientY - r.top) * (cv.height / r.height) };
  };
  const ini = (e) => { dibujando = true; firmo = true; const pt = pos(e); ctx.beginPath(); ctx.moveTo(pt.x, pt.y); };
  const mov = (e) => { if (!dibujando) return; e.preventDefault(); const pt = pos(e); ctx.lineTo(pt.x, pt.y); ctx.stroke(); };
  const fin = () => { dibujando = false; };
  cv.onmousedown = ini; cv.onmousemove = mov; window.addEventListener('mouseup', fin);
  cv.ontouchstart = ini; cv.ontouchmove = mov; cv.ontouchend = fin;
  $('#ciLimpiar').onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); firmo = false; };

  $('#fCons').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      quest.ci_foto = $('#ciFoto').checked;
      quest.ci_wa = $('#ciWa').checked;
      quest.ci_fecha = $('#ciFecha').value;
      if (firmo) quest.ci_firma = cv.toDataURL('image/png');
      await rpc('apiGuardar', S.token, 'Pacientes', { ID_Paciente: p.ID_Paciente, Cuestionario_Medico: JSON.stringify(quest) });
      toast('Consentimiento guardado');
      cerrarModal(); VISTAS.expediente();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.verPdfExpediente = async (id) => {
  busy(true);
  try {
    const info = await rpc('apiGenerarPdfExpediente', S.token, id);
    const bin = atob(info.base64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([arr], { type: 'application/pdf' }));
    abrirModal(info.nombre, `<iframe src="${url}" style="width:100%;height:72vh;border:0;border-radius:10px"></iframe>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.pdfExpediente = async (id) => {
  busy(true);
  try { descargarBase64(await rpc('apiGenerarPdfExpediente', S.token, id)); toast('PDF del expediente generado'); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.verFicha = async (id) => {
  busy(true);
  try {
    const f = await rpc('apiFichaPaciente', S.token, id);
    const p = f.paciente;
    const ini = ((p.Nombre || 'P').charAt(0) + (p.Apellidos || '').charAt(0)).toUpperCase();
    let html = `<div class="card" style="background:var(--hueso);margin-bottom:16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        <div class="av" style="width:48px;height:48px;font-size:18px;background:var(--navy)">${esc(ini)}</div>
        <div style="flex:1;min-width:200px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <b style="font-size:16px;color:var(--navy)">${esc(p.Nombre)} ${esc(p.Apellidos)}</b>
            <span class="bdg navy">${esc(p.ID_Paciente)}</span>
            ${f.saldo ? `<span class="bdg err">Saldo: ${money(f.saldo)}</span>` : ''}
          </div>
          <div style="font-size:12.5px;color:var(--salvia);margin-top:4px">Tel: ${esc(p.Telefono || p.Celular || '—')} · Correo: ${esc(p.Correo || '—')}</div>
        </div>
      </div>`;
    if (f.clinico) {
      html += `<div class="card" style="margin-bottom:14px">
          <div class="card-hd"><h3><span class="ms">clinical_notes</span>Notas de Evolución</h3>${puede('Expediente', 2) ? `<button class="btn btn-sm btn-primary" onclick="modalAtencion('${id}')"><span class="ms">add</span>Nueva nota</button>` : ''}</div>` +
        tabla([{ t: 'Fecha', k: 'Fecha' }, { t: 'Motivo', k: 'Motivo_Consulta' }, { t: 'Diagnóstico', k: 'Diagnostico' }, { t: 'Tratamiento', k: 'Tratamiento_Realizado' }], f.historial || [], 'Sin notas registradas.') +
        `</div>`;
      html += `<div class="card">
          <div class="card-hd"><h3><span class="ms">attach_file</span>Adjuntos</h3>${puede('Expediente', 2) ? `<label class="btn btn-sm btn-soft" style="cursor:pointer"><span class="ms">upload_file</span>Subir archivo<input type="file" id="upAdj" class="hidden"></label>` : ''}</div>` +
        tabla([{ t: 'Fecha', k: 'Fecha' }, { t: 'Nombre', k: 'Nombre' }, { t: '', cls: 'acts', html: (a) => `<button class="btn btn-sm btn-cobre" onclick="verAdj('${a.ID_Adjunto}')"><span class="ms">download</span>Descargar</button>` }], f.adjuntos || [], 'Sin adjuntos.') +
        `</div>`;
    }
    abrirModal(`Ficha · ${p.Nombre} ${p.Apellidos}`, html, '', true);
    if ($('#upAdj')) $('#upAdj').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      busy(true);
      try {
        const info = await leerArchivo(file);
        info.idPaciente = id; info.tipo = 'Documento';
        await rpc('apiSubirAdjunto', S.token, info);
        toast('Archivo subido'); verFicha(id);
      } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
    };
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.verAdj = async (id) => {
  busy(true);
  try { descargarBase64(await rpc('apiVerAdjunto', S.token, id)); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalAtencion = (idPac) => {
  abrirModal('Registrar atención', `
      <form id="fAtn">
        <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
        <label class="fld"><span>Motivo de consulta *</span><input name="Motivo_Consulta" required></label>
        <label class="fld"><span>Diagnóstico</span><input name="Diagnostico"></label>
        <label class="fld"><span>Tratamiento realizado</span><textarea name="Tratamiento_Realizado" rows="2"></textarea></label>
        <label class="fld"><span>Pieza dental</span><input name="Pieza_Dental"></label>
        <label class="fld"><span>Indicaciones</span><textarea name="Indicaciones" rows="2"></textarea></label>
        <button class="btn btn-primary btn-block" type="submit">Guardar atención</button>
      </form>`);
  $('#fAtn').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const d = Object.fromEntries(new FormData(e.target));
      d.ID_Paciente = idPac;
      await rpc('apiGuardar', S.token, 'Historial_Clinico', d);
      toast('Atención registrada'); verFicha(idPac);
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

/* ==================== AGENDA ==================== */
VISTAS.agenda = async () => {
  const [citas, pacs, srvs, profs] = await Promise.all([
    rpc('apiListar', S.token, 'Citas', {}),
    rpc('apiListar', S.token, 'Pacientes', { soloActivos: true }),
    rpc('apiListar', S.token, 'Precios', { soloActivos: true }),
    rpc('apiProfesionales', S.token)
  ]);
  window._ag = { citas, pacs, srvs, profs };
  const render = () => {
    const f = $('#agFecha').value;
    const list = citas.filter((c) => !f || c.Fecha === f).sort((a, b) => (a.Fecha + a.Hora_Inicio).localeCompare(b.Fecha + b.Hora_Inicio));
    $('#agTbl').innerHTML = tabla([
      { t: 'Fecha', k: 'Fecha' }, { t: 'Horario', html: (r) => `${esc(r.Hora_Inicio)}–${esc(r.Hora_Fin)}` },
      { t: 'Paciente', k: 'Paciente' }, { t: 'Servicio', k: 'Servicio' }, { t: 'Profesional', k: 'Profesional' },
      { t: 'Estatus', html: (r) => badge(r.Estatus) },
      { t: '', cls: 'acts', html: (r) => puede('Agenda', 2) && r.Estatus !== 'Cancelada'
        ? `<button class="btn btn-sm btn-soft" onclick="modalReprogramar('${r.ID_Cita}')">Reprogramar</button><button class="btn btn-sm btn-danger" onclick="cancelarCita('${r.ID_Cita}')">Cancelar</button>` : '' }
    ], list, 'Sin citas para la fecha seleccionada.');
  };
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><input type="date" class="tb-date" id="agFecha" value="${hoy()}"><button class="btn btn-sm btn-ghost" onclick="$('#agFecha').value='';$('#agFecha').dispatchEvent(new Event('change'))">Ver todas</button></div>
        <div class="tb-right">
          <button class="btn btn-soft" onclick="activarNotifCitas()"><span class="ms">notifications_active</span>Alertas</button>
          <button class="btn btn-soft" onclick="modalRecordatorios()"><span class="ms">send</span>Recordatorios mañana</button>
          ${puede('Agenda', 2) ? `<button class="btn btn-primary" onclick="modalCita()"><span class="ms">add</span>Nueva cita</button>` : ''}
        </div>
      </div>
      <div class="card" id="agTbl"></div>`;
  $('#agFecha').onchange = render;
  render();
  verificarCitasProximas(citas);
};

window.activarNotifCitas = async () => {
  if (!('Notification' in window)) return toast('Tu navegador no soporta notificaciones.', 'err');
  const p = await Notification.requestPermission();
  if (p === 'granted') { toast('Alertas de citas activadas'); if (window._ag) verificarCitasProximas(window._ag.citas); }
  else toast('Permiso de notificaciones denegado.', 'err');
};

window.verificarCitasProximas = (citas) => {
  const h = hoy(), ahora = new Date();
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes();
  (citas || []).forEach((c) => {
    if (c.Fecha !== h || (c.Estatus !== 'Programada' && c.Estatus !== 'Confirmada')) return;
    const [hh, mm] = String(c.Hora_Inicio || '00:00').split(':').map(Number);
    const diff = (hh * 60 + mm) - minAhora;
    const key = 'sd_not_' + c.ID_Cita;
    if (diff >= 0 && diff <= 30 && !sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      const msg = `${c.Hora_Inicio} · ${c.Paciente}${c.Servicio ? ' (' + c.Servicio + ')' : ''}`;
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('STAR DENTAL · Cita próxima', { body: msg });
      } else {
        toast('Cita próxima: ' + msg);
      }
    }
  });
};

window.modalRecordatorios = () => {
  const { citas, pacs } = window._ag || { citas: [], pacs: [] };
  const man = new Date(); man.setDate(man.getDate() + 1);
  const fMan = man.toISOString().slice(0, 10);
  const list = citas.filter((c) => c.Fecha === fMan && (c.Estatus === 'Programada' || c.Estatus === 'Confirmada'));
  abrirModal(`Recordatorios para mañana (${fMan})`, tabla([
    { t: 'Hora', k: 'Hora_Inicio' }, { t: 'Paciente', k: 'Paciente' }, { t: 'Servicio', k: 'Servicio' },
    {
      t: '', cls: 'acts', html: (c) => {
        const p = pacs.find((x) => x.ID_Paciente === c.ID_Paciente) || {};
        const tel = String(p.Celular || p.Telefono || '').replace(/\D/g, '');
        const txt = encodeURIComponent(`Hola ${c.Paciente}, te recordamos tu cita en STAR DENTAL mañana ${fMan} a las ${c.Hora_Inicio}.`);
        return tel ? `<a class="btn btn-sm btn-cobre" target="_blank" href="https://wa.me/52${tel}?text=${txt}">WhatsApp</a>` : '<small style="color:var(--salvia)">Sin tel.</small>';
      }
    }
  ], list, 'Sin citas programadas para mañana.'), '', true);
};

window.modalCita = () => {
  const { pacs, srvs, profs } = window._ag;
  abrirModal('Nueva cita', `
      <form id="fCita" class="grid g-2">
        <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
        <label class="fld"><span>Profesional</span><select name="Profesional">${profs.map((p) => `<option>${esc(p)}</option>`).join('')}</select></label>
        <label class="fld"><span>Hora inicio *</span><input type="time" name="Hora_Inicio" value="09:00" required></label>
        <label class="fld"><span>Hora fin *</span><input type="time" name="Hora_Fin" value="09:30" required></label>
        <label class="fld" style="grid-column:1/-1"><span>Paciente *</span>
          <div class="ac-wrap">
            <input id="citPacTxt" placeholder="Escribe nombre, teléfono o ID…" autocomplete="off" required>
            <input type="hidden" name="ID_Paciente" id="citPac">
            <div class="ac-list" id="citPacList"></div>
          </div>
        </label>
        <label class="fld" style="grid-column:1/-1"><span>Servicio</span>
          <div class="ac-wrap">
            <input id="citSrvTxt" placeholder="Escribe nombre o categoría del servicio…" autocomplete="off">
            <input type="hidden" name="ID_Servicio" id="citSrv">
            <div class="ac-list" id="citSrvList"></div>
          </div>
        </label>
        <label class="fld" style="grid-column:1/-1"><span>Notas</span><input name="Notas"></label>
        <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Agendar cita</button></div>
      </form>`);

  const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const setupAc = (txtEl, hidEl, listEl, items, labelFn, subFn, onPick) => {
    const render = (q = '') => {
      const nq = normTxt(q.trim());
      const hits = items.filter((x) => !nq || normTxt(labelFn(x) + ' ' + subFn(x)).includes(nq)).slice(0, 20);
      listEl.innerHTML = hits.length
        ? hits.map((x, i) => `<div class="ac-item" data-i="${i}"><span><b>${esc(labelFn(x))}</b></span><small>${esc(subFn(x))}</small></div>`).join('')
        : '<div class="ac-item" style="color:var(--salvia);cursor:default">Sin coincidencias</div>';
      $$('.ac-item[data-i]', listEl).forEach((el) => {
        el.onmousedown = () => {
          const it = hits[Number(el.dataset.i)];
          txtEl.value = labelFn(it);
          listEl.classList.remove('open');
          onPick(it);
        };
      });
    };
    txtEl.onfocus = () => { render(txtEl.value); listEl.classList.add('open'); };
    txtEl.oninput = (e) => { hidEl.value = ''; render(e.target.value); listEl.classList.add('open'); };
    txtEl.onblur = () => setTimeout(() => listEl.classList.remove('open'), 150);
  };

  setupAc($('#citPacTxt'), $('#citPac'), $('#citPacList'), pacs,
    (p) => `${p.Nombre} ${p.Apellidos}`, (p) => p.Telefono || p.ID_Paciente,
    (p) => { $('#citPac').value = p.ID_Paciente; });

  setupAc($('#citSrvTxt'), $('#citSrv'), $('#citSrvList'), srvs,
    (s) => s.Descripcion, (s) => `${s.Categoria} · ${money(s.Precio_Base)}`,
    (s) => { $('#citSrv').value = s.ID_Servicio; });

  $('#fCita').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('#citPac').value) { toast('Selecciona un paciente de la lista.', 'err'); $('#citPacTxt').focus(); return; }
    busy(true);
    try {
      await rpc('apiGuardar', S.token, 'Citas', Object.fromEntries(new FormData(e.target)));
      cerrarModal(); toast('Cita agendada'); VISTAS.agenda();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalReprogramar = (id) => {
  const { citas, profs } = window._ag;
  const c = citas.find((x) => x.ID_Cita === id); if (!c) return;
  abrirModal(`Reprogramar · ${c.Paciente}`, `
    <form id="fRep" class="grid g-2">
      <label class="fld"><span>Nueva fecha *</span><input type="date" name="Fecha" value="${esc(c.Fecha)}" required></label>
      <label class="fld"><span>Profesional</span><select name="Profesional">${profs.map((p) => `<option ${p === c.Profesional ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <label class="fld"><span>Hora inicio *</span><input type="time" name="Hora_Inicio" value="${esc(c.Hora_Inicio)}" required></label>
      <label class="fld"><span>Hora fin *</span><input type="time" name="Hora_Fin" value="${esc(c.Hora_Fin)}" required></label>
      <label class="fld" style="grid-column:1/-1"><span>Notas</span><input name="Notas" value="${esc(c.Notas || '')}"></label>
      <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar cambios</button></div>
    </form>`);
  $('#fRep').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const d = Object.fromEntries(new FormData(e.target));
      d.ID_Cita = c.ID_Cita; d.ID_Paciente = c.ID_Paciente; d.ID_Servicio = c.ID_Servicio || '';
      await rpc('apiGuardar', S.token, 'Citas', d);
      cerrarModal(); toast('Cita reprogramada'); VISTAS.agenda();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.cancelarCita = (id) => {
  abrirModal('Cancelar cita', `
    <form id="fCan">
      <label class="fld"><span>Motivo de cancelación</span><textarea id="canMot" rows="3" placeholder="Escribe el motivo (opcional)…"></textarea></label>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" onclick="cerrarModal()">Volver</button>
        <button type="submit" class="btn btn-danger">Confirmar cancelación</button>
      </div>
    </form>`);
  $('#fCan').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try { await rpc('apiDesactivar', S.token, 'Citas', id, $('#canMot').value.trim()); cerrarModal(); toast('Cita cancelada'); VISTAS.agenda(); }
    catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

/* ==================== COTIZACIONES ==================== */
VISTAS.cotizaciones = async () => {
  const rows = await rpc('apiListar', S.token, 'Cotizaciones', {});
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><h3 style="margin:0">Cotizaciones emitidas</h3></div>
        <div class="tb-right">${puede('Cotizaciones', 2) ? `<button class="btn btn-primary" onclick="modalCotizacion()"><span class="ms">add</span>Nueva cotización</button>` : ''}</div>
      </div>
      <div class="card">${tabla([
    { t: 'Folio', k: 'Folio' }, { t: 'Fecha', k: 'Fecha' }, { t: 'Paciente', k: 'Paciente' },
    { t: 'Total', cls: 'num', html: (r) => `<b>${money(r.Total)}</b>` },
    {
      t: 'Estatus', html: (r) => puede('Cotizaciones', 2)
        ? `<button class="bdg-btn" title="Cambiar estatus" onclick="modalEstatusCot('${r.Folio}','${r.Estatus}')">${badge(r.Estatus)}<span class="ms">expand_more</span></button>`
        : badge(r.Estatus)
    },
    { t: '', cls: 'acts', html: (r) => `<button class="btn btn-sm btn-cobre" onclick="pdfCot('${r.Folio}')">PDF</button>` }
  ], rows.sort((a, b) => b.Folio.localeCompare(a.Folio)))}</div>`;
};

const ESTATUS_COT = [
  { v: 'Borrador', ic: 'edit_note', d: 'En preparación, aún no se entrega al paciente.' },
  { v: 'Enviada', ic: 'send', d: 'Ya se entregó o envió al paciente; esperando respuesta.' },
  { v: 'Aceptada', ic: 'task_alt', d: 'El paciente aprobó el tratamiento. Ya no se puede editar.' },
  { v: 'Rechazada', ic: 'cancel', d: 'El paciente no aceptó la cotización.' }
];

window.modalEstatusCot = (folio, actual) => {
  const vencida = actual === 'Vencida';
  abrirModal(`Estatus · ${folio}`, `
      <p style="margin-top:0;font-size:13px;color:var(--salvia)">Estatus actual: ${badge(actual)}</p>
      ${vencida ? `<p style="font-size:12.5px;color:var(--err)">Esta cotización superó su vigencia. Puedes marcarla como Rechazada o regresarla a Enviada/Borrador, pero no Aceptarla; para eso genera una nueva.</p>` : ''}
      <div class="est-list">
        ${ESTATUS_COT.map((e) => `
          <button class="est-opt ${e.v === actual ? 'act' : ''}" ${e.v === actual || (vencida && e.v === 'Aceptada') ? 'disabled' : ''} onclick="cambiarEstatusCot('${folio}','${e.v}')">
            <span class="ms">${e.ic}</span>
            <span><b>${e.v}</b><small>${e.d}</small></span>
          </button>`).join('')}
      </div>
      <p style="font-size:11.5px;color:var(--salvia);margin-bottom:0"><span class="ms" style="font-size:15px">info</span> "Vencida" se asigna automáticamente cuando una cotización en Borrador o Enviada pasa su vigencia.</p>`);
};

window.cambiarEstatusCot = async (folio, estatus) => {
  if (estatus === 'Aceptada' && !confirm('Al aceptarla ya no podrá editarse. ¿Continuar?')) return;
  busy(true);
  try {
    await rpc('apiCambiarEstatusCotizacion', S.token, folio, estatus);
    cerrarModal(); toast(`${folio} → ${estatus}`); VISTAS.cotizaciones();
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.pdfCot = async (folio) => {
  busy(true);
  try { descargarBase64(await rpc('apiGenerarPdfCotizacion', S.token, folio)); toast('PDF generado'); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalCotizacion = async () => {
  const [pacs, srvs, promos] = await Promise.all([
    rpc('apiListar', S.token, 'Pacientes', { soloActivos: true }),
    rpc('apiListar', S.token, 'Precios', { soloActivos: true }),
    rpc('apiListar', S.token, 'Promociones', { soloActivos: true })
  ]);
  const vigentes = promos.filter((p) => p.Vigente === 'Sí');
  abrirModal('Nueva cotización', `
      <form id="fCot">
        <div class="grid g-2">
          <label class="fld"><span>Paciente *</span>
            <div class="ac-wrap">
              <input id="cPacTxt" placeholder="Escribe nombre, teléfono o ID…" autocomplete="off" required>
              <input type="hidden" id="cPac">
              <div class="ac-list" id="cPacList"></div>
            </div>
          </label>
          <label class="fld"><span>Promoción</span><select id="cProm"><option value="">Sin promoción</option>${vigentes.map((p) => `<option value="${p.ID_Promocion}">${esc(p.Nombre)}</option>`).join('')}</select></label>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px">
          <select id="cSrv" class="tb-sel" style="flex:1">${srvs.map((s) => `<option value="${s.ID_Servicio}">${esc(s.Descripcion)} (${money(s.Precio_Base)})</option>`).join('')}</select>
          <input id="cCant" type="number" min="1" value="1" class="tb-sel" style="width:70px">
          <button type="button" class="btn btn-soft" id="cAdd">+ Agregar</button>
        </div>
        <div id="cItems" style="margin-bottom:12px"></div>
        <div style="text-align:right;font-size:18px;font-weight:700;margin-bottom:12px">Total estimado: <span id="cTot">$0.00</span></div>
        <button class="btn btn-primary btn-block" type="submit">GUARDAR COTIZACIÓN</button>
      </form>`, '', true);
  const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const renderPacList = (q = '') => {
    const nq = normTxt(q.trim());
    const hits = pacs.filter((p) => !nq || normTxt(`${p.Nombre} ${p.Apellidos} ${p.Telefono || ''} ${p.ID_Paciente}`).includes(nq)).slice(0, 20);
    $('#cPacList').innerHTML = hits.length
      ? hits.map((p) => `<div class="ac-item" data-id="${p.ID_Paciente}" data-nom="${esc(p.Nombre + ' ' + p.Apellidos)}"><span><b>${esc(p.Nombre)} ${esc(p.Apellidos)}</b></span><small>${esc(p.Telefono || p.ID_Paciente)}</small></div>`).join('')
      : '<div class="ac-item" style="color:var(--salvia);cursor:default">Sin coincidencias</div>';
    $$('.ac-item[data-id]', $('#cPacList')).forEach((el) => {
      el.onmousedown = () => {
        $('#cPac').value = el.dataset.id;
        $('#cPacTxt').value = el.dataset.nom;
        $('#cPacList').classList.remove('open');
      };
    });
  };
  $('#cPacTxt').onfocus = () => { renderPacList($('#cPacTxt').value); $('#cPacList').classList.add('open'); };
  $('#cPacTxt').oninput = (e) => { $('#cPac').value = ''; renderPacList(e.target.value); $('#cPacList').classList.add('open'); };
  $('#cPacTxt').onblur = () => setTimeout(() => $('#cPacList') && $('#cPacList').classList.remove('open'), 150);

  const items = [];
  const recalc = async () => {
    $('#cItems').innerHTML = tabla([
      { t: 'Servicio', k: 'Descripcion' }, { t: 'Cant.', k: 'Cantidad', cls: 'num' },
      { t: 'P. Unit', cls: 'num', html: (x) => money(x.Precio_Unitario) },
      { t: '', cls: 'acts', html: (x, i) => `<button type="button" class="btn btn-sm btn-danger" onclick="window._delCot(${items.indexOf(x)})">Quitar</button>` }
    ], items, 'Agrega servicios.');
    if (!items.length) { $('#cTot').textContent = '$0.00'; return; }
    try {
      const res = await rpc('apiCalcularCotizacion', S.token, items, $('#cProm').value);
      $('#cTot').textContent = money(res.Total);
    } catch (e) { }
  };
  window._delCot = (idx) => { items.splice(idx, 1); recalc(); };
  $('#cProm').onchange = recalc;
  $('#cAdd').onclick = () => {
    const s = srvs.find((x) => x.ID_Servicio === $('#cSrv').value);
    if (!s) return;
    items.push({ ID_Servicio: s.ID_Servicio, Descripcion: s.Descripcion, Cantidad: Number($('#cCant').value) || 1, Precio_Unitario: s.Precio_Base, Tasa_Impuesto: s.Tasa_Impuesto });
    recalc();
  };
  $('#fCot').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('#cPac').value) { toast('Selecciona un paciente de la lista.', 'err'); $('#cPacTxt').focus(); return; }
    busy(true);
    try {
      await rpc('apiGuardarCotizacion', S.token, { ID_Paciente: $('#cPac').value, ID_Promocion: $('#cProm').value }, items);
      cerrarModal(); toast('Cotización guardada'); VISTAS.cotizaciones();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

/* ==================== CONSULTA ==================== */
VISTAS.consulta = async () => {
  const [rows, corte, pacs, srvs] = await Promise.all([
    rpc('apiListar', S.token, 'Consultas', {}),
    rpc('apiCorteDiario', S.token, hoy()),
    rpc('apiListar', S.token, 'Pacientes', { soloActivos: true }),
    rpc('apiListar', S.token, 'Precios', { soloActivos: true })
  ]);
  window._con = { pacs, srvs, rows };
  const activas = rows.filter((r) => r.Estatus !== 'Cancelado');
  const pendientes = activas.filter((r) => r.Estatus_Pago === 'Pendiente');
  const parciales = activas.filter((r) => r.Estatus_Pago === 'Parcial');
  const sumSaldo = (arr) => arr.reduce((a, r) => a + (Number(r.Saldo_Pendiente) || 0), 0);

  $('#view').innerHTML = `
      <div class="grid g-kpi" style="margin-bottom:16px">
        <div class="kpi ok"><div class="kpi-ic"><span class="ms">today</span></div><div><div class="kpi-val">${money(corte.total)}</div><div class="kpi-lbl">Corte de hoy (${corte.atenciones} atenciones)</div></div></div>
        <div class="kpi"><div class="kpi-ic"><span class="ms">schedule</span></div><div><div class="kpi-val">${pendientes.length}</div><div class="kpi-lbl">Pendientes (${money(sumSaldo(pendientes))})</div></div></div>
        <div class="kpi salvia"><div class="kpi-ic"><span class="ms">account_balance_wallet</span></div><div><div class="kpi-val">${parciales.length}</div><div class="kpi-lbl">Parciales / Anticipos (${money(sumSaldo(parciales))})</div></div></div>
      </div>
      <div class="toolbar"><div class="tb-left"></div><div class="tb-right">${puede('Consulta', 2) ? `<button class="btn btn-primary" onclick="modalConsulta()"><span class="ms">add</span>Registrar consulta</button>` : ''}</div></div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Consulta' }, { t: 'Fecha', k: 'Fecha' }, { t: 'Paciente', k: 'Paciente' },
    { t: 'Servicio', k: 'Servicio' }, { t: 'Cobrado', cls: 'num', html: (r) => money(r.Importe_Cobrado) },
    { t: 'Por cobrar', cls: 'num', html: (r) => Number(r.Saldo_Pendiente) > 0 ? `<b style="color:var(--err)">${money(r.Saldo_Pendiente)}</b>` : '—' },
    { t: 'Pago', html: (r) => badge(r.Estatus_Pago) },
    {
      t: '', cls: 'acts', html: (r) => puede('Consulta', 2) && (r.Estatus_Pago === 'Pendiente' || r.Estatus_Pago === 'Parcial')
        ? `<button class="btn btn-sm btn-cobre" onclick="modalCompletarPago('${r.ID_Consulta}')">Completar pago</button>` : ''
    }
  ], rows.sort((a, b) => b.ID_Consulta.localeCompare(a.ID_Consulta)))}</div>`;
};

window.modalCompletarPago = (id) => {
  const c = (window._con.rows || []).find((x) => x.ID_Consulta === id);
  if (!c) return;
  const saldo = Number(c.Saldo_Pendiente) || 0;
  abrirModal(`Completar pago · ${c.ID_Consulta}`, `
      <form id="fComp" class="grid g-2">
        <div class="card" style="grid-column:1/-1;background:var(--hueso);padding:12px">
          <b>${esc(c.Paciente)}</b> · ${esc(c.Servicio || 'Consulta')}<br>
          <small>Cobrado: <b>${money(c.Importe_Cobrado)}</b> · Saldo pendiente: <b style="color:var(--err)">${money(saldo)}</b></small>
        </div>
        <label class="fld"><span>Monto a abonar *</span><input type="number" step="0.01" min="0.01" max="${saldo > 0 ? saldo : ''}" id="cpMonto" value="${saldo}" required></label>
        <label class="fld"><span>Forma de pago</span><select id="cpForma"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta de débito</option><option>Tarjeta de crédito</option></select></label>
        <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Registrar pago</button></div>
      </form>`);
  $('#fComp').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const abono = Number($('#cpMonto').value) || 0;
      const nuevoCobrado = Math.round(((Number(c.Importe_Cobrado) || 0) + abono) * 100) / 100;
      const nuevoSaldo = Math.max(0, Math.round((saldo - abono) * 100) / 100);
      await rpc('apiGuardar', S.token, 'Consultas', {
        ID_Consulta: c.ID_Consulta,
        Importe_Cobrado: nuevoCobrado,
        Saldo_Pendiente: nuevoSaldo,
        Estatus_Pago: nuevoSaldo <= 0 ? 'Pagado' : 'Parcial',
        Forma_Pago: $('#cpForma').value
      });
      cerrarModal(); toast(nuevoSaldo <= 0 ? 'Pago liquidado' : 'Abono registrado'); VISTAS.consulta();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalConsulta = () => {
  const { pacs, srvs } = window._con;
  abrirModal('Registrar consulta', `
      <form id="fCon" class="grid g-2">
        <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
        <label class="fld"><span>Forma de pago</span><select name="Forma_Pago"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta de débito</option><option>Tarjeta de crédito</option></select></label>
        <label class="fld" style="grid-column:1/-1"><span>Paciente *</span>
          <div class="ac-wrap">
            <input name="Paciente" id="conPacTxt" placeholder="Escribe nombre, teléfono o ID (o paciente nuevo)…" autocomplete="off" required>
            <input type="hidden" name="ID_Paciente" id="conPac">
            <div class="ac-list" id="conPacList"></div>
          </div>
        </label>
        <label class="fld" style="grid-column:1/-1"><span>Servicio</span>
          <div class="ac-wrap">
            <input id="conSrvTxt" placeholder="Escribe nombre o categoría del servicio…" autocomplete="off">
            <input type="hidden" name="ID_Servicio" id="conSrv">
            <div class="ac-list" id="conSrvList"></div>
          </div>
        </label>
        <label class="fld"><span>Estatus pago</span><select name="Estatus_Pago" id="conEst"><option>Pagado</option><option>Parcial</option><option>Pendiente</option></select></label>
        <label class="fld"><span>Importe cobrado *</span><input type="number" step="0.01" min="0" name="Importe_Cobrado" id="conCob" required></label>
        <label class="fld hidden" id="conSalWrap" style="grid-column:1/-1"><span>Saldo pendiente *</span><input type="number" step="0.01" min="0" name="Saldo_Pendiente" id="conSal" value="0"></label>
        <label class="fld"><span>¿Requiere factura?</span><select name="Requiere_Factura" id="conFac"><option>No</option><option>Sí</option></select></label>
        <label class="fld hidden" id="conFacWrap"><span>Datos fiscales (RFC / Razón social / CFDI)</span><input name="Datos_Factura" placeholder="Ej. XAXX010101000 · G03"></label>
        <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar</button></div>
      </form>`);

  const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const setupAc = (txtEl, hidEl, listEl, items, labelFn, subFn, onPick) => {
    const render = (q = '') => {
      const nq = normTxt(q.trim());
      const hits = items.filter((x) => !nq || normTxt(labelFn(x) + ' ' + subFn(x)).includes(nq)).slice(0, 20);
      listEl.innerHTML = hits.length
        ? hits.map((x, i) => `<div class="ac-item" data-i="${i}"><span><b>${esc(labelFn(x))}</b></span><small>${esc(subFn(x))}</small></div>`).join('')
        : '<div class="ac-item" style="color:var(--salvia);cursor:default">Sin coincidencias</div>';
      $$('.ac-item[data-i]', listEl).forEach((el) => {
        el.onmousedown = () => {
          const it = hits[Number(el.dataset.i)];
          txtEl.value = labelFn(it);
          listEl.classList.remove('open');
          onPick(it);
        };
      });
    };
    txtEl.onfocus = () => { render(txtEl.value); listEl.classList.add('open'); };
    txtEl.oninput = (e) => { hidEl.value = ''; render(e.target.value); listEl.classList.add('open'); };
    txtEl.onblur = () => setTimeout(() => listEl.classList.remove('open'), 150);
  };

  let precioSrv = 0;
  const syncMontos = () => {
    const est = $('#conEst').value;
    $('#conSalWrap').classList.toggle('hidden', est === 'Pagado');
    if (est === 'Pagado') {
      if (precioSrv && !$('#conCob').value) $('#conCob').value = precioSrv;
      $('#conSal').value = 0;
    } else if (est === 'Pendiente') {
      $('#conCob').value = 0;
      if (precioSrv) $('#conSal').value = precioSrv;
    } else if (est === 'Parcial') {
      const cob = Number($('#conCob').value) || 0;
      if (precioSrv) $('#conSal').value = Math.max(0, Math.round((precioSrv - cob) * 100) / 100);
    }
  };
  $('#conEst').onchange = syncMontos;
  $('#conFac').onchange = () => $('#conFacWrap').classList.toggle('hidden', $('#conFac').value !== 'Sí');
  $('#conCob').oninput = () => {
    if ($('#conEst').value === 'Parcial' && precioSrv) {
      $('#conSal').value = Math.max(0, Math.round((precioSrv - (Number($('#conCob').value) || 0)) * 100) / 100);
    }
  };

  setupAc($('#conPacTxt'), $('#conPac'), $('#conPacList'), pacs,
    (p) => `${p.Nombre} ${p.Apellidos}`, (p) => p.Telefono || p.ID_Paciente,
    (p) => { $('#conPac').value = p.ID_Paciente; });

  setupAc($('#conSrvTxt'), $('#conSrv'), $('#conSrvList'), srvs,
    (s) => s.Descripcion, (s) => `${s.Categoria} · ${money(s.Precio_Base)}`,
    (s) => { $('#conSrv').value = s.ID_Servicio; precioSrv = Number(s.Precio_Base) || 0; $('#conCob').value = ''; syncMontos(); });

  $('#fCon').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('#conPacTxt').value.trim()) { toast('Captura el nombre del paciente.', 'err'); $('#conPacTxt').focus(); return; }
    busy(true);
    try {
      await rpc('apiGuardar', S.token, 'Consultas', Object.fromEntries(new FormData(e.target)));
      cerrarModal(); toast('Consulta registrada'); VISTAS.consulta();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

/* ==================== PRECIOS, PROMOCIONES, GASTOS, COSTOS ==================== */
VISTAS.precios = async () => {
  const rows = await rpc('apiListar', S.token, 'Precios', {});
  $('#view').innerHTML = `
      <div class="toolbar"><div class="tb-left"></div><div class="tb-right">${puede('Precios', 2) ? `<button class="btn btn-primary" onclick="modalPrecio()">+ Nuevo servicio</button>` : ''}</div></div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Servicio' }, { t: 'Categoría', k: 'Categoria' }, { t: 'Descripción', k: 'Descripcion' },
    { t: 'Precio', cls: 'num', html: (r) => money(r.Precio_Base) }, { t: 'Impuesto', html: (r) => `${r.Tasa_Impuesto || 0}%` },
    { t: 'Estatus', html: (r) => badge(r.Estatus) }
  ], rows)}</div>`;
};
window.modalPrecio = () => {
  abrirModal('Nuevo servicio', `<form id="fPr" class="grid g-2">
      <label class="fld"><span>Categoría *</span><input name="Categoria" required></label>
      <label class="fld"><span>Descripción *</span><input name="Descripcion" required></label>
      <label class="fld"><span>Precio base *</span><input type="number" step="0.01" name="Precio_Base" required></label>
      <label class="fld"><span>Tasa impuesto (%)</span><input type="number" step="0.01" name="Tasa_Impuesto" value="0"></label>
      <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar</button></div></form>`);
  $('#fPr').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try { await rpc('apiGuardar', S.token, 'Precios', Object.fromEntries(new FormData(e.target))); cerrarModal(); toast('Servicio guardado'); VISTAS.precios(); }
    catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

VISTAS.promociones = async () => {
  const rows = await rpc('apiListar', S.token, 'Promociones', {});
  window._promos = rows;
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><button class="btn btn-soft" onclick="ayudaPromociones()"><span class="ms">help</span>¿Cómo funcionan?</button></div>
        <div class="tb-right">${puede('Promociones', 2) ? `<button class="btn btn-primary" onclick="modalPromo()">+ Nueva promoción</button>` : ''}</div>
      </div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Promocion' }, { t: 'Nombre', k: 'Nombre' },
    { t: 'Tipo', k: 'Tipo' }, { t: 'Valor', k: 'Valor' }, { t: 'Vigencia', html: (r) => `${r.Fecha_Inicio} al ${r.Fecha_Fin}` },
    { t: 'Condiciones', k: 'Condiciones' },
    { t: 'Vigente', html: (r) => badge(r.Vigente === 'Sí' ? 'Activa' : 'Inactiva') },
    { t: '', cls: 'acts', html: (r) => puede('Promociones', 2) ? `<button class="btn btn-sm btn-ghost" onclick="modalPromo('${r.ID_Promocion}')">Editar</button>` : '' }
  ], rows)}</div>`;
};

window.ayudaPromociones = () => {
  abrirModal('Ayuda · Tipos de promoción', `
      <div style="font-size:13px;line-height:1.5;display:grid;gap:10px">
        <p style="margin:0;color:var(--salvia)">Ejemplo base: Limpieza $600 × 1 + Resina $800 × 2 = <b>$2,200</b>.</p>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>1. Porcentaje</b><br>Valor = % de descuento (0 a 100). Ej. Valor 10 descuenta $220.</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>2. Monto fijo</b><br>Valor = pesos a descontar del total. Ej. Valor 300 descuenta $300.</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>3. 2x1</b><br>Valor no se usa (deja 0). Por cada 2 unidades del mismo servicio, 1 es gratis.</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>4. Paquete</b><br>Valor = precio final del paquete. Ej. Valor 1800 descuenta $400 ($2,200 − $1,800).</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>5. Otro (Libre)</b><br>No aplica descuento automático en dinero. Úsalo para meses sin intereses, pago en una exhibición, regalos o condiciones especiales (escríbelas en <b>Condiciones</b>).</div>
      </div>`);
};

window.modalPromo = (id) => {
  const p = (window._promos || []).find((x) => x.ID_Promocion === id) || {};
  const tipos = ['Porcentaje', 'Monto fijo', '2x1', 'Paquete', 'Otro'];
  abrirModal(id ? 'Editar promoción' : 'Nueva promoción', `<form id="fPm" class="grid g-2">
      <label class="fld" style="grid-column:1/-1"><span>Nombre *</span><input name="Nombre" value="${esc(p.Nombre)}" required></label>
      <label class="fld">
        <span style="display:flex;align-items:center;justify-content:space-between">Tipo <button type="button" class="ic-btn sm" title="Ayuda sobre tipos" onclick="ayudaPromociones()"><span class="ms" style="font-size:17px;color:var(--cobre)">help</span></button></span>
        <select name="Tipo">${tipos.map((t) => `<option ${p.Tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </label>
      <label class="fld"><span>Valor</span><input type="number" step="0.01" name="Valor" value="${p.Valor !== undefined ? esc(p.Valor) : '0'}"></label>
      <label class="fld"><span>Inicio *</span><input type="date" name="Fecha_Inicio" value="${esc(p.Fecha_Inicio || hoy())}" required></label>
      <label class="fld"><span>Fin *</span><input type="date" name="Fecha_Fin" value="${esc(p.Fecha_Fin || hoy())}" required></label>
      <label class="fld" style="grid-column:1/-1"><span>Condiciones / Detalles (MSI, pago en una exhibición, etc.)</span><textarea name="Condiciones" rows="2" placeholder="Ej. Aplica a 6 MSI o pago en una sola exhibición">${esc(p.Condiciones)}</textarea></label>
      ${id ? `<label class="fld" style="grid-column:1/-1"><span>Estatus</span><select name="Estatus"><option ${p.Estatus === 'Activa' ? 'selected' : ''}>Activa</option><option ${p.Estatus === 'Inactiva' ? 'selected' : ''}>Inactiva</option></select></label>` : ''}
      <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar</button></div></form>`);
  $('#fPm').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const d = Object.fromEntries(new FormData(e.target));
      if (id) d.ID_Promocion = id;
      await rpc('apiGuardar', S.token, 'Promociones', d);
      cerrarModal(); toast('Promoción guardada'); VISTAS.promociones();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

VISTAS.gastos = async () => {
  const rows = await rpc('apiListar', S.token, 'Gastos', {});
  $('#view').innerHTML = `
      <div class="toolbar"><div class="tb-left"></div><div class="tb-right">${puede('Gastos', 2) ? `<button class="btn btn-primary" onclick="modalGasto()">+ Registrar gasto</button>` : ''}</div></div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Gasto' }, { t: 'Fecha', k: 'Fecha' }, { t: 'Categoría', k: 'Categoria' },
    { t: 'Concepto', k: 'Concepto' }, { t: 'Total', cls: 'num', html: (r) => money(r.Total) },
    { t: 'Comprobante', k: 'Comprobante' }
  ], rows.sort((a, b) => b.ID_Gasto.localeCompare(a.ID_Gasto)))}</div>`;
};
window.modalGasto = () => {
  abrirModal('Registrar gasto', `<form id="fGas" class="grid g-2">
      <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
      <label class="fld"><span>Categoría *</span><select name="Categoria"><option>Renta</option><option>Servicios</option><option>Nómina</option><option>Mantenimiento</option><option>Publicidad</option><option>Otros</option></select></label>
      <label class="fld" style="grid-column:1/-1"><span>Concepto *</span><input name="Concepto" required></label>
      <label class="fld"><span>Importe *</span><input type="number" step="0.01" name="Importe" required></label>
      <label class="fld"><span>Impuestos</span><input type="number" step="0.01" name="Impuestos" value="0"></label>
      <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar</button></div></form>`);
  $('#fGas').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try { await rpc('apiGuardar', S.token, 'Gastos', Object.fromEntries(new FormData(e.target))); cerrarModal(); toast('Gasto registrado'); VISTAS.gastos(); }
    catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

VISTAS.costos = async () => {
  const data = await rpc('apiCostosServicios', S.token);
  $('#view').innerHTML = `<div class="card"><div class="card-hd"><h3>Márgenes por servicio</h3></div>${tabla([
    { t: 'Servicio', k: 'Descripcion' }, { t: 'Precio', cls: 'num', html: (r) => money(r.Precio) },
    { t: 'Costo material', cls: 'num', html: (r) => money(r.Costo_Material) },
    { t: 'Margen', cls: 'num', html: (r) => `<b>${money(r.Margen)}</b> (${r.Margen_Pct}%)` }
  ], data.servicios)}</div>`;
};

/* ==================== ADMINISTRACIÓN ==================== */
VISTAS.admin = async () => {
  const users = await rpc('apiListarUsuarios', S.token);
  $('#view').innerHTML = `
      <div class="toolbar"><div class="tb-left"><h3 style="margin:0">Usuarios y permisos</h3></div>
        <div class="tb-right">
          <button class="btn btn-soft" onclick="respaldarAhora()"><span class="ms">backup</span>Respaldo ahora</button>
          <button class="btn btn-primary" onclick="modalUsuario()"><span class="ms">person_add</span>Nuevo usuario</button>
        </div>
      </div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Usuario' }, { t: 'Nombre', k: 'Nombre' }, { t: 'Usuario', k: 'Usuario' },
    { t: 'Rol', k: 'Rol' }, { t: 'Estatus', html: (r) => badge(r.Estatus) },
    { t: '', cls: 'acts', html: (r) => `<button class="btn btn-sm btn-soft" onclick="resetPwd('${r.ID_Usuario}')">Restablecer clave</button>` }
  ], users)}</div>`;
};

window.respaldarAhora = async () => {
  busy(true);
  try { const r = await rpc('apiRespaldo', S.token); toast('Respaldo creado: ' + r.nombre); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.resetPwd = async (id) => {
  busy(true);
  try { const r = await rpc('apiRestablecerContrasena', S.token, id); abrirModal('Contraseña temporal', `<p>Usuario: <b>${esc(r.usuario)}</b></p><p>Contraseña temporal: <b style="font-size:18px">${esc(r.temporal)}</b></p>`); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalUsuario = () => {
  const mods = ['Expediente', 'Cotizaciones', 'Agenda', 'Precios', 'Promociones', 'Consulta', 'Gastos', 'Costos'];
  abrirModal('Nuevo usuario', `<form id="fUsr">
      <div class="grid g-2">
        <label class="fld"><span>Nombre completo *</span><input name="Nombre" required></label>
        <label class="fld"><span>Usuario *</span><input name="Usuario" required></label>
        <label class="fld"><span>Rol</span><select name="Rol"><option>Usuario</option><option>Contabilidad</option><option>Administrador</option></select></label>
        <label class="fld"><span>Contraseña temporal *</span><input name="Temporal" required></label>
      </div>
      <div style="margin-bottom:12px"><b>Permisos por módulo</b></div>
      <div class="grid g-2">${mods.map((m) => `<label class="fld"><span>${m}</span><select name="P_${m}"><option>Sin acceso</option><option>Solo ver</option><option>Ver y editar</option><option>Control total</option></select></label>`).join('')}</div>
      <button class="btn btn-primary btn-block" type="submit">Crear usuario</button></form>`, '', true);
  $('#fUsr').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const fd = Object.fromEntries(new FormData(e.target));
      const perms = {}; mods.forEach((m) => { perms[m] = fd['P_' + m]; });
      await rpc('apiGuardarUsuario', S.token, { Nombre: fd.Nombre, Usuario: fd.Usuario, Rol: fd.Rol, Estatus: 'Activo' }, perms, fd.Temporal);
      cerrarModal(); toast('Usuario creado'); VISTAS.admin();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};


window.modalEquipo = async () => {
  busy(true);
  try {
    const eq = await rpc('apiDirectorioEquipo', S.token);
    const cards = eq.map((u) => {
      const pf = u.perfil || {};
      const av = pf.foto ? `<img src="${pf.foto}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--cobre)">`
        : `<div class="av" style="width:52px;height:52px;font-size:18px">${esc((u.nombre || 'U').charAt(0).toUpperCase())}</div>`;
      return `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:flex-start;background:var(--hueso)">
        ${av}
        <div style="flex:1;min-width:0;font-size:12.5px">
          <b style="font-size:14px;color:var(--navy)">${esc(u.nombre)}</b> <span class="bdg navy">${esc(u.rol)}</span>
          <div style="color:var(--salvia);margin-top:4px">${pf.cumple ? `🎂 ${esc(pf.cumple)}` : ''} ${pf.edad ? `· ${esc(pf.edad)} años` : ''}</div>
          ${pf.gustos ? `<div style="margin-top:4px"><b>Le gusta:</b> ${esc(pf.gustos)}</div>` : ''}
          ${pf.notas ? `<div style="margin-top:2px;color:var(--muted)">${esc(pf.notas)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
    abrirModal('Perfiles del equipo', `<div class="grid g-2">${cards}</div>`, '', true);
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

/* ==================== CONTABILIDAD Y FINANZAS ==================== */
VISTAS.contabilidad = async (anioParam) => {
  const anio = String(anioParam || new Date().getFullYear());
  const d = await rpc('apiContabilidadResumen', S.token, anio);
  const anios = [0, 1, 2].map((i) => String(new Date().getFullYear() - i));
  const filasMes = d.meses.map((m, i) => ({
    Mes: m, Ingresos: d.ingresosMes[i], Egresos: d.egresosMes[i], Utilidad: d.utilidadMes[i]
  }));

  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left">
          <select class="tb-sel" id="cntAnio">${anios.map((a) => `<option ${a === d.anio ? 'selected' : ''}>${a}</option>`).join('')}</select>
        </div>
        <div class="tb-right">
          <button class="btn btn-soft" id="cntExp"><span class="ms">download</span>Exportar estado anual</button>
        </div>
      </div>
      <div class="grid g-kpi" style="margin-bottom:18px">
        <div class="kpi ok"><div class="kpi-ic"><span class="ms">trending_up</span></div><div><div class="kpi-val">${money(d.totIngresos)}</div><div class="kpi-lbl">Ingresos ${d.anio}</div></div></div>
        <div class="kpi"><div class="kpi-ic"><span class="ms">trending_down</span></div><div><div class="kpi-val">${money(d.totEgresos)}</div><div class="kpi-lbl">Egresos ${d.anio}</div></div></div>
        <div class="kpi navy"><div class="kpi-ic"><span class="ms">account_balance</span></div><div><div class="kpi-val">${money(d.utilidad)}</div><div class="kpi-lbl">Utilidad neta</div></div></div>
        <div class="kpi salvia"><div class="kpi-ic"><span class="ms">account_balance_wallet</span></div><div><div class="kpi-val">${money(d.porCobrar)}</div><div class="kpi-lbl">Por cobrar (${d.saldos.length} pac.)</div></div></div>
      </div>
      <div class="card" style="margin-bottom:18px">
        <div class="card-hd"><h3><span class="ms">bar_chart</span>Ingresos vs Egresos (${d.anio})</h3></div>
        <div class="chart-box"><canvas id="chCnt"></canvas></div>
      </div>
      <div class="grid g-2" style="margin-bottom:18px">
        <div class="card"><div class="card-hd"><h3><span class="ms">payments</span>Ingresos por forma de pago</h3></div>${tabla([
    { t: 'Forma de pago', k: 'Forma' }, { t: 'Total', cls: 'num', html: (r) => `<b>${money(r.Total)}</b>` }
  ], d.porForma, 'Sin ingresos registrados.')}</div>
        <div class="card"><div class="card-hd"><h3><span class="ms">receipt_long</span>Gastos por categoría</h3></div>${tabla([
    { t: 'Categoría', k: 'Categoria' }, { t: 'Total', cls: 'num', html: (r) => `<b>${money(r.Total)}</b>` }
  ], d.porCategoria, 'Sin gastos registrados.')}</div>
      </div>
      <div class="grid g-2">
        <div class="card"><div class="card-hd"><h3><span class="ms">calendar_month</span>Estado mensual ${d.anio}</h3></div>${tabla([
    { t: 'Mes', k: 'Mes' },
    { t: 'Ingresos', cls: 'num', html: (r) => money(r.Ingresos) },
    { t: 'Egresos', cls: 'num', html: (r) => money(r.Egresos) },
    { t: 'Utilidad', cls: 'num', html: (r) => `<b style="color:${r.Utilidad >= 0 ? 'var(--ok)' : 'var(--err)'}">${money(r.Utilidad)}</b>` }
  ], filasMes)}</div>
        <div class="card"><div class="card-hd"><h3><span class="ms">pending_actions</span>Cuentas por cobrar</h3></div>${tabla([
    { t: 'Paciente', k: 'Paciente' }, { t: 'Última fecha', k: 'Ultima' },
    { t: 'Saldo', cls: 'num', html: (r) => `<b style="color:var(--err)">${money(r.Saldo)}</b>` }
  ], d.saldos, 'Sin saldos pendientes.')}</div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="card-hd"><h3><span class="ms">receipt</span>Solicitudes de factura (${(d.facturas || []).length})</h3></div>
        ${tabla([
    { t: 'Consulta', k: 'ID_Consulta' }, { t: 'Fecha', k: 'Fecha' }, { t: 'Paciente', k: 'Paciente' },
    { t: 'Importe', cls: 'num', html: (r) => money(r.Importe_Cobrado) }, { t: 'Forma', k: 'Forma_Pago' },
    { t: 'Datos fiscales', k: 'Datos_Factura' }, { t: 'Estatus', html: (r) => badge(r.Estatus_Factura === 'Facturada' ? 'Pagado' : 'Pendiente') },
    { t: '', cls: 'acts', html: (r) => r.Estatus_Factura !== 'Facturada' ? `<button class="btn btn-sm btn-cobre" onclick="marcarFacturada('${r.ID_Consulta}','${d.anio}')">Marcar facturada</button>` : '' }
  ], d.facturas || [], 'Sin solicitudes de factura.')}
      </div>`;

  window.marcarFacturada = async (id, a) => {
    busy(true);
    try { await rpc('apiMarcarFacturada', S.token, id); toast('Marcada como facturada'); VISTAS.contabilidad(a); }
    catch (e) { toast(e.message, 'err'); } finally { busy(false); }
  };

  $('#cntAnio').onchange = (e) => VISTAS.contabilidad(e.target.value);
  $('#cntExp').onclick = () => exportarCSV(`Contabilidad_${d.anio}`, ['Mes', 'Ingresos', 'Egresos', 'Utilidad'], filasMes);
  chart('chCnt', {
    type: 'bar',
    data: {
      labels: d.meses.map((m) => m.slice(5)),
      datasets: [
        { label: 'Ingresos', data: d.ingresosMes, backgroundColor: '#292B35', borderRadius: 6 },
        { label: 'Egresos', data: d.egresosMes, backgroundColor: '#B58B73', borderRadius: 6 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
};

/* ==================== RECETAS ==================== */
const CAT_MEDS = [
  { g: '1. Analgésicos y antiinflamatorios', m: [
    { n: 'Paracetamol', f: 'Tabletas', c: '500 y 650 mg', v: 'Oral' },
    { n: 'Ibuprofeno', f: 'Tabletas', c: '400, 600 y 800 mg', v: 'Oral' },
    { n: 'Ketorolaco', f: 'Tabletas', c: '10 mg', v: 'Oral' },
    { n: 'Ketorolaco', f: 'Tabletas sublinguales', c: '30 mg', v: 'Sublingual' },
    { n: 'Clonixinato de lisina', f: 'Tabletas', c: '125 y 250 mg', v: 'Oral' }
  ]},
  { g: '2. Antibióticos', m: [
    { n: 'Amoxicilina', f: 'Cápsulas', c: '500 mg', v: 'Oral' },
    { n: 'Amoxicilina + ácido clavulánico', f: 'Cápsulas', c: '500/125 mg', v: 'Oral' },
    { n: 'Clindamicina', f: 'Cápsulas', c: '300 mg', v: 'Oral' },
    { n: 'Clindamicina', f: 'Solución inyectable', c: '300 mg/2 ml; 600 mg/4 ml', v: 'Intramuscular / IV' },
    { n: 'Metronidazol', f: 'Tabletas', c: '250 y 500 mg', v: 'Oral' },
    { n: 'Metronidazol', f: 'Infusión intravenosa', c: '500 mg/100 ml', v: 'Intravenosa' },
    { n: 'Azitromicina', f: 'Tabletas', c: '500 mg', v: 'Oral' },
    { n: 'Claritromicina', f: 'Tabletas', c: '250 y 500 mg', v: 'Oral' }
  ]},
  { g: '3. Corticoesteroides', m: [
    { n: 'Dexametasona', f: 'Tabletas', c: '0.5 y 4 mg', v: 'Oral' },
    { n: 'Dexametasona', f: 'Solución inyectable', c: '4 mg/1 ml; 8 mg/2 ml', v: 'Intramuscular / IV' }
  ]},
  { g: '4. Antifúngicos', m: [
    { n: 'Nistatina', f: 'Suspensión oral', c: '100,000 UI/ml', v: 'Oral' },
    { n: 'Fluconazol', f: 'Cápsulas', c: '50, 100 y 150 mg', v: 'Oral' }
  ]},
  { g: '5. Antivirales', m: [
    { n: 'Aciclovir', f: 'Tabletas', c: '200, 400 y 800 mg', v: 'Oral' }
  ]},
  { g: '6. Antisépticos y antiinflamatorios bucales', m: [
    { n: 'Clorhexidina', f: 'Enjuague bucal', c: '0.12% y 0.2%', v: 'Tópica bucal' },
    { n: 'Clorhexidina', f: 'Gel bucal', c: '0.2% y 1%', v: 'Tópica bucal' },
    { n: 'Bencidamina', f: 'Enjuague bucal', c: '0.15%', v: 'Tópica bucal' }
  ]},
  { g: '7. Analgésicos infantiles', m: [
    { n: 'Paracetamol', f: 'Suspensión oral', c: '120 mg/5 ml (24 mg/ml)', v: 'Oral', mgml: 24 },
    { n: 'Ibuprofeno', f: 'Suspensión oral', c: '200 mg/5 ml (40 mg/ml)', v: 'Oral', mgml: 40 }
  ]},
  { g: '8. Antibióticos infantiles', m: [
    { n: 'Amoxicilina', f: 'Suspensión oral', c: '250 mg/5 ml (50 mg/ml)', v: 'Oral', mgml: 50 },
    { n: 'Amoxicilina + ácido clavulánico', f: 'Suspensión oral', c: '250/62.5 mg/5 ml (50/12.5 mg/ml)', v: 'Oral', mgml: 50 }
  ]}
];

VISTAS.recetas = async () => {
  const rows = await rpc('apiListar', S.token, 'Recetas', {});
  $('#view').innerHTML = `
    <div class="toolbar">
      <div class="tb-left"><h3 style="margin:0">Recetas emitidas</h3></div>
      <div class="tb-right">${puede('Expediente', 2) ? `<button class="btn btn-primary" onclick="modalReceta()"><span class="ms">add</span>Nueva receta</button>` : ''}</div>
    </div>
    <div class="card">${tabla([
      { t: 'Folio', k: 'Folio' }, { t: 'Fecha', k: 'Fecha' }, { t: 'Paciente', k: 'Paciente' },
      { t: 'Edad', k: 'Edad' }, { t: 'Estatus', html: (r) => badge(r.Estatus) },
      { t: '', cls: 'acts', html: (r) => `<button class="btn btn-sm btn-cobre" onclick="pdfReceta('${r.Folio}')">PDF Media Carta</button>` }
    ], rows.sort((a, b) => b.Folio.localeCompare(a.Folio)))}</div>`;
};

window.pdfReceta = async (folio) => {
  busy(true);
  try { descargarBase64(await rpc('apiGenerarPdfReceta', S.token, folio)); toast('Receta PDF generada'); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalReceta = async () => {
  const pacs = await rpc('apiListar', S.token, 'Pacientes', { soloActivos: true });
  const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  abrirModal('Nueva receta (Media carta)', `
    <form id="fRec">
      <div class="grid g-2">
        <label class="fld" style="grid-column:1/-1"><span>Paciente *</span>
          <div class="ac-wrap"><input id="recPacTxt" placeholder="Escribe nombre, teléfono o ID…" autocomplete="off" required><input type="hidden" id="recPac"><div class="ac-list" id="recPacList"></div></div>
        </label>
        <label class="fld"><span>Edad</span><input id="recEdad"></label>
        <label class="fld"><span>Peso (kg)</span><input type="number" step="0.1" min="0" id="recPeso"></label>
        <label class="fld" style="grid-column:1/-1"><span>Alergias</span><input id="recAlerg" placeholder="Negadas o especificar"></label>
      </div>

      <details style="background:var(--hueso);border:1px solid var(--arena);border-radius:10px;padding:10px;margin-bottom:12px">
        <summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--navy)">StarDental Kids · Calculadora pediátrica</summary>
        <div class="grid g-3" style="margin-top:8px">
          <label class="fld"><span>Medicamento</span><select id="kidMed"><option value="24">Paracetamol (24 mg/ml)</option><option value="40">Ibuprofeno (40 mg/ml)</option><option value="50">Amoxicilina (50 mg/ml)</option><option value="50">Amoxi/Clav (50/12.5 mg/ml)</option></select></label>
          <label class="fld"><span>Modalidad</span><select id="kidMod"><option value="dia">mg/kg/día</option><option value="dosis">mg/kg/dosis</option></select></label>
          <label class="fld"><span>Dosis (mg/kg)</span><input type="number" step="0.1" min="0" id="kidDosis" value="10"></label>
          <label class="fld"><span>Intervalo (hrs)</span><input type="number" min="1" id="kidInt" value="8"></label>
          <label class="fld"><span>Duración (días)</span><input type="number" min="1" id="kidDias" value="5"></label>
          <div style="display:flex;align-items:flex-end;margin-bottom:14px"><button type="button" class="btn btn-soft btn-block" id="kidCalc">Calcular</button></div>
        </div>
        <div id="kidRes" style="font-size:12.5px;color:var(--navy);font-weight:500"></div>
      </details>

      <label class="fld"><span>Agregar medicamento (búsqueda inteligente por grupo)</span>
        <div class="ac-wrap"><input id="recMedTxt" placeholder="Busca medicamento o categoría…" autocomplete="off"><div class="ac-list" id="recMedList"></div></div>
      </label>
      <div id="recItems" style="display:grid;gap:8px;margin-bottom:12px"></div>
      <label class="fld"><span>Indicaciones adicionales</span><textarea id="recExtra" rows="2"></textarea></label>
      <button class="btn btn-primary btn-block" type="submit">Guardar y Generar Receta PDF</button>
    </form>`, '', true);

  const renderPacs = (q = '') => {
    const nq = normTxt(q.trim());
    const hits = pacs.filter((p) => !nq || normTxt(`${p.Nombre} ${p.Apellidos} ${p.Telefono || ''} ${p.ID_Paciente}`).includes(nq)).slice(0, 20);
    $('#recPacList').innerHTML = hits.length ? hits.map((p, i) => `<div class="ac-item" data-i="${i}"><span><b>${esc(p.Nombre)} ${esc(p.Apellidos)}</b></span><small>${esc(p.Telefono || p.ID_Paciente)}</small></div>`).join('') : '<div class="ac-item">Sin coincidencias</div>';
    $$('.ac-item[data-i]', $('#recPacList')).forEach((el) => {
      el.onmousedown = () => {
        const p = hits[Number(el.dataset.i)];
        $('#recPac').value = p.ID_Paciente; $('#recPacTxt').value = `${p.Nombre} ${p.Apellidos}`;
        $('#recEdad').value = p.Edad || '';
        $('#recPacList').classList.remove('open');
      };
    });
  };
  $('#recPacTxt').onfocus = () => { renderPacs($('#recPacTxt').value); $('#recPacList').classList.add('open'); };
  $('#recPacTxt').oninput = (e) => { $('#recPac').value = ''; renderPacs(e.target.value); $('#recPacList').classList.add('open'); };
  $('#recPacTxt').onblur = () => setTimeout(() => $('#recPacList') && $('#recPacList').classList.remove('open'), 150);

  const parseOpciones = (conc) => {
    const m = String(conc || '').match(/\s+(mg|%|UI\/ml)\b/i);
    const unit = m ? ' ' + m[1] : '';
    const parts = String(conc || '').split(/\s*(?:,|;|\by\b)\s*/i).map((s) => s.trim()).filter(Boolean);
    return parts.length > 1 ? parts.map((p) => (/(mg|ml|%|UI)/i.test(p) ? p : p + unit)) : [conc];
  };

  const meds = [];
  const renderMeds = () => {
    $('#recItems').innerHTML = meds.map((m, i) => {
      const opts = m.opciones || [m.concentracion];
      const concFld = opts.length > 1
        ? `<label class="fld" style="margin-bottom:6px"><span>Gramaje / Concentración</span><select onchange="window._updRec(${i},'concentracion',this.value)">${opts.map((o) => `<option ${m.concentracion === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`
        : `<label class="fld" style="margin-bottom:6px"><span>Gramaje / Concentración</span><input value="${esc(m.concentracion)}" oninput="window._updRec(${i},'concentracion',this.value)"></label>`;
      return `
      <div class="card" style="padding:10px;background:var(--hueso)">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <b>${i + 1}. ${esc(m.medicamento)} (${esc(m.forma)})</b>
          <button type="button" class="btn btn-sm btn-danger" onclick="window._delRec(${i})">Quitar</button>
        </div>
        <div class="grid g-2">
          ${concFld}
          <label class="fld" style="margin-bottom:6px"><span>Dosis</span><input value="${esc(m.dosis)}" oninput="window._updRec(${i},'dosis',this.value)" placeholder="Ej. 1 tableta / 5 ml"></label>
          <label class="fld" style="margin-bottom:6px"><span>Vía</span><input value="${esc(m.via)}" oninput="window._updRec(${i},'via',this.value)"></label>
          <label class="fld" style="margin-bottom:6px"><span>Cada cuánto se toma</span><input value="${esc(m.frecuencia)}" oninput="window._updRec(${i},'frecuencia',this.value)" placeholder="Ej. Cada 8 horas"></label>
          <label class="fld" style="margin-bottom:6px"><span>Cuánto tiempo</span><input value="${esc(m.duracion)}" oninput="window._updRec(${i},'duracion',this.value)" placeholder="Ej. Por 5 días"></label>
          <label class="fld" style="margin-bottom:6px"><span>Indicaciones</span><input value="${esc(m.indicaciones)}" oninput="window._updRec(${i},'indicaciones',this.value)" placeholder="Ej. Tomar después de los alimentos"></label>
        </div>
      </div>`;
    }).join('');
  };
  window._delRec = (i) => { meds.splice(i, 1); renderMeds(); };
  window._updRec = (i, k, v) => { meds[i][k] = v; };

  const renderCat = (q = '') => {
    const nq = normTxt(q.trim());
    let html = '';
    CAT_MEDS.forEach((cat, ci) => {
      const hits = cat.m.filter((x) => !nq || normTxt(`${cat.g} ${x.n} ${x.f} ${x.c}`).includes(nq));
      if (!hits.length) return;
      html += `<div style="padding:5px 10px;background:var(--hueso);font-size:11px;font-weight:700;color:var(--navy)">${esc(cat.g)}</div>`;
      html += hits.map((x) => {
        const mi = cat.m.indexOf(x);
        return `<div class="ac-item" data-c="${ci}" data-m="${mi}"><span><b>${esc(x.n)}</b> · ${esc(x.f)}</span><small>${esc(x.c)}</small></div>`;
      }).join('');
    });
    $('#recMedList').innerHTML = html || '<div class="ac-item">Sin coincidencias</div>';
    $$('.ac-item[data-c]', $('#recMedList')).forEach((el) => {
      el.onmousedown = () => {
        const x = CAT_MEDS[Number(el.dataset.c)].m[Number(el.dataset.m)];
        const opts = parseOpciones(x.c);
        meds.push({ medicamento: x.n, forma: x.f, concentracion: opts[0], opciones: opts, via: x.v, dosis: '', frecuencia: '', duracion: '', indicaciones: '' });
        $('#recMedTxt').value = ''; $('#recMedList').classList.remove('open');
        renderMeds();
      };
    });
  };
  $('#recMedTxt').onfocus = () => { renderCat($('#recMedTxt').value); $('#recMedList').classList.add('open'); };
  $('#recMedTxt').oninput = (e) => { renderCat(e.target.value); $('#recMedList').classList.add('open'); };
  $('#recMedTxt').onblur = () => setTimeout(() => $('#recMedList') && $('#recMedList').classList.remove('open'), 150);

  $('#kidCalc').onclick = () => {
    const peso = Number($('#recPeso').value), dosis = Number($('#kidDosis').value),
      inter = Number($('#kidInt').value), dias = Number($('#kidDias').value), conc = Number($('#kidMed').value);
    if (peso <= 0 || dosis <= 0 || inter <= 0 || dias <= 0) { $('#kidRes').textContent = 'Captura peso, dosis, intervalo y días mayores a 0.'; return; }
    const tomasDia = 24 / inter;
    const mgToma = $('#kidMod').value === 'dia' ? (peso * dosis) / tomasDia : (peso * dosis);
    const mlToma = Math.round((mgToma / conc) * 10) / 10;
    const volTot = Math.round(mlToma * tomasDia * dias * 10) / 10;
    $('#kidRes').innerHTML = `Resultado: <b>${Math.round(mgToma)} mg</b> / toma = <b>${mlToma} ml</b> cada ${inter} hrs · Total: <b>${volTot} ml</b> en ${dias} días.`;
  };

  $('#fRec').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('#recPac').value) { toast('Selecciona un paciente.', 'err'); return; }
    if (!meds.length) { toast('Agrega al menos un medicamento.', 'err'); return; }
    busy(true);
    try {
      const saved = await rpc('apiGuardarReceta', S.token, {
        ID_Paciente: $('#recPac').value, Edad: $('#recEdad').value, Peso: $('#recPeso').value,
        Alergias: $('#recAlerg').value, medicamentos: meds, Indicaciones_Extra: $('#recExtra').value
      });
      toast('Receta guardada');
      descargarBase64(await rpc('apiGenerarPdfReceta', S.token, saved.Folio));
      cerrarModal(); VISTAS.recetas();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

/* ==================== BÚSQUEDA GLOBAL ==================== */
VISTAS.busqueda = async (q) => {
  busy(true);
  try {
    const res = await rpc('apiBuscarGlobal', S.token, q, {});
    let html = '';
    Object.keys(res).forEach((k) => {
      if (!res[k] || !res[k].length) return;
      html += `<div class="card" style="margin-bottom:14px"><div class="card-hd"><h3>${k} (${res[k].length})</h3></div><pre style="font-size:12px;overflow:auto">${esc(JSON.stringify(res[k].slice(0, 5), null, 2))}</pre></div>`;
    });
    $('#view').innerHTML = html || '<div class="empty"><span class="ms">search_off</span>Sin resultados.</div>';
  } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};