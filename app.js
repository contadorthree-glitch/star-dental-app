// PEGA AQUI LA URL DE TU WEB APP DE APPS SCRIPT (termina en /exec)
const API_URL = 'https://script.google.com/macros/s/AKfycbyvhJfZhyK9TbYtcWTp4aNsPi8mYwX-hZKzxDN81XtpwX08PbHZFdw5OhauxhxKXxzJNQ/exec';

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
})
        .withFailureHandler((e) => reject(new Error(e && e.message ? e.message : 'Error de comunicaciÃ³n')))
[fn](...args);
    });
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
}
function cerrarModal() { $('#modalRoot').innerHTML = ''; }

/* ---------- Badge de estatus ---------- */
function badge(v) {
  const s = String(v || '');
  const map = {
    Activo: 'ok', Activa: 'ok', Pagado: 'ok', Aceptada: 'ok', Atendida: 'ok', Confirmada: 'ok',
    Borrador: 'navy', Programada: 'navy', Enviada: 'cobre', Parcial: 'warn', Pendiente: 'warn',
    Bloqueado: 'err', Inactivo: 'err', Inactiva: 'err', Cancelada: 'err', Cancelado: 'err', Rechazada: 'err', Vencida: 'err', 'No asistiÃ³': 'err'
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

/* ---------- NavegaciÃ³n y menÃº ---------- */
const MENU = [
  { id: 'dashboard', lbl: 'Dashboard', ic: 'dashboard', sec: 'Principal' },
  { id: 'expediente', lbl: 'Expediente clÃ­nico', ic: 'folder_shared', mod: 'Expediente', sec: 'OperaciÃ³n' },
  { id: 'agenda', lbl: 'Agenda', ic: 'calendar_month', mod: 'Agenda', sec: 'OperaciÃ³n' },
  { id: 'cotizaciones', lbl: 'Cotizaciones', ic: 'request_quote', mod: 'Cotizaciones', sec: 'OperaciÃ³n' },
  { id: 'consulta', lbl: 'Consulta', ic: 'medical_services', mod: 'Consulta', sec: 'OperaciÃ³n' },
  { id: 'precios', lbl: 'Precios', ic: 'sell', mod: 'Precios', sec: 'CatÃ¡logos' },
  { id: 'promociones', lbl: 'Promociones', ic: 'local_offer', mod: 'Promociones', sec: 'CatÃ¡logos' },
  { id: 'gastos', lbl: 'Gastos', ic: 'receipt_long', mod: 'Gastos', sec: 'Finanzas' },
  { id: 'costos', lbl: 'Costos (material)', ic: 'inventory_2', mod: 'Costos', sec: 'Finanzas' },
  { id: 'admin', lbl: 'AdministraciÃ³n', ic: 'admin_panel_settings', admin: true, sec: 'Sistema' }
];

function renderMenu() {
  let sec = '', html = '';
  MENU.forEach((m) => {
    if (m.mod && !puede(m.mod, 1)) return;
    if (m.admin && !esAdmin()) return;
    if (m.sec !== sec) { sec = m.sec; html += `<div class="sb-sec">${sec}</div>`; }
    html += `<button class="nav-it ${S.vista === m.id ? 'act' : ''}" data-v="${m.id}"><span class="ms">${m.ic}</span><span>${m.lbl}</span></button>`;
  });
  $('#sbNav').innerHTML = html;
  $$('.nav-it', $('#sbNav')).forEach((b) => {
    b.onclick = () => { irA(b.dataset.v); $('#sb').classList.remove('open'); $('#sbBack').classList.remove('open'); };
  });

  // Barra inferior mÃ³vil (mÃ¡x 4 accesos directos + botÃ³n MÃ¡s)
  const mobBar = $('#mobBar');
  if (mobBar) {
    const favoritos = ['dashboard', 'agenda', 'cotizaciones', 'consulta'];
    const items = MENU.filter((m) => favoritos.includes(m.id) && (!m.mod || puede(m.mod, 1)));
    mobBar.innerHTML = items.map((m) =>
      `<button class="mob-it ${S.vista === m.id ? 'act' : ''}" data-v="${m.id}"><span class="ms">${m.ic}</span><span>${m.lbl.split(' ')[0]}</span></button>`
    ).join('') + `<button class="mob-it" id="mobMas"><span class="ms">apps</span><span>MÃ¡s</span></button>`;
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
  const m = MENU.find((x) => x.id === vista) || { lbl: 'BÃºsqueda global' };
  $('#vTitle').textContent = m.lbl;
  $('#vSub').textContent = S.cfg.NOMBRE_CONSULTORIO || 'STAR DENTAL';
  if (window.VISTAS && window.VISTAS[vista]) window.VISTAS[vista](param);
}

/* ---------- SesiÃ³n y Login ---------- */
function entrarApp(p) {
  S.token = p.token;
  S.user = p.usuario;
  S.perms = p.permisos;
  S.cfg = p.cfg || S.cfg;
  sessionStorage.setItem('sd_tok', p.token);
  $('#sbLogo').src = $('#imgLogo').src;
  $('#busyImg').src = $('#imgCarga').src;
  $('#sbName').textContent = S.user.nombre;
  $('#sbRole').textContent = S.user.rol;
  $('#sbAv').textContent = (S.user.nombre || 'U').charAt(0).toUpperCase();
  $('#topDate').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  if (p.cambiar) { modalCambioPwd(true); return; }
  irA('dashboard');
}

function cerrarLocal() {
  S.token = ''; S.user = null; S.perms = {};
  sessionStorage.removeItem('sd_tok');
  limpiarCharts();
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
}

function modalCambioPwd(obligatorio = false) {
  abrirModal(obligatorio ? 'Cambio de contraseÃ±a obligatorio' : 'Cambiar contraseÃ±a', `
      <form id="fPwd">
        <p style="margin-top:0;font-size:13px;color:var(--salvia)">MÃ­nimo 8 caracteres, incluyendo letras y nÃºmeros.</p>
        <label class="fld"><span>ContraseÃ±a actual</span><input id="pAct" type="password" required></label>
        <label class="fld"><span>Nueva contraseÃ±a</span><input id="pNew" type="password" required></label>
        <label class="fld"><span>Confirmar nueva contraseÃ±a</span><input id="pNew2" type="password" required></label>
        <div class="lg-err" id="pErr"></div>
        <button class="btn btn-primary btn-block" type="submit">Guardar contraseÃ±a</button>
      </form>
    `);
  if (obligatorio) $('#mClose').style.display = 'none';
  $('#fPwd').onsubmit = async (e) => {
    e.preventDefault();
    if ($('#pNew').value !== $('#pNew2').value) { $('#pErr').textContent = 'Las contraseÃ±as no coinciden.'; return; }
    busy(true);
    try {
      const res = await rpc('apiCambiarContrasena', S.token, $('#pAct').value, $('#pNew').value);
      cerrarModal(); toast('ContraseÃ±a actualizada');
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
  const t = $('#logoModo'); if (t) t.textContent = LOGO_TXT[modo] + ' Â· clic para cambiar';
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

  const msgs = ['Preparando tu consultorioâ€¦', 'Verificando sesiÃ³nâ€¦', 'Cargando interfazâ€¦'];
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
  $('#view').innerHTML = '<div class="empty"><span class="ms">hourglass_top</span>Cargando dashboardâ€¦</div>';
  try {
    const d = await rpc('apiDashboard', S.token);
    const kpis = [];
    if (puede('Agenda')) kpis.push(`<div class="kpi navy"><div class="kpi-ic"><span class="ms">calendar_today</span></div><div><div class="kpi-val">${d.citasHoy || 0}</div><div class="kpi-lbl">Citas hoy</div><div class="kpi-sub">${d.citasPendientesHoy || 0} por atender</div></div></div>`);
    if (puede('Consulta')) kpis.push(`<div class="kpi ok"><div class="kpi-ic"><span class="ms">payments</span></div><div><div class="kpi-val">${money(d.ingresosMes)}</div><div class="kpi-lbl">Ingresos del mes</div><div class="kpi-sub">Hoy: ${money(d.ingresosHoy)}</div></div></div>`);
    if (puede('Gastos')) kpis.push(`<div class="kpi"><div class="kpi-ic"><span class="ms">receipt_long</span></div><div><div class="kpi-val">${money(d.gastosMes)}</div><div class="kpi-lbl">Gastos del mes</div><div class="kpi-sub">${puede('Consulta') ? 'Balance: ' + money((d.ingresosMes || 0) - (d.gastosMes || 0)) : ''}</div></div></div>`);
    if (puede('Cotizaciones')) kpis.push(`<div class="kpi salvia"><div class="kpi-ic"><span class="ms">request_quote</span></div><div><div class="kpi-val">${d.cotAbiertas || 0}</div><div class="kpi-lbl">Cotizaciones abiertas</div><div class="kpi-sub">${money(d.cotMontoAbierto)}</div></div></div>`);
    if (puede('Expediente')) kpis.push(`<div class="kpi navy"><div class="kpi-ic"><span class="ms">groups</span></div><div><div class="kpi-val">${d.pacientesActivos || 0}</div><div class="kpi-lbl">Pacientes activos</div><div class="kpi-sub">+${d.pacientesNuevosMes || 0} este mes</div></div></div>`);

    $('#view').innerHTML = `
        <div class="grid g-kpi" style="margin-bottom:18px">${kpis.join('')}</div>
        <div class="grid g-2" style="margin-bottom:18px">
          ${(puede('Consulta') || puede('Gastos')) ? `<div class="card"><div class="card-hd"><h3><span class="ms">monitoring</span>Ingresos vs Egresos (6 meses)</h3></div><div class="chart-box"><canvas id="chFin"></canvas></div></div>` : ''}
          ${puede('Agenda') ? `<div class="card"><div class="card-hd"><h3><span class="ms">date_range</span>Citas de la semana</h3></div><div class="chart-box"><canvas id="chCit"></canvas></div></div>` : ''}
        </div>
        <div class="grid g-2">
          ${puede('Agenda') ? `<div class="card"><div class="card-hd"><h3><span class="ms">schedule</span>PrÃ³ximas citas</h3><button class="btn btn-sm btn-soft" onclick="irA('agenda')">Ver agenda</button></div>${tabla([
      { t: 'Fecha', k: 'Fecha' }, { t: 'Hora', html: (r) => `${esc(r.Hora_Inicio)}â€“${esc(r.Hora_Fin)}` },
      { t: 'Paciente', k: 'Paciente' }, { t: 'Estatus', html: (r) => badge(r.Estatus) }
    ], d.proximas || [], 'Sin citas prÃ³ximas.')}</div>` : ''}
          ${puede('Cotizaciones') ? `<div class="card"><div class="card-hd"><h3><span class="ms">request_quote</span>Cotizaciones recientes</h3><button class="btn btn-sm btn-soft" onclick="irA('cotizaciones')">Ir a cotizador</button></div>${tabla([
      { t: 'Folio', k: 'Folio' }, { t: 'Paciente', k: 'Paciente' },
      { t: 'Total', cls: 'num', html: (r) => money(r.Total) }, { t: 'Estatus', html: (r) => badge(r.Estatus) }
    ], d.cotRecientes || [], 'Sin cotizaciones.')}</div>` : ''}
        </div>
        ${(d.alertasMateriales && d.alertasMateriales.length) ? `<div class="card" style="margin-top:16px"><div class="card-hd"><h3><span class="ms">warning</span>Materiales con costo desactualizado</h3></div>${tabla([
      { t: 'ID', k: 'ID_Material' }, { t: 'Material', k: 'Descripcion' }, { t: 'Ãšltimo costo', cls: 'num', html: (r) => money(r.Costo_Unitario) }, { t: 'Fecha', k: 'Fecha_Ultimo_Costo' }
    ], d.alertasMateriales)}</div>` : ''}
      `;

    if (puede('Consulta') || puede('Gastos')) {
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
      { t: 'ID', k: 'ID_Paciente' }, { t: 'Paciente', html: (r) => `<b>${esc(r.Nombre)} ${esc(r.Apellidos)}</b>` },
      { t: 'TelÃ©fono', k: 'Telefono' }, { t: 'Correo', k: 'Correo' }, { t: 'Estatus', html: (r) => badge(r.Estatus) },
      {
        t: '', cls: 'acts', html: (r) => `<button class="btn btn-sm btn-soft" onclick="verFicha('${r.ID_Paciente}')">Ficha</button>` +
          (puede('Expediente', 2) ? `<button class="btn btn-sm btn-ghost" onclick="modalPaciente('${r.ID_Paciente}')">Editar</button>` : '')
      }
    ], f);
  };
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><div class="search-box"><span class="ms">search</span><input id="qPac" placeholder="Buscar pacienteâ€¦"></div></div>
        <div class="tb-right">
          ${puede('Expediente', 3) ? `<button class="btn btn-ghost" id="btnExpPac"><span class="ms">download</span>Exportar</button>` : ''}
          ${puede('Expediente', 2) ? `<button class="btn btn-primary" onclick="modalPaciente()"><span class="ms">person_add</span>Nuevo paciente</button>` : ''}
        </div>
      </div>
      <div class="card" id="expTbl"></div>`;
  $('#qPac').oninput = (e) => render(e.target.value);
  if ($('#btnExpPac')) $('#btnExpPac').onclick = () => exportarCSV('Pacientes', ['ID_Paciente', 'Nombre', 'Apellidos', 'Telefono', 'Correo', 'Estatus'], rows);
  render();
  window._pacs = rows;
};

window.modalPaciente = (id) => {
  const p = (window._pacs || []).find((x) => x.ID_Paciente === id) || {};
  abrirModal(id ? 'Editar paciente' : 'Nuevo paciente', `
      <form id="fPac" class="grid g-2">
        <label class="fld"><span>Nombre *</span><input name="Nombre" value="${esc(p.Nombre)}" required></label>
        <label class="fld"><span>Apellidos *</span><input name="Apellidos" value="${esc(p.Apellidos)}" required></label>
        <label class="fld"><span>Fecha nacimiento</span><input type="date" name="Fecha_Nacimiento" value="${esc(p.Fecha_Nacimiento)}"></label>
        <label class="fld"><span>Sexo</span><select name="Sexo"><option value="">â€”</option><option ${p.Sexo === 'Femenino' ? 'selected' : ''}>Femenino</option><option ${p.Sexo === 'Masculino' ? 'selected' : ''}>Masculino</option></select></label>
        <label class="fld"><span>TelÃ©fono</span><input name="Telefono" value="${esc(p.Telefono)}"></label>
        <label class="fld"><span>Correo</span><input type="email" name="Correo" value="${esc(p.Correo)}"></label>
        <label class="fld" style="grid-column:1/-1"><span>Domicilio</span><input name="Domicilio" value="${esc(p.Domicilio)}"></label>
        <label class="fld" style="grid-column:1/-1"><span>Contacto emergencia</span><input name="Contacto_Emergencia" value="${esc(p.Contacto_Emergencia)}"></label>
        <label class="fld" style="grid-column:1/-1"><span>Antecedentes mÃ©dicos</span><textarea name="Antecedentes_Medicos" rows="3">${esc(p.Antecedentes_Medicos)}</textarea></label>
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-primary" type="submit">Guardar</button></div>
      </form>`, '', true);
  $('#fPac').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const d = Object.fromEntries(new FormData(e.target));
      if (id) d.ID_Paciente = id;
      await rpc('apiGuardar', S.token, 'Pacientes', d);
      cerrarModal(); toast('Paciente guardado'); VISTAS.expediente();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

window.verFicha = async (id) => {
  busy(true);
  try {
    const f = await rpc('apiFichaPaciente', S.token, id);
    const p = f.paciente;
    let html = `<div class="card" style="background:var(--hueso);margin-bottom:14px">
        <b style="font-size:16px">${esc(p.Nombre)} ${esc(p.Apellidos)}</b> (${esc(p.ID_Paciente)})<br>
        <small>Tel: ${esc(p.Telefono || 'â€”')} Â· Correo: ${esc(p.Correo || 'â€”')} ${f.saldo ? `Â· <b style="color:var(--err)">Saldo: ${money(f.saldo)}</b>` : ''}</small>
        ${p.Antecedentes_Medicos ? `<p style="margin:8px 0 0;font-size:12.5px"><b>Antecedentes:</b> ${esc(p.Antecedentes_Medicos)}</p>` : ''}
      </div>`;
    if (f.clinico) {
      html += `<div class="card-hd"><h3>Historial clÃ­nico</h3>${puede('Expediente', 2) ? `<button class="btn btn-sm btn-primary" onclick="modalAtencion('${id}')">+ AtenciÃ³n</button>` : ''}</div>` +
        tabla([{ t: 'Fecha', k: 'Fecha' }, { t: 'Motivo', k: 'Motivo_Consulta' }, { t: 'DiagnÃ³stico', k: 'Diagnostico' }, { t: 'Tratamiento', k: 'Tratamiento_Realizado' }], f.historial || [], 'Sin atenciones registradas.');
      html += `<div class="card-hd" style="margin-top:16px"><h3>Adjuntos</h3>${puede('Expediente', 2) ? `<input type="file" id="upAdj" style="font-size:12px">` : ''}</div>` +
        tabla([{ t: 'Fecha', k: 'Fecha' }, { t: 'Nombre', k: 'Nombre' }, { t: '', cls: 'acts', html: (a) => `<button class="btn btn-sm btn-soft" onclick="verAdj('${a.ID_Adjunto}')">Descargar</button>` }], f.adjuntos || [], 'Sin adjuntos.');
    }
    abrirModal(`Ficha Â· ${p.Nombre} ${p.Apellidos}`, html, '', true);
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
  abrirModal('Registrar atenciÃ³n', `
      <form id="fAtn">
        <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
        <label class="fld"><span>Motivo de consulta *</span><input name="Motivo_Consulta" required></label>
        <label class="fld"><span>DiagnÃ³stico</span><input name="Diagnostico"></label>
        <label class="fld"><span>Tratamiento realizado</span><textarea name="Tratamiento_Realizado" rows="2"></textarea></label>
        <label class="fld"><span>Pieza dental</span><input name="Pieza_Dental"></label>
        <label class="fld"><span>Indicaciones</span><textarea name="Indicaciones" rows="2"></textarea></label>
        <button class="btn btn-primary btn-block" type="submit">Guardar atenciÃ³n</button>
      </form>`);
  $('#fAtn').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const d = Object.fromEntries(new FormData(e.target));
      d.ID_Paciente = idPac;
      await rpc('apiGuardar', S.token, 'Historial_Clinico', d);
      toast('AtenciÃ³n registrada'); verFicha(idPac);
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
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
      { t: 'Fecha', k: 'Fecha' }, { t: 'Horario', html: (r) => `${esc(r.Hora_Inicio)}â€“${esc(r.Hora_Fin)}` },
      { t: 'Paciente', k: 'Paciente' }, { t: 'Servicio', k: 'Servicio' }, { t: 'Profesional', k: 'Profesional' },
      { t: 'Estatus', html: (r) => badge(r.Estatus) },
      { t: '', cls: 'acts', html: (r) => puede('Agenda', 2) && r.Estatus !== 'Cancelada' ? `<button class="btn btn-sm btn-danger" onclick="cancelarCita('${r.ID_Cita}')">Cancelar</button>` : '' }
    ], list, 'Sin citas para la fecha seleccionada.');
  };
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><input type="date" class="tb-date" id="agFecha" value="${hoy()}"><button class="btn btn-sm btn-ghost" onclick="$('#agFecha').value='';$('#agFecha').dispatchEvent(new Event('change'))">Ver todas</button></div>
        <div class="tb-right">${puede('Agenda', 2) ? `<button class="btn btn-primary" onclick="modalCita()"><span class="ms">add</span>Nueva cita</button>` : ''}</div>
      </div>
      <div class="card" id="agTbl"></div>`;
  $('#agFecha').onchange = render;
  render();
};

window.modalCita = () => {
  const { pacs, srvs, profs } = window._ag;
  abrirModal('Nueva cita', `
      <form id="fCita" class="grid g-2">
        <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
        <label class="fld"><span>Profesional</span><select name="Profesional">${profs.map((p) => `<option>${esc(p)}</option>`).join('')}</select></label>
        <label class="fld"><span>Hora inicio *</span><input type="time" name="Hora_Inicio" value="09:00" required></label>
        <label class="fld"><span>Hora fin *</span><input type="time" name="Hora_Fin" value="09:30" required></label>
        <label class="fld" style="grid-column:1/-1"><span>Paciente *</span><select name="ID_Paciente" required>${pacs.map((p) => `<option value="${p.ID_Paciente}">${esc(p.Nombre)} ${esc(p.Apellidos)}</option>`).join('')}</select></label>
        <label class="fld" style="grid-column:1/-1"><span>Servicio</span><select name="ID_Servicio"><option value="">â€”</option>${srvs.map((s) => `<option value="${s.ID_Servicio}">${esc(s.Descripcion)}</option>`).join('')}</select></label>
        <label class="fld" style="grid-column:1/-1"><span>Notas</span><input name="Notas"></label>
        <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Agendar cita</button></div>
      </form>`);
  $('#fCita').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      await rpc('apiGuardar', S.token, 'Citas', Object.fromEntries(new FormData(e.target)));
      cerrarModal(); toast('Cita agendada'); VISTAS.agenda();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

window.cancelarCita = async (id) => {
  const m = prompt('Motivo de cancelaciÃ³n:');
  if (m === null) return;
  busy(true);
  try { await rpc('apiDesactivar', S.token, 'Citas', id, m); toast('Cita cancelada'); VISTAS.agenda(); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

/* ==================== COTIZACIONES ==================== */
VISTAS.cotizaciones = async () => {
  const rows = await rpc('apiListar', S.token, 'Cotizaciones', {});
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><h3 style="margin:0">Cotizaciones emitidas</h3></div>
        <div class="tb-right">${puede('Cotizaciones', 2) ? `<button class="btn btn-primary" onclick="modalCotizacion()"><span class="ms">add</span>Nueva cotizaciÃ³n</button>` : ''}</div>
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
  { v: 'Borrador', ic: 'edit_note', d: 'En preparaciÃ³n, aÃºn no se entrega al paciente.' },
  { v: 'Enviada', ic: 'send', d: 'Ya se entregÃ³ o enviÃ³ al paciente; esperando respuesta.' },
  { v: 'Aceptada', ic: 'task_alt', d: 'El paciente aprobÃ³ el tratamiento. Ya no se puede editar.' },
  { v: 'Rechazada', ic: 'cancel', d: 'El paciente no aceptÃ³ la cotizaciÃ³n.' }
];

window.modalEstatusCot = (folio, actual) => {
  const vencida = actual === 'Vencida';
  abrirModal(`Estatus Â· ${folio}`, `
      <p style="margin-top:0;font-size:13px;color:var(--salvia)">Estatus actual: ${badge(actual)}</p>
      ${vencida ? `<p style="font-size:12.5px;color:var(--err)">Esta cotizaciÃ³n superÃ³ su vigencia. Puedes marcarla como Rechazada o regresarla a Enviada/Borrador, pero no Aceptarla; para eso genera una nueva.</p>` : ''}
      <div class="est-list">
        ${ESTATUS_COT.map((e) => `
          <button class="est-opt ${e.v === actual ? 'act' : ''}" ${e.v === actual || (vencida && e.v === 'Aceptada') ? 'disabled' : ''} onclick="cambiarEstatusCot('${folio}','${e.v}')">
            <span class="ms">${e.ic}</span>
            <span><b>${e.v}</b><small>${e.d}</small></span>
          </button>`).join('')}
      </div>
      <p style="font-size:11.5px;color:var(--salvia);margin-bottom:0"><span class="ms" style="font-size:15px">info</span> "Vencida" se asigna automÃ¡ticamente cuando una cotizaciÃ³n en Borrador o Enviada pasa su vigencia.</p>`);
};

window.cambiarEstatusCot = async (folio, estatus) => {
  if (estatus === 'Aceptada' && !confirm('Al aceptarla ya no podrÃ¡ editarse. Â¿Continuar?')) return;
  busy(true);
  try {
    await rpc('apiCambiarEstatusCotizacion', S.token, folio, estatus);
    cerrarModal(); toast(`${folio} â†’ ${estatus}`); VISTAS.cotizaciones();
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
  const vigentes = promos.filter((p) => p.Vigente === 'SÃ­');
  abrirModal('Nueva cotizaciÃ³n', `
      <form id="fCot">
        <div class="grid g-2">
          <label class="fld"><span>Paciente *</span>
            <div class="ac-wrap">
              <input id="cPacTxt" placeholder="Escribe nombre, telÃ©fono o IDâ€¦" autocomplete="off" required>
              <input type="hidden" id="cPac">
              <div class="ac-list" id="cPacList"></div>
            </div>
          </label>
          <label class="fld"><span>PromociÃ³n</span><select id="cProm"><option value="">Sin promociÃ³n</option>${vigentes.map((p) => `<option value="${p.ID_Promocion}">${esc(p.Nombre)}</option>`).join('')}</select></label>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px">
          <select id="cSrv" class="tb-sel" style="flex:1">${srvs.map((s) => `<option value="${s.ID_Servicio}">${esc(s.Descripcion)} (${money(s.Precio_Base)})</option>`).join('')}</select>
          <input id="cCant" type="number" min="1" value="1" class="tb-sel" style="width:70px">
          <button type="button" class="btn btn-soft" id="cAdd">+ Agregar</button>
        </div>
        <div id="cItems" style="margin-bottom:12px"></div>
        <div style="text-align:right;font-size:18px;font-weight:700;margin-bottom:12px">Total estimado: <span id="cTot">$0.00</span></div>
        <button class="btn btn-primary btn-block" type="submit">GUARDAR COTIZACIÃ“N</button>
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
      cerrarModal(); toast('CotizaciÃ³n guardada'); VISTAS.cotizaciones();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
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
    { t: 'Por cobrar', cls: 'num', html: (r) => Number(r.Saldo_Pendiente) > 0 ? `<b style="color:var(--err)">${money(r.Saldo_Pendiente)}</b>` : 'â€”' },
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
  abrirModal(`Completar pago Â· ${c.ID_Consulta}`, `
      <form id="fComp" class="grid g-2">
        <div class="card" style="grid-column:1/-1;background:var(--hueso);padding:12px">
          <b>${esc(c.Paciente)}</b> Â· ${esc(c.Servicio || 'Consulta')}<br>
          <small>Cobrado: <b>${money(c.Importe_Cobrado)}</b> Â· Saldo pendiente: <b style="color:var(--err)">${money(saldo)}</b></small>
        </div>
        <label class="fld"><span>Monto a abonar *</span><input type="number" step="0.01" min="0.01" max="${saldo > 0 ? saldo : ''}" id="cpMonto" value="${saldo}" required></label>
        <label class="fld"><span>Forma de pago</span><select id="cpForma"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta de dÃ©bito</option><option>Tarjeta de crÃ©dito</option></select></label>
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

window.modalConsulta = () => {
  const { pacs, srvs } = window._con;
  abrirModal('Registrar consulta', `
      <form id="fCon" class="grid g-2">
        <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
        <label class="fld"><span>Forma de pago</span><select name="Forma_Pago"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta de dÃ©bito</option><option>Tarjeta de crÃ©dito</option></select></label>
        <label class="fld" style="grid-column:1/-1"><span>Paciente *</span>
          <div class="ac-wrap">
            <input id="conPacTxt" placeholder="Escribe nombre, telÃ©fono o IDâ€¦" autocomplete="off" required>
            <input type="hidden" name="ID_Paciente" id="conPac">
            <div class="ac-list" id="conPacList"></div>
          </div>
        </label>
        <label class="fld" style="grid-column:1/-1"><span>Servicio</span>
          <div class="ac-wrap">
            <input id="conSrvTxt" placeholder="Escribe nombre o categorÃ­a del servicioâ€¦" autocomplete="off">
            <input type="hidden" name="ID_Servicio" id="conSrv">
            <div class="ac-list" id="conSrvList"></div>
          </div>
        </label>
        <label class="fld"><span>Estatus pago</span><select name="Estatus_Pago" id="conEst"><option>Pagado</option><option>Parcial</option><option>Pendiente</option></select></label>
        <label class="fld"><span>Importe cobrado *</span><input type="number" step="0.01" min="0" name="Importe_Cobrado" id="conCob" required></label>
        <label class="fld hidden" id="conSalWrap" style="grid-column:1/-1"><span>Saldo pendiente *</span><input type="number" step="0.01" min="0" name="Saldo_Pendiente" id="conSal" value="0"></label>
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
  $('#conCob').oninput = () => {
    if ($('#conEst').value === 'Parcial' && precioSrv) {
      $('#conSal').value = Math.max(0, Math.round((precioSrv - (Number($('#conCob').value) || 0)) * 100) / 100);
    }
  };

  setupAc($('#conPacTxt'), $('#conPac'), $('#conPacList'), pacs,
    (p) => `${p.Nombre} ${p.Apellidos}`, (p) => p.Telefono || p.ID_Paciente,
    (p) => { $('#conPac').value = p.ID_Paciente; });

  setupAc($('#conSrvTxt'), $('#conSrv'), $('#conSrvList'), srvs,
    (s) => s.Descripcion, (s) => `${s.Categoria} Â· ${money(s.Precio_Base)}`,
    (s) => { $('#conSrv').value = s.ID_Servicio; precioSrv = Number(s.Precio_Base) || 0; $('#conCob').value = ''; syncMontos(); });

  $('#fCon').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('#conPac').value) { toast('Selecciona un paciente de la lista.', 'err'); $('#conPacTxt').focus(); return; }
    busy(true);
    try {
      await rpc('apiGuardar', S.token, 'Consultas', Object.fromEntries(new FormData(e.target)));
      cerrarModal(); toast('Consulta registrada'); VISTAS.consulta();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

/* ==================== PRECIOS, PROMOCIONES, GASTOS, COSTOS ==================== */
VISTAS.precios = async () => {
  const rows = await rpc('apiListar', S.token, 'Precios', {});
  $('#view').innerHTML = `
      <div class="toolbar"><div class="tb-left"></div><div class="tb-right">${puede('Precios', 2) ? `<button class="btn btn-primary" onclick="modalPrecio()">+ Nuevo servicio</button>` : ''}</div></div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Servicio' }, { t: 'CategorÃ­a', k: 'Categoria' }, { t: 'DescripciÃ³n', k: 'Descripcion' },
    { t: 'Precio', cls: 'num', html: (r) => money(r.Precio_Base) }, { t: 'Impuesto', html: (r) => `${r.Tasa_Impuesto || 0}%` },
    { t: 'Estatus', html: (r) => badge(r.Estatus) }
  ], rows)}</div>`;
};
window.modalPrecio = () => {
  abrirModal('Nuevo servicio', `<form id="fPr" class="grid g-2">
      <label class="fld"><span>CategorÃ­a *</span><input name="Categoria" required></label>
      <label class="fld"><span>DescripciÃ³n *</span><input name="Descripcion" required></label>
      <label class="fld"><span>Precio base *</span><input type="number" step="0.01" name="Precio_Base" required></label>
      <label class="fld"><span>Tasa impuesto (%)</span><input type="number" step="0.01" name="Tasa_Impuesto" value="0"></label>
      <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar</button></div></form>`);
  $('#fPr').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try { await rpc('apiGuardar', S.token, 'Precios', Object.fromEntries(new FormData(e.target))); cerrarModal(); toast('Servicio guardado'); VISTAS.precios(); }
    catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

VISTAS.promociones = async () => {
  const rows = await rpc('apiListar', S.token, 'Promociones', {});
  window._promos = rows;
  $('#view').innerHTML = `
      <div class="toolbar">
        <div class="tb-left"><button class="btn btn-soft" onclick="ayudaPromociones()"><span class="ms">help</span>Â¿CÃ³mo funcionan?</button></div>
        <div class="tb-right">${puede('Promociones', 2) ? `<button class="btn btn-primary" onclick="modalPromo()">+ Nueva promociÃ³n</button>` : ''}</div>
      </div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Promocion' }, { t: 'Nombre', k: 'Nombre' },
    { t: 'Tipo', k: 'Tipo' }, { t: 'Valor', k: 'Valor' }, { t: 'Vigencia', html: (r) => `${r.Fecha_Inicio} al ${r.Fecha_Fin}` },
    { t: 'Condiciones', k: 'Condiciones' },
    { t: 'Vigente', html: (r) => badge(r.Vigente === 'SÃ­' ? 'Activa' : 'Inactiva') },
    { t: '', cls: 'acts', html: (r) => puede('Promociones', 2) ? `<button class="btn btn-sm btn-ghost" onclick="modalPromo('${r.ID_Promocion}')">Editar</button>` : '' }
  ], rows)}</div>`;
};

window.ayudaPromociones = () => {
  abrirModal('Ayuda Â· Tipos de promociÃ³n', `
      <div style="font-size:13px;line-height:1.5;display:grid;gap:10px">
        <p style="margin:0;color:var(--salvia)">Ejemplo base: Limpieza $600 Ã— 1 + Resina $800 Ã— 2 = <b>$2,200</b>.</p>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>1. Porcentaje</b><br>Valor = % de descuento (0 a 100). Ej. Valor 10 descuenta $220.</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>2. Monto fijo</b><br>Valor = pesos a descontar del total. Ej. Valor 300 descuenta $300.</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>3. 2x1</b><br>Valor no se usa (deja 0). Por cada 2 unidades del mismo servicio, 1 es gratis.</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>4. Paquete</b><br>Valor = precio final del paquete. Ej. Valor 1800 descuenta $400 ($2,200 âˆ’ $1,800).</div>
        <div class="card" style="padding:12px;background:var(--hueso)"><b>5. Otro (Libre)</b><br>No aplica descuento automÃ¡tico en dinero. Ãšsalo para meses sin intereses, pago en una exhibiciÃ³n, regalos o condiciones especiales (escrÃ­belas en <b>Condiciones</b>).</div>
      </div>`);
};

window.modalPromo = (id) => {
  const p = (window._promos || []).find((x) => x.ID_Promocion === id) || {};
  const tipos = ['Porcentaje', 'Monto fijo', '2x1', 'Paquete', 'Otro'];
  abrirModal(id ? 'Editar promociÃ³n' : 'Nueva promociÃ³n', `<form id="fPm" class="grid g-2">
      <label class="fld" style="grid-column:1/-1"><span>Nombre *</span><input name="Nombre" value="${esc(p.Nombre)}" required></label>
      <label class="fld">
        <span style="display:flex;align-items:center;justify-content:space-between">Tipo <button type="button" class="ic-btn sm" title="Ayuda sobre tipos" onclick="ayudaPromociones()"><span class="ms" style="font-size:17px;color:var(--cobre)">help</span></button></span>
        <select name="Tipo">${tipos.map((t) => `<option ${p.Tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </label>
      <label class="fld"><span>Valor</span><input type="number" step="0.01" name="Valor" value="${p.Valor !== undefined ? esc(p.Valor) : '0'}"></label>
      <label class="fld"><span>Inicio *</span><input type="date" name="Fecha_Inicio" value="${esc(p.Fecha_Inicio || hoy())}" required></label>
      <label class="fld"><span>Fin *</span><input type="date" name="Fecha_Fin" value="${esc(p.Fecha_Fin || hoy())}" required></label>
      <label class="fld" style="grid-column:1/-1"><span>Condiciones / Detalles (MSI, pago en una exhibiciÃ³n, etc.)</span><textarea name="Condiciones" rows="2" placeholder="Ej. Aplica a 6 MSI o pago en una sola exhibiciÃ³n">${esc(p.Condiciones)}</textarea></label>
      ${id ? `<label class="fld" style="grid-column:1/-1"><span>Estatus</span><select name="Estatus"><option ${p.Estatus === 'Activa' ? 'selected' : ''}>Activa</option><option ${p.Estatus === 'Inactiva' ? 'selected' : ''}>Inactiva</option></select></label>` : ''}
      <div style="grid-column:1/-1"><button class="btn btn-primary btn-block" type="submit">Guardar</button></div></form>`);
  $('#fPm').onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try {
      const d = Object.fromEntries(new FormData(e.target));
      if (id) d.ID_Promocion = id;
      await rpc('apiGuardar', S.token, 'Promociones', d);
      cerrarModal(); toast('PromociÃ³n guardada'); VISTAS.promociones();
    } catch (err) { toast(err.message, 'err'); } finally { busy(false); }
  };
};

VISTAS.gastos = async () => {
  const rows = await rpc('apiListar', S.token, 'Gastos', {});
  $('#view').innerHTML = `
      <div class="toolbar"><div class="tb-left"></div><div class="tb-right">${puede('Gastos', 2) ? `<button class="btn btn-primary" onclick="modalGasto()">+ Registrar gasto</button>` : ''}</div></div>
      <div class="card">${tabla([
    { t: 'ID', k: 'ID_Gasto' }, { t: 'Fecha', k: 'Fecha' }, { t: 'CategorÃ­a', k: 'Categoria' },
    { t: 'Concepto', k: 'Concepto' }, { t: 'Total', cls: 'num', html: (r) => money(r.Total) },
    { t: 'Comprobante', k: 'Comprobante' }
  ], rows.sort((a, b) => b.ID_Gasto.localeCompare(a.ID_Gasto)))}</div>`;
};
window.modalGasto = () => {
  abrirModal('Registrar gasto', `<form id="fGas" class="grid g-2">
      <label class="fld"><span>Fecha *</span><input type="date" name="Fecha" value="${hoy()}" required></label>
      <label class="fld"><span>CategorÃ­a *</span><select name="Categoria"><option>Renta</option><option>Servicios</option><option>NÃ³mina</option><option>Mantenimiento</option><option>Publicidad</option><option>Otros</option></select></label>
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

VISTAS.costos = async () => {
  const data = await rpc('apiCostosServicios', S.token);
  $('#view').innerHTML = `<div class="card"><div class="card-hd"><h3>MÃ¡rgenes por servicio</h3></div>${tabla([
    { t: 'Servicio', k: 'Descripcion' }, { t: 'Precio', cls: 'num', html: (r) => money(r.Precio) },
    { t: 'Costo material', cls: 'num', html: (r) => money(r.Costo_Material) },
    { t: 'Margen', cls: 'num', html: (r) => `<b>${money(r.Margen)}</b> (${r.Margen_Pct}%)` }
  ], data.servicios)}</div>`;
};

/* ==================== ADMINISTRACIÃ“N ==================== */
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
  try { const r = await rpc('apiRestablecerContrasena', S.token, id); abrirModal('ContraseÃ±a temporal', `<p>Usuario: <b>${esc(r.usuario)}</b></p><p>ContraseÃ±a temporal: <b style="font-size:18px">${esc(r.temporal)}</b></p>`); }
  catch (e) { toast(e.message, 'err'); } finally { busy(false); }
};

window.modalUsuario = () => {
  const mods = ['Expediente', 'Cotizaciones', 'Agenda', 'Precios', 'Promociones', 'Consulta', 'Gastos', 'Costos'];
  abrirModal('Nuevo usuario', `<form id="fUsr">
      <div class="grid g-2">
        <label class="fld"><span>Nombre completo *</span><input name="Nombre" required></label>
        <label class="fld"><span>Usuario *</span><input name="Usuario" required></label>
        <label class="fld"><span>Rol</span><select name="Rol"><option>Usuario</option><option>Administrador</option></select></label>
        <label class="fld"><span>ContraseÃ±a temporal *</span><input name="Temporal" required></label>
      </div>
      <div style="margin-bottom:12px"><b>Permisos por mÃ³dulo</b></div>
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

/* ==================== BÃšSQUEDA GLOBAL ==================== */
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