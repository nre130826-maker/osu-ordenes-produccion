/* OSU · Órdenes de producción — front-end (GitHub Pages).
 * Lee/escribe en Google Sheets a través de la Web App de Apps Script.
 * Sin URL configurada funciona en modo demo (localStorage).
 * Cada producto del pedido se puede programar por partes (p. ej. 2 toppers: 1 lunes + 1 martes).
 */
(function () {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const ls = {
    get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin storage */ } },
  };
  const cfg = { url: ls.get('osu_url'), token: ls.get('osu_token'), user: ls.get('osu_user') };
  const params = new URLSearchParams(location.search);
  if (params.get('api')) { cfg.url = params.get('api'); ls.set('osu_url', cfg.url); }

  const state = { area: params.get('area') || 'salas', week: monday(new Date()), data: null, sel: null, busy: false, vista: 0 };
  const isDemo = () => !cfg.url;
  const APP_VERSION = '2027-01-01b'; // debe coincidir con ?v= de index.html
  { const v = document.getElementById('appVer'); if (v) v.textContent = '· Página versión ' + APP_VERSION; }

  // ───────── Fechas ─────────
  function monday(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseISO(s) { const p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtShort(s) { if (!s) return '—'; const d = parseISO(s); return d.getDate() + ' ' + MESES[d.getMonth()]; }
  function dayName(s) { const d = parseISO(s); return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d.getDay()] + ' ' + d.getDate(); }
  const weekDates = () => DIAS.map((_, i) => iso(addDays(state.week, i)));
  const todayISO = () => iso(new Date());

  // ───────── Utilidades ─────────
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (n) => Math.round(n * 100) / 100; // 2 decimales (láminas de espuma = centésimas de bloque)
  // Igual que puntosProducto_ del Apps Script: en Espumas una lámina vale la fracción del bloque 140×190×120 que ocupa.
  function puntosProd(area, producto, descripcion, cat) {
    if (!cat) return 0;
    if (area !== 'espumas' || !/^lam/.test(norm(cat.nombre))) return cat.puntos;
    const m = (String(producto || '') + ' ' + String(descripcion || '')).match(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);
    if (!m) return cat.puntos;
    const n = (s) => Number(String(s).replace(',', '.'));
    let a = n(m[1]), b = n(m[2]); const e = n(m[3]);
    if (a <= 3) a *= 100; if (b <= 3) b *= 100;
    return Math.round((a * b * e) / (140 * 190 * 120) * 10000) / 10000;
  }
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function estCls(e) {
    const n = norm(e);
    if (n.includes('fuera de la lista')) return 'e-fuera';
    if (n.includes('producid')) return 'e-producido';
    if (n.includes('proceso')) return 'e-proceso';
    if (n.includes('orden')) return 'e-orden';
    return '';
  }
  const estChip = (e) => '<span class="est ' + estCls(e) + '" title="Estado del pedido en AppSheet">' + esc(e || 'Sin estado') + '</span>';
  function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = 'toast'), 3200); }

  function ask(title, text) {
    return new Promise((resolve) => {
      const d = $('#dlgAsk');
      $('#askTitle').textContent = title; $('#askText').textContent = text;
      d.returnValue = '';
      d.addEventListener('close', () => resolve(d.returnValue === 'si'), { once: true });
      d.showModal();
    });
  }

  /** Pide una cantidad entre 1 y max. quick = [{label, n}] atajos. Devuelve número o null. */
  function askQty({ title, text, max, def, quick, pu, okLabel }) {
    return new Promise((resolve) => {
      const d = $('#dlgQty'), inp = $('#qtyInput');
      $('#qtyTitle').textContent = title; $('#qtyText').textContent = text;
      $('#qtyOk').textContent = okLabel || 'Programar';
      inp.max = max; inp.value = def;
      const info = () => { const n = clamp(+inp.value); $('#qtyInfo').textContent = n + ' de ' + max + ' disponibles · ' + r1(n * pu) + ' pts'; };
      const clamp = (n) => Math.max(1, Math.min(max, Math.floor(n) || 1));
      $('#qtyQuick').innerHTML = (quick || []).map((q) => '<button type="button" data-n="' + q.n + '">' + esc(q.label) + '</button>').join('');
      $('#qtyQuick').onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { inp.value = b.dataset.n; info(); } };
      $$('#dlgQty [data-step]').forEach((b) => (b.onclick = () => { inp.value = clamp(+inp.value + +b.dataset.step); info(); }));
      inp.oninput = info; info();
      d.returnValue = '';
      d.addEventListener('close', () => resolve(d.returnValue === 'si' ? clamp(+inp.value) : null), { once: true });
      d.showModal(); inp.select();
    });
  }

  // ───────── API ─────────
  // Toda acción devuelve el estado completo del área (pedidos + asignaciones).
  async function api(action, payload = {}) {
    const body = Object.assign({ action, area: state.area }, payload);
    if (isDemo()) return demoApi(body);
    let res;
    if (action === 'datos') {
      res = await fetch(cfg.url + '?' + new URLSearchParams(Object.assign({ token: cfg.token }, body)).toString());
    } else {
      // text/plain evita el preflight CORS que Apps Script no soporta
      res = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ token: cfg.token, usuario: cfg.user }, body)) });
    }
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'Error del servidor');
    return j.data;
  }

  // ───────── Modo demo (misma lógica que Apps Script, en localStorage) ─────────
  let demoMem = {};
  function demoStore() { try { return JSON.parse(localStorage.getItem('osu_demo2') || '{}'); } catch (e) { return demoMem; } }
  function demoSave(s) { demoMem = s; ls.set('osu_demo2', JSON.stringify(s)); }
  // Igual que OP_Subprocesos por defecto (piloto: solo Salas)
  const DEMO_SUB = { salas: { madre: 'Tapicería', responsableMadre: '', lista: [
    { orden: 1, nombre: 'Esqueletería', diasAntes: 1, componente: 'Esqueleto', capacidad: 0, responsable: '' },
    { orden: 2, nombre: 'Corte y costura', diasAntes: 1, componente: 'Tela cosida', capacidad: 0, responsable: '' }] } };
  // Misma lógica que autoProgramar_ del Apps Script: desde el último día programado (o mañana), sin pasar la capacidad.
  function autoPlan(D) {
    const res = { items: [], programados: [], sinCategoria: [], sinCapacidad: false };
    const cap = (D.capacidad && D.capacidad.diaria) || 0; if (!cap) { res.sinCapacidad = true; return res; }
    const sig = (f) => { let d = addDays(parseISO(f), 1); while (d.getDay() === 0) d = addDays(d, 1); return iso(d); };
    const primer = (f) => (parseISO(f).getDay() === 0 ? sig(f) : f);
    const carga = {}, porCat = {}, suma = (f, c, pts, n) => { carga[f] = (carga[f] || 0) + pts; porCat[f + '|' + c] = (porCat[f + '|' + c] || 0) + n; };
    D.asignaciones.forEach((a) => suma(a.fecha, a.categoria, Number(a.puntosTotal) || 0, a.cantidad));
    (D.reservas || []).forEach((r) => suma(r.fecha, r.categoria, Number(r.puntosTotal) || 0, r.cantidad));
    const ultimo = D.asignaciones.map((a) => a.fecha).sort().pop() || '', man = sig(todayISO()), inicio = primer(ultimo > man ? ultimo : man);
    const maxCat = (n) => { const c = D.categorias.find((x) => x.nombre === n); return c && c.maxDia > 0 ? c.maxDia : Infinity; };
    const cola = []; D.pedidos.forEach((o) => o.productos.forEach((p) => { if (p.pendiente > 0) cola.push({ o, p }); }));
    cola.sort((x, y) => (x.o.fechaEntrega || '9999').localeCompare(y.o.fechaEntrega || '9999') || String(x.o.id).localeCompare(String(y.o.id)));
    cola.forEach(({ o, p }) => {
      if (!p.categoria) { res.sinCategoria.push('#' + o.id + ' ' + p.producto); return; }
      let resto = p.pendiente, dia = inicio, g = 0; const partes = [], pu = Number(p.puntosUnit) || 0;
      while (resto > 0 && g++ < 400) {
        let n = pu > 0 ? Math.floor((cap - (carga[dia] || 0) + 1e-9) / pu) : resto;
        if (pu > cap && !(carga[dia] > 0)) n = 1;
        n = Math.min(n, resto, maxCat(p.categoria) - (porCat[dia + '|' + p.categoria] || 0));
        if (n > 0) { partes.push({ fecha: dia, cantidad: n }); suma(dia, p.categoria, n * pu, n); resto -= n; }
        if (resto > 0) dia = sig(dia);
      }
      partes.forEach((x) => res.items.push({ idDetalle: p.idDetalle, fecha: x.fecha, cantidad: x.cantidad, cantidadPedido: p.cantidad, categoria: p.categoria, idPedido: o.id, cliente: o.cliente, producto: p.producto, descripcion: p.descripcion, fechaEntrega: o.fechaEntrega }));
      if (partes.length) res.programados.push({ idPedido: o.id, producto: p.producto, partes });
    });
    return res;
  }
  function demoApi(p) {
    if ((p.action === 'datos' || p.action === 'autoProg') && !p._noauto) {
      const st0 = demoStore(); st0.auto = st0.auto || {};
      if (p.action === 'autoProg') { st0.auto[p.area] = !!p.activa; demoSave(st0); }
      let res = null;
      if (st0.auto[p.area]) { res = autoPlan(demoApi({ action: 'datos', area: p.area, _noauto: true })); res.items.forEach((x) => demoApi(Object.assign({}, x, { action: 'asignar', area: p.area, usuario: 'Automático' }))); }
      const out = demoApi({ action: 'datos', area: p.area, _noauto: true });
      out.auto = Object.assign({ activa: !!st0.auto[p.area], sabados: true }, res ? { programados: res.programados, sinCategoria: res.sinCategoria, sinCapacidad: res.sinCapacidad } : {});
      return out;
    }
    const st = demoStore(); st.asig = st.asig || {}; st.mem = st.mem || {};
    const list = (st.asig[p.area] = st.asig[p.area] || []);
    st.resv = st.resv || {};
    if (!st.resv[p.area]) { // una reserva de ejemplo del área comercial, pasado mañana
      let d = addDays(new Date(), 2); if (d.getDay() === 0) d = addDays(d, 1);
      const c0 = (window.DEMO[p.area].categorias || [])[1] || {};
      st.resv[p.area] = [{ id: 'RS-demo' + p.area, fecha: iso(d), categoria: c0.nombre || '', cantidad: 1, puntosTotal: c0.puntos || 0, asesor: 'Asesor Demo', cliente: 'Cliente por cerrar', idPedido: '', nota: 'Ejemplo de cupo apartado desde el calendario comercial', estado: 'Activa' }];
    }
    st.cond = st.cond || {};
    const D = Object.assign({}, window.DEMO[p.area], st.cond[p.area] || {});
    const catOf = (n) => D.categorias.find((x) => x.nombre === n);
    const err = (m) => { throw new Error(m); };

    if (p.action === 'asignar') {
      const cant = Math.floor(+p.cantidad || 0); if (cant < 1) err('La cantidad debe ser al menos 1');
      const rows = list.filter((a) => a.idDetalle === p.idDetalle);
      const propia = p.idAsignacion ? rows.find((a) => a.id === p.idAsignacion) : null;
      if (p.idAsignacion && !propia) err('Esa parte ya no existe; recarga la página.');
      const base = propia || rows[0] || null;
      const total = +p.cantidadPedido || (base && base.cantidadPedido) || cant;
      const otras = rows.filter((a) => a !== propia).reduce((s, a) => s + a.cantidad, 0);
      if (otras + cant > total) err('Solo quedan ' + (total - otras) + ' de ' + total + ' unidades por programar.');
      const catN = base ? base.categoria : p.categoria || '';
      const pu = base ? base.puntosUnit : puntosProd(p.area, p.producto, p.descripcion, catOf(catN));
      const misma = rows.find((a) => a !== propia && a.fecha === p.fecha);
      if (misma) {
        misma.cantidad += cant; misma.puntosTotal = r1(pu * misma.cantidad);
        if (propia) list.splice(list.indexOf(propia), 1);
      } else if (propia) {
        Object.assign(propia, { fecha: p.fecha, cantidad: cant, puntosTotal: r1(pu * cant) });
      } else {
        list.push({ id: 'AS-' + Math.random().toString(36).slice(2, 10), idPedido: p.idPedido, idDetalle: p.idDetalle, cliente: p.cliente, producto: p.producto,
          descripcion: p.descripcion, cantidad: cant, cantidadPedido: total, categoria: catN, puntosUnit: pu, puntosTotal: r1(pu * cant), fecha: p.fecha, fechaEntrega: p.fechaEntrega, estado: 'Programado', usuario: p.usuario || '' });
      }
    } else if (p.action === 'asignarVarios') {
      demoSave(st);
      (p.items || []).forEach((x) => demoApi(Object.assign({}, x, { action: 'asignar', area: p.area })));
      return demoApi({ action: 'datos', area: p.area });
    } else if (p.action === 'categoria') {
      const c = catOf(p.categoria); if (!c) err('Categoría inválida');
      list.filter((a) => a.idDetalle === p.idDetalle).forEach((a) => Object.assign(a, { categoria: c.nombre, puntosUnit: puntosProd(p.area, a.producto, a.descripcion, c), puntosTotal: r1(puntosProd(p.area, a.producto, a.descripcion, c) * a.cantidad) }));
      st.mem[p.area + '|' + norm(p.producto)] = c.nombre;
    } else if (p.action === 'puntos') {
      const pu = Number(p.puntosUnit); if (!(pu >= 0)) err('Puntos inválidos');
      const c = p.categoria ? catOf(p.categoria) : null;
      const partes = list.filter((x) => x.idDetalle === p.idDetalle); if (!partes.length) err('Ese producto no está programado.');
      if (c && c.nombre !== partes[0].categoria) st.mem[p.area + '|' + norm(p.producto)] = c.nombre;
      partes.forEach((x) => Object.assign(x, { categoria: c ? c.nombre : x.categoria, puntosUnit: pu, puntosTotal: r1(pu * x.cantidad) }));
    } else if (p.action === 'guardarCondiciones') {
      const antes = {}; D.categorias.forEach((x) => (antes[x.nombre] = x.puntos));
      const cats = p.categorias.map((x) => ({ nombre: x.nombre.trim(), puntos: +x.puntos, maxDia: x.maxDia === '' ? 0 : +x.maxDia, claves: x.claves, dias: +x.dias || 5, anterior: x.nombreAnterior }));
      if (!cats.length) err('Debe quedar al menos una categoría.');
      cats.forEach((x) => {
        const viejo = x.anterior && x.anterior !== x.nombre ? x.anterior : x.nombre;
        list.filter((a) => a.categoria === viejo).forEach((a) => {
          const recalc = p.actualizarProgramados && antes[viejo] != null && a.puntosUnit === antes[viejo] && antes[viejo] !== x.puntos;
          if (recalc) a.puntosUnit = x.puntos;
          a.categoria = x.nombre; a.puntosTotal = r1(a.puntosUnit * a.cantidad);
        });
      });
      const k = p.capacidad; const op = +k.operarios || 0, meta = +k.meta || 0, fija = +k.fija || 0;
      st.cond[p.area] = { categorias: cats.map(({ anterior, ...x }) => x), capacidad: { operarios: op, meta, diaria: fija > 0 ? fija : op * meta, fija: fija > 0 ? fija : '', responsable: k.responsable || '', correos: k.correos || '' } };
      Object.assign(D, st.cond[p.area]);
    } else if (p.action === 'desasignar') {
      st.asig[p.area] = list.filter((a) => a.id !== p.idAsignacion);
    } else if (p.action === 'marcar') {
      const a = list.find((x) => x.id === p.idAsignacion); if (a) a.estado = p.estado;
    } else if (p.action === 'prioridad') {
      const a = list.find((x) => x.id === p.idAsignacion); if (!a) err('Esa parte ya no existe; recarga la página.');
      if (p.prioridad && !PRIOS.includes(p.prioridad)) err('Prioridad inválida'); a.prioridadManual = p.prioridad || '';
    } else if (p.action === 'reserva') {
      const r = (st.resv[p.area] || []).find((x) => x.id === p.idReserva); if (!r) err('Esa reserva ya no existe; recarga la página.');
      r.estado = p.estado;
    } else if (p.action === 'subListo' || p.action === 'subAdelantar') {
      const S = DEMO_SUB[p.area]; if (!S) err('Esta área no tiene subáreas');
      const s = S.lista.find((x) => x.orden === +p.orden); if (!s) err('Subárea inválida');
      const a = list.find((x) => x.id === p.idAsignacion); if (!a) err('Esa parte ya no existe; recarga la página.');
      st.sub = st.sub || { avance: {}, adelantos: {} };
      if (p.action === 'subListo') {
        const m = (st.sub.avance[a.idDetalle] = st.sub.avance[a.idDetalle] || {});
        if (p.listo) m[norm(s.componente).trim()] = { usuario: cfg.user || 'demo', actualizado: new Date().toLocaleString() }; else delete m[norm(s.componente).trim()];
      } else {
        let d = parseISO(a.fecha), n = s.diasAntes; while (n > 0) { d = addDays(d, -1); if (d.getDay() !== 0) n--; }
        if (p.fecha && p.fecha >= iso(d)) err('Solo se puede adelantar');
        if (p.fecha) st.sub.adelantos[a.id + '|' + s.orden] = p.fecha; else delete st.sub.adelantos[a.id + '|' + s.orden];
      }
    } else if (p.action === 'generarOrdenes') {
      err('En la vista previa no hay Drive ni correo: usa “Ver / imprimir aquí” o conecta el Apps Script.');
    } else if (p.action !== 'datos') err('Acción desconocida');
    demoSave(st);

    // Construir estado como lo haría datosArea_()
    const asig = st.asig[p.area];
    const base = JSON.parse(JSON.stringify(D));
    // Mismo filtro que Apps Script: fuera solo si algún valor del Estado es exactamente Entregado/Entregada
    base.pedidos = base.pedidos.filter((o) => !String(o.estado || '').split(',').map((v) => norm(v).trim()).some((v) => v === 'entregado' || v === 'entregada'));
    base.pedidos.forEach((o) => { const v = String(o.estado || '').split(',').map((x) => x.trim()).filter(String); o.estado = v.length ? v[v.length - 1] : 'Sin estado'; });
    base.pedidos.forEach((o) => o.productos.forEach((pr) => {
      const partes = asig.filter((a) => a.idDetalle === pr.idDetalle);
      if (partes.length) pr.categoria = partes[0].categoria;
      else if (st.mem[p.area + '|' + norm(pr.producto)]) pr.categoria = st.mem[p.area + '|' + norm(pr.producto)];
      pr.puntosCategoria = puntosProd(p.area, pr.producto, pr.descripcion, catOf(pr.categoria));
      pr.puntosUnit = partes.length ? partes[0].puntosUnit : pr.puntosCategoria;
      pr.programada = partes.reduce((s, a) => s + a.cantidad, 0);
      pr.pendiente = Math.max(0, pr.cantidad - pr.programada);
      pr.partes = partes.map((a) => ({ id: a.id, fecha: a.fecha, cantidad: a.cantidad, estado: a.estado }));
    }));
    const asigOut = JSON.parse(JSON.stringify(asig));
    asigOut.forEach((x) => { const o = base.pedidos.find((y) => y.id === x.idPedido); x.estadoPedido = o ? o.estado : 'Entregado / fuera de la lista'; if (o) x.fechaEntrega = o.fechaEntrega || ''; });
    const progIds = new Set(asig.map((a) => String(a.idPedido)));
    const reservas = st.resv[p.area].filter((r) => r.estado === 'Activa' && r.fecha >= iso(new Date()) && !(r.idPedido && progIds.has(r.idPedido)));
    const sub = DEMO_SUB[p.area] ? Object.assign({}, DEMO_SUB[p.area], { avance: (st.sub || {}).avance || {}, adelantos: (st.sub || {}).adelantos || {} }) : null;
    return Object.assign(base, { area: p.area, asignaciones: asigOut, reservas, sub, generado: new Date().toLocaleString() });
  }

  // ───────── Carga / escritura ─────────
  // Devuelve '' si salió bien, o el mensaje de error.
  async function run(action, payload, okMsg) {
    if (state.busy) return 'Espera, hay otra operación en curso.';
    state.busy = true; document.body.classList.add('loading');
    try {
      state.data = await api(action, payload);
      if (action !== 'datos') { state.sel = null; document.body.classList.remove('picking'); if (isDemo()) { ctl.data = demoCruce(); updateCtlBadge(); rem.data = demoRemisiones(); updateRemBadge(); } }
      render();
      if (okMsg) toast(okMsg);
      avisoAuto();
      return '';
    } catch (e) {
      toast(e.message, true);
      if (!state.data) $('#orderList').innerHTML = '<p class="empty">No se pudieron cargar los datos.<br>' + esc(e.message) + '</p>';
      return e.message || 'Error';
    } finally { state.busy = false; document.body.classList.remove('loading'); }
  }
  const load = () => run('datos', {});
  // ───────── Programación automática (interruptor por área) ─────────
  function avisoAuto() {
    const au = state.data && state.data.auto; if (!au || !au.activa) return;
    const n = (au.programados || []).length;
    const fin = (au.programados || []).flatMap((x) => x.partes.map((y) => y.fecha)).sort().pop();
    const extra = [au.sinCapacidad && 'el área no tiene capacidad diaria configurada', (au.sinCategoria || []).length && au.sinCategoria.length + ' sin categoría (clasifícalos para que se programen): ' + au.sinCategoria.slice(0, 3).join(', ')].filter(Boolean);
    if (n) toast('🤖 Programación automática: ' + n + ' producto' + (n === 1 ? '' : 's') + ' programado' + (n === 1 ? '' : 's') + ' hasta el ' + dayName(fin) + ' ' + MESES[parseISO(fin).getMonth()] + (extra.length ? ' · ' + extra.join(' · ') : ''), !!extra.length);
    else if (extra.length) toast('🤖 Programación automática: ' + extra.join(' · '), true);
  }
  async function toggleAuto() {
    const act = !(state.data.auto && state.data.auto.activa), nom = state.data.nombre;
    const ok = await ask(act ? 'Activar programación automática · ' + nom : 'Desactivar programación automática · ' + nom,
      act ? 'Todo lo pendiente de ' + nom + ' (y lo que llegue después) se programará solo, a partir del último día programado, sin pasar la capacidad diaria ni el máximo por día de cada categoría, en orden de fecha de entrega. Revisa cada vez que entres; lo puedes mover o quitar como siempre. Los productos sin categoría no se programan.'
        : 'El sistema dejará de programar solo. Lo ya programado se queda como está; lo nuevo lo programa la coordinación.');
    if (!ok) return;
    await run('autoProg', { activa: act }, act ? '' : 'Programación automática desactivada en ' + nom);
    if (act && state.data.auto && !(state.data.auto.programados || []).length) toast('🤖 Programación automática activada en ' + nom + ': no había nada pendiente por programar.');
  }

  // ───────── Cálculos ─────────
  const cap = () => (state.data.capacidad && state.data.capacidad.diaria) || 0;
  // ───────── Prioridad (Máxima · Media · Baja) ─────────
  // Automática: margen entre la fecha de entrega al cliente y la entrega proveedor→cliente (día programado + 1):
  // ≤ 1 día Máxima · 2-3 días Media · más Baja · sin fecha Media. Se puede fijar a mano (columna Prioridad de OP_Asignaciones).
  const PRIOS = ['Máxima', 'Media', 'Baja'];
  const PRIO_CLS = { 'Máxima': 'max', 'Media': 'med', 'Baja': 'baja' };
  const PRIO_ICO = { 'Máxima': '▲', 'Media': '●', 'Baja': '▼' };
  function prioAuto(a) {
    if (!a.fechaEntrega || !a.fecha) return 'Media';
    const m = Math.round((parseISO(a.fechaEntrega) - parseISO(entregaProv(a.fecha))) / 864e5);
    return m <= 1 ? 'Máxima' : m <= 3 ? 'Media' : 'Baja';
  }
  const prioDe = (a) => (PRIOS.includes(a.prioridadManual) ? a.prioridadManual : prioAuto(a));
  const ordenPrio = (a, b) => PRIOS.indexOf(prioDe(a)) - PRIOS.indexOf(prioDe(b)) || (a.fechaEntrega || '9999').localeCompare(b.fechaEntrega || '9999') || String(a.idPedido).localeCompare(String(b.idPedido));
  const celdaPrio = (a) => '<td class="prio">' + PRIO_ICO[prioDe(a)] + ' ' + prioDe(a).toUpperCase() + '</td>';
  function resumenPrio(del) {
    const n = (k) => del.filter((a) => prioDe(a) === k).length, max = del.filter((a) => prioDe(a) === 'Máxima');
    return '<div class="prio-res"><b>EMPEZAR POR:</b> ' + (max.length ? max.map((a) => '#' + esc(a.idPedido) + ' ' + esc(a.producto)).join(' · ') : 'no hay prioridad máxima hoy, seguir el orden de la lista') +
      ' &nbsp; <small>(▲ Máxima ' + n('Máxima') + ' · ● Media ' + n('Media') + ' · ▼ Baja ' + n('Baja') + ')</small></div>';
  }
  function elegirPrioridad(id) {
    const a = findAsig(id); if (!a) return;
    const d = $('#dlgPrio');
    $('#prioText').textContent = a.producto + ' ×' + a.cantidad + ' · #' + a.idPedido + ' · ' + dayName(a.fecha) + '. Automática sería: ' + prioAuto(a) + '.';
    $$('#dlgPrio [data-pv]').forEach((b) => b.classList.toggle('on', (b.dataset.pv || '') === (a.prioridadManual || '')));
    d.returnValue = '';
    d.addEventListener('close', () => {
      if (d.returnValue === 'cancel' || d.returnValue === '') return;
      const v = d.returnValue === 'auto' ? '' : d.returnValue;
      if (v === (a.prioridadManual || '')) return;
      run('prioridad', { idAsignacion: id, prioridad: v }, 'Prioridad ' + (v || 'automática (' + prioAuto(a) + ')') + ' · ' + a.producto);
    }, { once: true });
    d.showModal();
  }
  const itemsDe = (fecha) => state.data.asignaciones.filter((a) => a.fecha === fecha).sort(ordenPrio);
  const ptsDe = (fecha) => r1(itemsDe(fecha).reduce((s, a) => s + (Number(a.puntosTotal) || 0), 0));
  // ───────── Subáreas (piloto Salas): la orden madre manda; cada subárea se calcula = día madre − N días hábiles ─────────
  const SUBS = () => (state.data && state.data.sub) || null;
  const subActual = () => (SUBS() && state.vista ? SUBS().lista.find((x) => x.orden === state.vista) || null : null);
  function restarHabiles(fecha, n) { let d = parseISO(fecha); while (n > 0) { d = addDays(d, -1); if (d.getDay() !== 0) n--; } return iso(d); }
  const subCalc = (a, s) => restarHabiles(a.fecha, s.diasAntes);
  function subFecha(a, s) { const c = subCalc(a, s), ad = (SUBS().adelantos || {})[a.id + '|' + s.orden]; return ad && ad < c ? ad : c; }
  const subMarca = (a, s) => ((SUBS().avance || {})[a.idDetalle] || {})[norm(s.componente).trim()] || null;
  const subItemsDe = (f, s) => state.data.asignaciones.filter((a) => subFecha(a, s) === f).sort((x, y) => x.fecha.localeCompare(y.fecha) || ordenPrio(x, y));
  // Nombre para títulos y órdenes: "Salas · Tapicería" / "Salas · Esqueletería"
  const nombreVista = () => { const S = SUBS(), s = subActual(); return state.data.nombre + (S ? ' · ' + (s ? s.nombre : S.madre) : ''); };
  function subChips(a) {
    const S = SUBS(); if (!S) return '';
    const hoy = todayISO();
    return '<div class="subchips">' + S.lista.map((s) => {
      const m = subMarca(a, s), f = subFecha(a, s);
      const cls = m ? 'ok' : a.fecha <= hoy ? 'bad' : f < hoy ? 'warn' : '';
      const tip = s.nombre + ': ' + (m ? 'listo' + (m.usuario ? ' (' + m.usuario + ' · ' + m.actualizado + ')' : '') : 'le toca el ' + dayName(f) + (cls === 'bad' ? ' · NO está listo y hoy es el día de ' + S.madre : cls === 'warn' ? ' · ya pasó su día y no está listo' : ''));
      return '<span class="sc ' + cls + '" title="' + esc(tip) + '">' + (m ? '✓' : cls === 'bad' ? '⚠' : cls === 'warn' ? '!' : '…') + ' ' + esc(s.nombre) + '</span>';
    }).join('') + '</div>';
  }
  const subFalta = (a) => { const S = SUBS(); return !!S && a.estado !== 'Terminado' && a.fecha <= todayISO() && S.lista.some((s) => !subMarca(a, s)); };
  function renderSubBar() {
    const S = SUBS(), bar = $('#subBar');
    if (!S) { state.vista = 0; bar.hidden = true; return; }
    if (state.vista && !subActual()) state.vista = 0;
    const s = subActual();
    bar.hidden = false;
    bar.innerHTML = '<button type="button" data-vista="0" class="' + (state.vista ? '' : 'on') + '">' + esc(S.madre) + '<small>orden madre</small></button>' +
      S.lista.map((x) => '<button type="button" data-vista="' + x.orden + '" class="' + (state.vista === x.orden ? 'on' : '') + '">' + esc(x.nombre) + '<small>' + x.diasAntes + ' día' + (x.diasAntes === 1 ? '' : 's') + ' antes</small></button>').join('') +
      (s ? '<span class="sub-note">Calculado desde ' + esc(S.madre) + ': aquí no se programa. Marca <b>Listo</b> o <b>adelanta</b>; para cambiar el día, mueve la orden madre.</span>' : '');
  }
  function subItemHtml(a, s, f) {
    const m = subMarca(a, s), calc = subCalc(a, s), adel = subFecha(a, s) < calc;
    const late = !m && f < todayISO();
    const parcial = a.cantidadPedido && a.cantidad < a.cantidadPedido ? ' <span class="part">(' + a.cantidad + ' de ' + a.cantidadPedido + ')</span>' : '';
    return '<div class="item sub' + (m ? ' term' : '') + (late ? ' late' : '') + '" data-sasig="' + esc(a.id) + '">' +
      '<div class="t">' + esc(a.producto) + ' ×' + a.cantidad + parcial + '</div>' +
      '<div class="s">#' + esc(a.idPedido) + ' · ' + esc(a.cliente || '') + '</div>' +
      (a.descripcion ? '<div class="s desc" title="' + esc(a.descripcion) + '">' + esc(a.descripcion) + '</div>' : '') +
      '<div class="ent ' + (late ? 'late' : 'ok') + '">Para ' + esc(SUBS().madre) + ': ' + dayName(a.fecha) + ' ' + MESES[parseISO(a.fecha).getMonth()] + (late ? ' · ⚠ atrasado' : '') + '</div>' +
      (adel ? '<div class="adel">⏩ Adelantado (le tocaba el ' + dayName(calc) + ')</div>' : '') +
      '<span class="prio-chip p-' + PRIO_CLS[prioDe(a)] + '">' + PRIO_ICO[prioDe(a)] + ' ' + prioDe(a) + '</span>' +
      '<div class="row"><button type="button" class="ptsbtn" data-adel="' + esc(a.id) + '" title="Hacerlo antes de su día">⏩ Adelantar</button>' +
      '<label title="' + esc(m ? 'Marcado por ' + (m.usuario || '—') + ' · ' + m.actualizado : 'Marcar ' + s.componente + ' listo') + '"><input type="checkbox" data-slisto="' + esc(a.id) + '"' + (m ? ' checked' : '') + '> Listo</label></div></div>';
  }
  function renderSubDays(s) {
    const today = todayISO(), c = s.capacidad || 0;
    $('#days').innerHTML = weekDates().map((f, i) => {
      const items = subItemsDe(f, s), pts = r1(items.reduce((t, a) => t + (Number(a.puntosTotal) || 0), 0));
      const listos = items.filter((a) => subMarca(a, s)).length, und = items.reduce((t, a) => t + a.cantidad, 0);
      const pct = c ? Math.min(100, (pts / c) * 100) : 0;
      let cls = c ? 'ok' : 'none', txt = c ? 'Disponible ' + r1(c - pts) + ' pts' : 'Sin capacidad en OP_Subprocesos (solo informativo)';
      if (c && pts >= c - 0.001) { cls = 'warn'; txt = 'Capacidad máxima alcanzada'; }
      if (c && pts > c + 0.001) { cls = 'bad'; txt = 'Sobrecarga +' + r1(pts - c) + ' pts: adelanta algo o mueve la orden madre'; }
      return '<div class="day' + (f === today ? ' today' : '') + '">' +
        '<div class="day-h"><div><b>' + DIAS[i] + '</b> <span>' + fmtShort(f) + '</span></div></div>' +
        '<div class="sdrop">' + (items.map((a) => subItemHtml(a, s, f)).join('') || '<p class="empty small">Nada para este día</p>') + '</div>' +
        '<div class="day-f"><div class="tot"><span>Total</span><span>' + pts + (c ? ' / ' + c : '') + ' pts</span></div>' +
        (c ? '<div class="bar ' + (cls === 'ok' ? '' : cls) + '"><i style="width:' + pct + '%"></i></div>' : '') +
        '<div class="status ' + cls + '">' + txt + '</div>' +
        '<div class="cargo-lines"><div><span>Productos</span><span>' + items.length + '</span></div><div><span>Unidades</span><span>' + und + '</span></div><div><span>Listos</span><span>' + listos + ' de ' + items.length + '</span></div></div></div></div>';
    }).join('');
  }
  function adelantar(id) {
    const a = findAsig(id), s = subActual(); if (!a || !s) return;
    const calc = subCalc(a, s), hoy = todayISO(), actual = subFecha(a, s);
    const ops = []; let d = addDays(parseISO(calc), -1);
    while (iso(d) >= hoy && ops.length < 12) { if (d.getDay() !== 0) ops.push(iso(d)); d = addDays(d, -1); }
    if (!ops.length && actual === calc) return toast('Ya no se puede adelantar: el día de ' + s.nombre + ' (' + dayName(calc) + ') es hoy o ya pasó.', true);
    $('#adelSub').textContent = s.nombre;
    $('#adelText').textContent = a.producto + ' ×' + a.cantidad + ' · #' + a.idPedido + '. ' + SUBS().madre + ' lo hace el ' + dayName(a.fecha) + '; a ' + s.nombre + ' le toca el ' + dayName(calc) + '.';
    $('#adelFecha').innerHTML = ops.map((f) => '<option value="' + f + '"' + (f === actual ? ' selected' : '') + '>' + DIAS_LARGO[parseISO(f).getDay()] + ' ' + fmtShort(f) + '</option>').join('') +
      '<option value=""' + (actual === calc ? ' selected' : '') + '>Su día normal: ' + DIAS_LARGO[parseISO(calc).getDay()] + ' ' + fmtShort(calc) + '</option>';
    const dl = $('#dlgAdel'); dl.returnValue = '';
    dl.addEventListener('close', () => {
      if (dl.returnValue !== 'ok') return;
      const v = $('#adelFecha').value;
      if ((v || calc) === actual) return;
      run('subAdelantar', { idAsignacion: id, orden: s.orden, fecha: v }, v ? a.producto + ' adelantado al ' + dayName(v) + ' en ' + s.nombre : a.producto + ' vuelve a su día en ' + s.nombre);
    }, { once: true });
    dl.showModal();
  }
  // Cupos apartados por el área comercial (OP_Reservas): ocupan capacidad hasta que se programa el pedido o se liberan.
  const resDe = (fecha) => (state.data.reservas || []).filter((r) => r.fecha === fecha);
  const resPts = (fecha) => r1(resDe(fecha).reduce((s, r) => s + (Number(r.puntosTotal) || 0), 0));
  function resHtml(r) {
    return '<div class="item resv" title="Cupo apartado por el área comercial. Cuando programes ese pedido aquí, la reserva se cierra sola.">' +
      '<div class="t">🔖 Cupo apartado · ' + esc(r.categoria) + ' ×' + r.cantidad + '</div>' +
      '<div class="s">' + esc(r.cliente) + (r.idPedido ? ' · #' + esc(r.idPedido) : ' · sin N° pedido') + '</div>' +
      '<div class="s">Asesor: ' + esc(r.asesor) + '</div>' + (r.nota ? '<div class="s"><i>' + esc(r.nota) + '</i></div>' : '') +
      '<div class="row"><b>' + r1(r.puntosTotal) + ' pts</b><span><button type="button" data-resv="Usada|' + esc(r.id) + '" title="Ya programé este pedido: libera el cupo apartado">Usada</button> ' +
      '<button type="button" data-resv="Liberada|' + esc(r.id) + '" title="Cancelar la reserva">Liberar</button></span></div></div>';
  }
  function findProduct(idDetalle) {
    for (const o of state.data.pedidos) for (const p of o.productos) if (p.idDetalle === idDetalle) return { o, p };
    return null;
  }
  const findAsig = (id) => state.data.asignaciones.find((a) => a.id === id);

  // ───────── Render ─────────
  function render() {
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.area === state.area));
    const wd = weekDates(), a = parseISO(wd[0]), b = parseISO(wd[5]);
    $('#weekLbl').textContent = 'Semana ' + a.getDate() + (a.getMonth() !== b.getMonth() ? ' ' + MESES[a.getMonth()] : '') + ' – ' + b.getDate() + ' ' + MESES[b.getMonth()] + ' ' + b.getFullYear();
    const badge = $('#modeBadge');
    badge.textContent = isDemo() ? 'MODO DEMO' : 'Conectado · ' + (state.data.generado || '');
    badge.className = 'badge' + (isDemo() ? ' demo' : '');
    renderSubBar(); renderCap(); renderOrders(); renderDays(); renderProg();
  }

  function renderCap() {
    const d = state.data, c = d.capacidad || {}, sv = subActual();
    if (sv) {
      $('#capbar').innerHTML = '<span class="pill"><b>' + esc(d.nombre + ' · ' + sv.nombre) + '</b>: trabaja ' + sv.diasAntes + ' día' + (sv.diasAntes === 1 ? '' : 's') + ' hábil' + (sv.diasAntes === 1 ? '' : 'es') + ' antes de ' + esc(SUBS().madre) +
        ' · Marca listo: <b>' + esc(sv.componente) + '</b> (se ve en En proceso)' + (sv.capacidad ? ' · Capacidad ' + sv.capacidad + ' pts/día' : '') + (sv.responsable ? ' · Responsable: ' + esc(sv.responsable) : '') + '</span>' +
        '<span class="pill muted">Nombres, días antes, capacidad y responsable se editan en la hoja OP_Subprocesos</span>';
      return;
    }
    let h = '<button type="button" class="pill btn cond-open" data-cond title="Ver y editar capacidad y puntos">⚙ Condiciones</button>';
    h += '<button type="button" class="pill btn" data-cond title="Editar"><b>' + esc(d.nombre) + '</b>: ' + (c.fija ? 'capacidad fija' : c.operarios + ' operario' + (c.operarios === 1 ? '' : 's') + ' × ' + c.meta + ' pts') +
      ' = <b>' + (c.diaria || 0) + '</b> pts/día' + (c.responsable ? ' · Responsable: ' + esc(c.responsable) : '') + '</button>';
    h += '<button type="button" class="pill btn cats" data-cond title="Editar">Puntos: ' + d.categorias.map((x) => esc(x.nombre) + ' <b>' + x.puntos + '</b>' + (x.maxDia ? ' (máx ' + x.maxDia + '/día)' : '')).join(' · ') + '</button>';
    const au = d.auto || {};
    h = '<button type="button" class="pill btn auto-btn' + (au.activa ? ' on' : '') + '" data-auto title="' + (au.activa ? 'El sistema programa solo lo que llegue, a partir del último día programado y sin pasar la capacidad. Clic para desactivar.' : 'Clic para que el sistema programe solo lo pendiente.') + '">🤖 Programación automática: <b>' + (au.activa ? 'ACTIVADA' : 'desactivada') + '</b></button>' + h;
    $('#capbar').innerHTML = h;
  }

  // ───────── Condiciones (capacidad + categorías) ─────────
  function catRow(x) {
    return '<tr data-old="' + esc(x.nombre || '') + '" data-pts="' + (x.puntos != null ? x.puntos : '') + '">' +
      '<td class="mv"><button type="button" data-up title="Subir">▲</button><button type="button" data-down title="Bajar">▼</button></td>' +
      '<td><input class="cn" type="text" value="' + esc(x.nombre || '') + '" placeholder="Nombre"></td>' +
      '<td><input class="cp" type="number" min="0" step="0.1" inputmode="decimal" value="' + (x.puntos != null ? x.puntos : '') + '"></td>' +
      '<td><input class="cm" type="number" min="0" step="1" inputmode="numeric" value="' + (x.maxDia || '') + '"></td>' +
      '<td><input class="cd" type="number" min="1" step="1" inputmode="numeric" value="' + (x.dias || 5) + '" title="Días desde que se empieza hasta que sale"></td>' +
      '<td><input class="ck" type="text" value="' + esc(x.claves || '') + '" placeholder="ej: cojin|bastidor"></td>' +
      '<td><button type="button" class="del" data-delrow title="Quitar categoría">×</button></td></tr>';
  }
  function condRes() {
    const op = +$('#cOper').value || 0, meta = +$('#cMeta').value || 0, fija = +$('#cFija').value || 0;
    $('#cRes').textContent = r1(fija > 0 ? fija : op * meta);
    $$('#cCats tr').forEach((tr) => tr.classList.toggle('changed', tr.dataset.pts !== '' && +tr.querySelector('.cp').value !== +tr.dataset.pts));
  }
  function openCond() {
    const d = state.data, c = d.capacidad || {};
    $('#condArea').textContent = d.nombre;
    $('#cOper').value = c.operarios || 0; $('#cMeta').value = c.meta || 0; $('#cFija').value = c.fija ? c.diaria : '';
    $('#cResp').value = c.responsable || ''; $('#cMails').value = c.correos || '';
    $('#cCats').innerHTML = d.categorias.map(catRow).join('');
    $('#condMsg').textContent = ''; $('#condMsg').className = 'msg';
    condRes();
    $('#dlgCond').showModal();
  }
  async function saveCond() {
    const msg = $('#condMsg');
    const categorias = $$('#cCats tr').map((tr) => ({
      nombre: tr.querySelector('.cn').value.trim(), nombreAnterior: tr.dataset.old || '',
      puntos: tr.querySelector('.cp').value, maxDia: tr.querySelector('.cm').value, claves: tr.querySelector('.ck').value.trim(),
      dias: tr.querySelector('.cd').value,
    }));
    const vacia = categorias.find((x) => !x.nombre || x.puntos === '');
    if (!categorias.length) { msg.textContent = 'Debe quedar al menos una categoría.'; msg.className = 'msg err'; return; }
    if (vacia) { msg.textContent = 'Cada categoría necesita nombre y puntos.'; msg.className = 'msg err'; return; }
    const capacidad = { operarios: $('#cOper').value, meta: $('#cMeta').value, fija: $('#cFija').value, responsable: $('#cResp').value.trim(), correos: $('#cMails').value.trim() };
    msg.textContent = 'Guardando…'; msg.className = 'msg';
    const error = await run('guardarCondiciones', { capacidad, categorias, actualizarProgramados: $('#cApply').checked }, 'Condiciones de ' + state.data.nombre + ' guardadas');
    if (!error) $('#dlgCond').close();
    else { msg.textContent = 'No se guardó: ' + error; msg.className = 'msg err'; }
  }

  function renderOrders() {
    const q = norm($('#search').value.trim());
    const onlyFree = $('#onlyFree').checked;
    const fe = $('#fEstado').value;
    const today = todayISO(), soon = iso(addDays(new Date(), 3));
    const estados = [...new Set(state.data.pedidos.map((o) => o.estado || 'Sin estado'))].sort();
    $('#fEstado').innerHTML = '<option value="">Todos los estados (' + state.data.pedidos.length + ')</option>' +
      estados.map((e) => '<option' + (e === fe ? ' selected' : '') + '>' + esc(e) + '</option>').join('');
    if (fe && !estados.includes(fe)) $('#fEstado').value = '';
    let n = 0;
    const html = state.data.pedidos.map((o) => {
      if ($('#fEstado').value && (o.estado || 'Sin estado') !== $('#fEstado').value) return '';
      const prods = o.productos.filter((p) => !onlyFree || p.pendiente > 0);
      if (!prods.length) return '';
      if (q && !norm([o.id, o.cliente, o.vendedor, ...o.productos.map((p) => p.producto + ' ' + p.descripcion)].join(' ')).includes(q)) return '';
      n++;
      const due = o.fechaEntrega ? (o.fechaEntrega < today ? 'late' : o.fechaEntrega <= soon ? 'soon' : '') : '';
      return '<div class="order"><div class="order-h"><div><span class="id">#' + esc(o.id) + '</span> <span class="cli" title="' + esc(o.cliente) + '">' + esc(o.cliente) + '</span>' +
        '<div>' + estChip(o.estado) + '</div></div>' +
        '<span class="due ' + due + '" title="Fecha de entrega">' + (o.fechaEntrega ? (due === 'late' ? 'Vencido ' : 'Entrega ') + fmtShort(o.fechaEntrega) : 'Sin fecha de entrega') + '</span></div>' +
        prods.map((p) => prodHtml(p)).join('') + '</div>';
    }).join('');
    $('#orderList').innerHTML = html || '<p class="empty">No hay pedidos pendientes' + (q ? ' con esa búsqueda' : '') + '.</p>';
    $('#ordCount').textContent = '(' + n + ')';
  }

  function prodHtml(p) {
    const done = p.pendiente <= 0;
    const sel = state.sel === p.idDetalle ? ' sel' : '';
    const opts = '<option value="">Sin clasificar</option>' + state.data.categorias.map((c) => '<option' + (c.nombre === p.categoria ? ' selected' : '') + '>' + esc(c.nombre) + '</option>').join('');
    const qty = p.programada > 0
      ? 'Cant. <b>' + p.cantidad + '</b> <span class="part">' + (done ? 'todo programado' : 'faltan ' + p.pendiente) + '</span>'
      : 'Cant. <b>' + p.cantidad + '</b>';
    return '<div class="prod' + sel + (done ? ' done' : '') + '"' + (done ? '' : ' draggable="true"') + ' data-det="' + esc(p.idDetalle) + '">' +
      '<div class="name">' + esc(p.producto) + '</div><div class="pts">' + r1(p.puntosUnit * (done ? p.cantidad : p.pendiente)) + ' pts</div>' +
      (p.descripcion ? '<div class="desc" title="' + esc(p.descripcion) + '">' + esc(p.descripcion) + '</div>' : '') +
      '<div class="meta">' + qty + ' <select data-cat="' + esc(p.idDetalle) + '" class="' + (p.categoria ? '' : 'nocat') + '" title="Categoría (define los puntos)">' + opts + '</select></div>' +
      (p.partes.length ? '<div class="meta">' + p.partes.map((x) => '<span class="chip">' + dayName(x.fecha) + ' · ' + x.cantidad + '</span>').join('') + '</div>' : '') + '</div>';
  }

  function renderDays() {
    const sv = subActual(); if (sv) return renderSubDays(sv);
    const c = cap(), today = todayISO();
    $('#days').innerHTML = weekDates().map((f, i) => {
      const items = itemsDe(f), rs = resDe(f), rp = resPts(f), pts = r1(ptsDe(f) + rp);
      const pct = c ? Math.min(100, (pts / c) * 100) : 0;
      let cls = 'ok', txt = c ? 'Disponible ' + r1(c - pts) + ' pts' : 'Sin capacidad configurada';
      if (c && pts >= c - 0.001) { cls = 'warn'; txt = 'Capacidad máxima alcanzada'; }
      if (c && pts > c + 0.001) { cls = 'bad'; txt = 'Sobrecupo +' + r1(pts - c) + ' pts'; }
      const und = items.reduce((s, a) => s + a.cantidad, 0);
      return '<div class="day' + (f === today ? ' today' : '') + '">' +
        '<div class="day-h"><div><b>' + DIAS[i] + '</b> <span>' + fmtShort(f) + '</span></div><button data-pick="' + f + '" class="primary">Asignar aquí</button></div>' +
        '<div class="drop" data-fecha="' + f + '">' + rs.map(resHtml).join('') + items.map(itemHtml).join('') + '</div>' +
        '<div class="day-f"><div class="tot"><span>Total' + (rp ? ' <small title="Incluye cupos apartados por comercial">(' + rp + ' apartados)</small>' : '') + '</span><span>' + pts + ' / ' + c + ' pts</span></div>' +
        '<div class="bar ' + (cls === 'ok' ? '' : cls) + '"><i style="width:' + pct + '%"></i></div>' +
        '<div class="status ' + cls + '">' + txt + '</div>' +
        '<div class="cargo-lines"><div><span>Productos</span><span>' + items.length + '</span></div><div><span>Unidades</span><span>' + und + '</span></div></div></div></div>';
    }).join('');
  }

  // Fecha de entrega en la tarjeta programada, comparada con el día en que se programó.
  function entregaHtml(a) {
    if (!a.fechaEntrega) return '<div class="ent none" title="El pedido no tiene fecha de entrega en AppSheet">Sin fecha de entrega</div>';
    const dias = Math.round((parseISO(a.fechaEntrega) - parseISO(a.fecha)) / 864e5);
    const cls = dias < 0 ? 'late' : dias <= 2 ? 'soon' : 'ok';
    const txt = dias < 0 ? 'tarde ' + (-dias) + ' día' + (dias === -1 ? '' : 's') : dias === 0 ? 'se entrega el mismo día' : dias <= 2 ? 'justo, ' + dias + ' día' + (dias === 1 ? '' : 's') + ' antes' : 'a tiempo';
    return '<div class="ent ' + cls + '" title="Fecha de entrega al cliente vs. día programado">' + (cls === 'late' ? '⚠ ' : '') + 'Entrega ' + dayName(a.fechaEntrega) + ' ' + MESES[parseISO(a.fechaEntrega).getMonth()] + ' · ' + txt + '</div>';
  }
  function itemHtml(a) {
    const term = a.estado === 'Terminado';
    const parcial = a.cantidadPedido && a.cantidad < a.cantidadPedido ? ' <span class="part">(' + a.cantidad + ' de ' + a.cantidadPedido + ')</span>' : '';
    return '<div class="item' + (term ? ' term' : '') + (subFalta(a) ? ' falta' : '') + '" draggable="true" data-asig="' + esc(a.id) + '">' +
      '<button class="x2" data-edit="' + esc(a.id) + '" title="Cambiar cantidad">✎</button>' +
      '<button class="x" data-del="' + esc(a.id) + '" title="Quitar del día">×</button>' +
      '<div class="t">' + esc(a.producto) + ' ×' + a.cantidad + parcial + '</div>' +
      '<div class="s">#' + esc(a.idPedido) + ' · ' + esc(a.cliente || '') + (a.usuario === 'Automático' ? ' <span class="autotag" title="Lo programó la programación automática">🤖 auto</span>' : '') + '</div>' +
      entregaHtml(a) + subChips(a) +
      '<button type="button" class="prio-chip p-' + PRIO_CLS[prioDe(a)] + '" data-prio="' + esc(a.id) + '" title="Prioridad: clic para cambiarla">' + PRIO_ICO[prioDe(a)] + ' ' + prioDe(a) + (a.prioridadManual ? '' : ' <small>auto</small>') + '</button>' +
      (a.estadoPedido ? estChip(a.estadoPedido) : '') +
      '<div class="row"><button type="button" class="ptsbtn" data-pts="' + esc(a.id) + '" title="Cambiar categoría o puntos">' + esc(a.categoria || 'Sin clasificar') + ' · <b>' + r1(a.puntosTotal) + ' pts</b>' +
      (catPts(a.categoria) !== a.puntosUnit ? ' <span class="adj" title="Puntos ajustados a mano">✱</span>' : '') + '</button>' +
      '<label title="Marcar terminado"><input type="checkbox" data-done="' + esc(a.id) + '"' + (term ? ' checked' : '') + '>✓</label></div></div>';
  }

  const catPts = (n) => { const c = state.data.categorias.find((x) => x.nombre === n); return c ? c.puntos : 0; };

  // ───────── Buscador de programados (todas las semanas) ─────────
  const matchAsig = (a, q) => norm([a.idPedido, a.cliente, a.producto, a.descripcion, a.categoria].join(' ')).includes(q);
  function renderProg() {
    const q = norm($('#pSearch').value.trim());
    const box = $('#pResults');
    $$('#days .item').forEach((el) => el.classList.remove('hit', 'dim'));
    if (!q) { box.hidden = true; $('#pCount').textContent = ''; return; }
    const hits = state.data.asignaciones.filter((a) => matchAsig(a, q)).sort((x, y) => x.fecha.localeCompare(y.fecha));
    const wd = weekDates();
    const enSemana = hits.filter((a) => a.fecha >= wd[0] && a.fecha <= wd[5]);
    const ids = new Set(hits.map((a) => a.id));
    $$('#days .item').forEach((el) => el.classList.add(ids.has(el.dataset.asig) ? 'hit' : 'dim'));
    $('#pCount').textContent = hits.length ? hits.length + ' programado' + (hits.length === 1 ? '' : 's') + ' · ' + enSemana.length + ' en esta semana' : '';
    box.innerHTML = hits.length ? hits.slice(0, 60).map((a) => {
      const sem = monday(parseISO(a.fecha)), misma = iso(sem) === iso(state.week);
      return '<button type="button" data-go="' + esc(a.id) + '"><span class="pd">' + dayName(a.fecha) + ' ' + MESES[parseISO(a.fecha).getMonth()] + '</span>' +
        '<span class="pt"><b>' + esc(a.producto) + ' ×' + a.cantidad + '</b> <span>· #' + esc(a.idPedido) + ' · ' + esc(a.cliente || '') + '</span></span>' +
        '<span class="pw">' + (misma ? 'esta semana' : 'semana del ' + sem.getDate() + ' ' + MESES[sem.getMonth()]) + '</span></button>';
    }).join('') : '<div class="none">Nada programado con “' + esc($('#pSearch').value.trim()) + '”.</div>';
    box.hidden = document.activeElement !== $('#pSearch') && !box.matches(':hover');
  }
  async function cerrarReserva(v) {
    const [estado, id] = v.split('|'), r = (state.data.reservas || []).find((x) => x.id === id); if (!r) return;
    const txt = estado === 'Usada' ? '¿Marcar como USADA la reserva de ' + r.asesor + ' (' + r.categoria + ' ×' + r.cantidad + ', ' + r.cliente + ')? Hazlo cuando ya programaste ese pedido; el cupo se libera.'
      : '¿LIBERAR la reserva de ' + r.asesor + ' (' + r.categoria + ' ×' + r.cantidad + ', ' + r.cliente + ') del ' + dayName(r.fecha) + '? El asesor la verá como Liberada.';
    if (!(await ask(estado === 'Usada' ? 'Reserva usada' : 'Liberar reserva', txt))) return;
    run('reserva', { idReserva: id, estado }, 'Reserva ' + (estado === 'Usada' ? 'marcada como usada' : 'liberada'));
  }
  function irAProgramado(id) {
    const a = findAsig(id); if (!a) return;
    state.week = monday(parseISO(a.fecha)); render();
    $('#pResults').hidden = true;
    const el = document.querySelector('#days .item[data-asig="' + CSS.escape(id) + '"]');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    }
  }

  // ───────── Puntos de un producto programado ─────────
  function editarPuntos(id) {
    const a = findAsig(id); if (!a) return;
    const d = $('#dlgPts'), sel = $('#ptsCat'), val = $('#ptsVal');
    const partes = state.data.asignaciones.filter((x) => x.idDetalle === a.idDetalle);
    const und = partes.reduce((s, x) => s + x.cantidad, 0);
    $('#ptsTitle').textContent = a.producto;
    $('#ptsText').textContent = 'Pedido #' + a.idPedido + ' · ' + (a.cliente || '') + '. El cambio aplica a ' + (partes.length > 1 ? 'sus ' + partes.length + ' partes programadas (' + und + ' unidades)' : 'este producto') + ' y recalcula la capacidad del día.';
    sel.innerHTML = state.data.categorias.map((c) => '<option value="' + esc(c.nombre) + '"' + (c.nombre === a.categoria ? ' selected' : '') + '>' + esc(c.nombre) + ' · ' + c.puntos + ' pts</option>').join('');
    if (!a.categoria) sel.insertAdjacentHTML('afterbegin', '<option value="" selected>Sin clasificar</option>');
    val.value = a.puntosUnit;
    const info = () => {
      const pu = Math.max(0, Number(val.value) || 0), base = catPts(sel.value);
      $('#ptsInfo').textContent = 'Este día: ' + r1(pu * a.cantidad) + ' pts (' + a.cantidad + ' × ' + pu + ')' + (sel.value && pu !== base ? ' · ajustado a mano (la categoría vale ' + base + ')' : '');
    };
    sel.onchange = () => { val.value = catPts(sel.value); info(); };
    val.oninput = info; info();
    d.returnValue = '';
    d.addEventListener('close', async () => {
      if (d.returnValue !== 'si') return;
      const pu = Number(val.value);
      if (!(pu >= 0)) return toast('Puntos inválidos', true);
      if (sel.value === a.categoria && pu === a.puntosUnit) return;
      const delta = (pu - a.puntosUnit) * a.cantidad;
      if (!(await checkCap(a.fecha, delta, a.producto))) return;
      run('puntos', { idDetalle: a.idDetalle, categoria: sel.value, puntosUnit: pu, producto: a.producto }, a.producto + ': ' + pu + ' pts por unidad');
    }, { once: true });
    d.showModal(); val.select();
  }

  // ───────── Acciones ─────────
  async function checkCap(fecha, addPts, producto) {
    const c = cap(), rp = resPts(fecha), nuevo = r1(ptsDe(fecha) + rp + addPts);
    if (!c || nuevo <= c + 0.001 || addPts <= 0) return true;
    return ask('Sobrecupo', 'Con “' + producto + '” el ' + dayName(fecha) + ' queda en ' + nuevo + ' de ' + c + ' puntos' + (rp ? ' (incluye ' + rp + ' pts de cupos apartados por comercial)' : '') + '. ¿Asignar igual?');
  }

  // Producto de la lista -> día (pregunta cuántas unidades si hay más de una pendiente)
  async function programarProducto(idDetalle, fecha) {
    const f = findProduct(idDetalle); if (!f) return;
    const { o, p } = f;
    if (p.pendiente <= 0) return toast('Ese producto ya está todo programado.');
    if (!p.categoria && !(await ask('Producto sin categoría', '“' + p.producto + '” no tiene categoría, así que suma 0 puntos. ¿Asignar igual?'))) return;
    let n = p.pendiente;
    if (p.pendiente > 1) {
      const libre = cap() - ptsDe(fecha);
      const cabe = p.puntosUnit > 0 ? Math.max(0, Math.min(p.pendiente, Math.floor((libre + 0.001) / p.puntosUnit))) : p.pendiente;
      const quick = [{ label: 'Todo (' + p.pendiente + ')', n: p.pendiente }];
      if (cabe > 0 && cabe < p.pendiente) quick.push({ label: 'Lo que cabe hoy (' + cabe + ')', n: cabe });
      if (p.pendiente > 2) quick.push({ label: 'Solo 1', n: 1 });
      n = await askQty({
        title: p.producto, max: p.pendiente, def: cabe > 0 ? cabe : 1, quick, pu: p.puntosUnit,
        text: 'Pedido #' + o.id + ': faltan ' + p.pendiente + ' de ' + p.cantidad + '. ¿Cuántas programas para el ' + dayName(fecha) + '? El resto queda pendiente para otro día.',
      });
      if (!n) return;
    }
    if (!(await checkCap(fecha, p.puntosUnit * n, p.producto))) return;
    run('asignar', {
      idDetalle, fecha, cantidad: n, cantidadPedido: p.cantidad, idPedido: o.id, cliente: o.cliente, fechaEntrega: o.fechaEntrega,
      producto: p.producto, descripcion: p.descripcion, categoria: p.categoria,
    }, p.producto + ' ×' + n + ' → ' + dayName(fecha));
  }

  // Parte ya programada -> otro día
  async function moverParte(id, fecha) {
    const a = findAsig(id); if (!a || a.fecha === fecha) return;
    if (!(await checkCap(fecha, a.puntosTotal, a.producto))) return;
    run('asignar', { idAsignacion: id, idDetalle: a.idDetalle, fecha, cantidad: a.cantidad, cantidadPedido: a.cantidadPedido }, a.producto + ' ×' + a.cantidad + ' → ' + dayName(fecha));
  }

  // Cambiar la cantidad de una parte
  async function editarParte(id) {
    const a = findAsig(id); if (!a) return;
    const f = findProduct(a.idDetalle);
    const total = (f && f.p.cantidad) || a.cantidadPedido || a.cantidad;
    const otras = state.data.asignaciones.filter((x) => x.idDetalle === a.idDetalle && x.id !== a.id).reduce((s, x) => s + x.cantidad, 0);
    const max = Math.max(a.cantidad, total - otras);
    if (max <= 1 && a.cantidad === 1) return toast('Este producto tiene una sola unidad; para quitarlo usa ×.');
    const n = await askQty({
      title: a.producto, max, def: a.cantidad, pu: a.puntosUnit, okLabel: 'Guardar',
      quick: [{ label: 'Todo lo disponible (' + max + ')', n: max }, { label: '1', n: 1 }],
      text: 'Pedido #' + a.idPedido + ' · ' + dayName(a.fecha) + '. Del pedido son ' + total + '; en otros días hay ' + otras + '.',
    });
    if (!n || n === a.cantidad) return;
    if (!(await checkCap(a.fecha, a.puntosUnit * (n - a.cantidad), a.producto))) return;
    run('asignar', { idAsignacion: id, idDetalle: a.idDetalle, fecha: a.fecha, cantidad: n, cantidadPedido: total }, 'Cantidad actualizada');
  }

  // ───────── Orden de producción (por área) ─────────
  function openOrders() {
    const wd = weekDates(), sv = subActual();
    const n = (f) => (sv ? subItemsDe(f, sv) : itemsDe(f)).length;
    $('#ordArea').textContent = nombreVista();
    $('#ordRange').innerHTML = wd.map((f, i) => '<option value="' + f + '|' + f + '"' + (f === todayISO() ? ' selected' : '') + '>' + DIAS[i] + ' ' + fmtShort(f) + ' (' + n(f) + ' productos)</option>').join('') +
      '<option value="' + wd[0] + '|' + wd[5] + '">Semana completa (' + wd.reduce((s, f) => s + n(f), 0) + ' productos, una hoja por día)</option>';
    // Las órdenes de subárea se imprimen desde aquí (el PDF en Drive es solo para la orden madre)
    $('#ordPdf').hidden = $('#ordMail').hidden = !!sv;
    $('#ordMsg').textContent = ''; $('#ordMsg').className = 'msg';
    $('#dlgOrders').showModal();
  }
  const ordSel = () => { const [desde, hasta] = $('#ordRange').value.split('|'); return { desde, hasta }; };

  async function genOrders(enviar) {
    const s = ordSel(), msg = $('#ordMsg');
    msg.textContent = 'Generando…'; msg.className = 'msg';
    try {
      const r = await api('generarOrdenes', { desde: s.desde, hasta: s.hasta, enviar, correos: $('#ordMails').value.trim() });
      msg.innerHTML = 'Listo: ' + r.items + ' productos. <a href="' + esc(r.url) + '" target="_blank" rel="noopener">Abrir PDF</a>' + (r.enviadaA ? ' · enviado a ' + esc(r.enviadaA) : '');
      msg.className = 'msg ok';
    } catch (e) { msg.textContent = e.message; msg.className = 'msg err'; }
  }

  // Misma plantilla que Apps Script (htmlOrden_). Si cambias una, cambia la otra.
  const FMT_DEF = { titulo: 'ORDEN DE PRODUCCIÓN', subtitulo: 'Proceso de Producción', codigo: 'PRD-FT-003', version: '1', emision: '9/09/2026', empresa: 'OSUHOME' };
  const DIAS_LARGO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const fechaCorta = (s) => { if (!s) return ''; const p = String(s).split('-'); return p.length === 3 ? (+p[2]) + '/' + (+p[1]) + '/' + p[0] : s; };

  function htmlOrden(nombre, items, c, fmt, numeros, opt) {
    opt = opt || {}; const colF = opt.colF || 'F. Entrega', valF = opt.valF || ((a) => a.fechaEntrega);
    const dias = [...new Set(items.map((a) => a.fecha))];
    return dias.map((dia) => {
      const del = items.filter((a) => a.fecha === dia).sort(ordenPrio);
      const pts = r1(del.reduce((s, a) => s + (Number(a.puntosTotal) || 0), 0));
      const rows = del.map((a, i) => '<tr class="pr-' + PRIO_CLS[prioDe(a)] + '"><td class="c">' + (i + 1) + '</td>' + celdaPrio(a) + '<td class="c">' + esc(a.idPedido) + '</td><td>' + esc(a.cliente) + '</td><td><b>' + esc(a.producto) + '</b>' +
        '</td><td>' + esc(a.descripcion) + '</td><td class="c"><b>' + a.cantidad + '</b>' + (a.cantidadPedido && a.cantidad < a.cantidadPedido ? '<br><small>(' + a.cantidad + ' de ' + a.cantidadPedido + ')</small>' : '') +
        '</td><td class="c">' + r1(a.puntosTotal) + '</td><td class="c">' + (valF(a) ? esc(fechaCorta(valF(a))) : '<small>Sin fecha</small>') + '</td><td style="width:40px"></td><td style="width:120px"></td></tr>').join('');
      return '<div class="page">' +
        '<table class="enc"><tr><td class="logo" rowspan="3"><img src="logo-osuhome.png" alt="' + esc(fmt.empresa) + '"></td><td class="tit" rowspan="2">' + esc(fmt.titulo) + ' · ' + esc(nombre.toUpperCase()) + '</td>' +
        '<td class="meta">Código: ' + esc(fmt.codigo) + '</td></tr><tr><td class="meta">Versión: ' + esc(fmt.version) + '</td></tr>' +
        '<tr><td class="sub">' + esc(fmt.subtitulo) + '</td><td class="meta">Emisión: ' + esc(fmt.emision) + '</td></tr></table>' +
        '<table class="info"><tr><td><b>Fecha:</b> ' + DIAS_LARGO[parseISO(dia).getDay()] + ' ' + fechaCorta(dia) + '</td><td><b>No. Orden:</b> ' + esc((numeros && numeros[dia]) || '—') + '</td>' +
        '<td><b>Área:</b> ' + esc(nombre) + '</td><td><b>Responsable:</b> ' + esc(c.responsable || '') + '</td><td><b>Operarios:</b> ' + (c.operarios || 0) + '</td><td><b>Puntos:</b> ' + pts + ' / ' + (c.diaria || 0) + '</td></tr></table>' + resumenPrio(del) +
        '<table class="det"><tr><th>#</th><th>Prioridad</th><th>N° Pedido</th><th>Cliente</th><th>Producto</th><th>Descripción / especificaciones</th><th>Cant.</th><th>Pts</th><th>' + esc(colF) + '</th><th>Hecho ✓</th><th>Observaciones</th></tr>' + rows +
        '<tr class="total-dia"><td colspan="6">Total del día</td><td class="c">' + del.reduce((t, a) => t + a.cantidad, 0) + '</td><td class="c">' + pts + '</td><td colspan="3"></td></tr></table>' +
        '<table class="firmas"><tr><td><span>ENTREGA PRODUCCIÓN</span></td><td><span>RECIBE ÁREA ' + esc(nombre.toUpperCase()) + '</span></td></tr></table></div>';
    }).join('');
  }

  // Número de orden: en el Sheet (OP_Ordenes) si está conectado; en demo, un contador local.
  async function numerar(dias) {
    const sv = subActual();
    if (!isDemo()) return api('numerarOrdenes', sv ? { dias, sub: sv.orden } : { dias });
    const st = demoStore(); st.ord = st.ord || { max: 0, map: {} };
    const out = {};
    dias.forEach((d) => { const k = state.area + (sv ? ':' + sv.orden : '') + '|' + d.fecha; if (!st.ord.map[k]) st.ord.map[k] = ++st.ord.max; out[d.fecha] = st.ord.map[k]; });
    demoSave(st); return out;
  }

  async function previewOrders() {
    const s = ordSel(), d = state.data, sv = subActual();
    const base = sv ? d.asignaciones.map((a) => Object.assign({}, a, { fechaMadre: a.fecha, fecha: subFecha(a, sv) })) : d.asignaciones;
    const items = base.filter((a) => a.fecha >= s.desde && a.fecha <= s.hasta)
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.idPedido).localeCompare(String(b.idPedido)));
    if (!items.length) { $('#ordMsg').textContent = 'No hay productos programados en ese rango.'; $('#ordMsg').className = 'msg err'; return; }
    const dias = [...new Set(items.map((a) => a.fecha))].map((f) => { const del = items.filter((a) => a.fecha === f); return { fecha: f, items: del.length, puntos: r1(del.reduce((t, a) => t + (Number(a.puntosTotal) || 0), 0)) }; });
    let numeros = {};
    try { numeros = await numerar(dias); } catch (e) { toast('No se pudo asignar el número de orden: ' + e.message, true); }
    $('#prvTitle').textContent = 'Vista previa de la orden'; $('#prvHint').textContent = 'Carta horizontal · una hoja por día';
    setPageSize('size: letter landscape; margin: 10mm;');
    const c = sv ? { responsable: sv.responsable, operarios: '—', diaria: sv.capacidad || '—' } : Object.assign({}, d.capacidad || {}, SUBS() && SUBS().responsableMadre ? { responsable: SUBS().responsableMadre } : {});
    $('#printPages').innerHTML = htmlOrden(nombreVista(), items, c, Object.assign({}, FMT_DEF, d.formato || {}), numeros, sv ? { colF: 'Para ' + SUBS().madre, valF: (a) => a.fechaMadre } : null);
    $('#dlgOrders').close();
    $('#printArea').classList.add('show');
    document.body.classList.add('previewing');
  }
  function closePreview() { $('#printArea').classList.remove('show'); document.body.classList.remove('previewing'); }
  function doPrint() { try { window.print(); } catch (e) { /* visor sin impresión */ } setTimeout(() => toast('Si no se abrió la impresión, este visor no lo permite: usa la página de GitHub Pages.'), 400); }

  // ───────── Control: cruce AppSheet ↔ programación ↔ órdenes ─────────
  const SIT = { sin: 'Sin programar', parcial: 'Parcial', programado: 'Programado (sin orden)', enorden: 'En orden' };
  const SIT_K = { sin: 'Sin programar', parcial: 'Parcial', programado: 'Sin orden', enorden: 'En orden' };
  const SIT_ORD = ['sin', 'parcial', 'programado', 'enorden'];
  const AREA_N = { salas: 'Salas', colchones: 'Colchones', basecamas: 'Base camas', espumas: 'Espumas' };
  const ctl = { data: null, sit: 'pendiente' };

  // Misma lógica que cruce_() del Apps Script, sobre los datos demo.
  function demoCruce() {
    const st = demoStore(); const map = (st.ord && st.ord.map) || {};
    const hoy = todayISO();
    const areas = Object.keys(AREA_N).map((area) => {
      const d = demoApi({ action: 'datos', area });
      const filas = [];
      const r = { pedidos: d.pedidos.length, productos: 0, unidades: 0, unidadesProgramadas: 0, sin: 0, parcial: 0, programado: 0, enorden: 0, pedidosCompletos: 0, vencidosSinProgramar: 0, puntosPendientes: 0 };
      d.pedidos.forEach((o) => {
        let peor = 3;
        o.productos.forEach((pr) => {
          const partes = pr.partes.map((x) => ({ fecha: x.fecha, cantidad: x.cantidad, noOrden: map[area + '|' + x.fecha] || null }));
          let sit = 'sin';
          if (pr.programada > 0 && pr.programada < pr.cantidad) sit = 'parcial';
          else if (pr.programada >= pr.cantidad) sit = partes.every((x) => x.noOrden) ? 'enorden' : 'programado';
          peor = Math.min(peor, SIT_ORD.indexOf(sit));
          r.productos++; r[sit]++; r.unidades += pr.cantidad; r.unidadesProgramadas += Math.min(pr.programada, pr.cantidad);
          r.puntosPendientes += pr.pendiente * pr.puntosUnit;
          if (sit === 'sin' && o.fechaEntrega && o.fechaEntrega < hoy) r.vencidosSinProgramar++;
          filas.push({ area, areaNombre: d.nombre, idPedido: o.id, cliente: o.cliente, estado: o.estado, fechaEntrega: o.fechaEntrega, idDetalle: pr.idDetalle,
            producto: pr.producto, descripcion: pr.descripcion, cantidad: pr.cantidad, programada: pr.programada, pendiente: pr.pendiente, categoria: pr.categoria, partes, situacion: sit });
        });
        if (peor >= 2) r.pedidosCompletos++;
      });
      r.puntosPendientes = r1(r.puntosPendientes);
      r.porcentaje = r.unidades ? Math.round(r.unidadesProgramadas / r.unidades * 100) : 100;
      return { area, nombre: d.nombre, resumen: r, filas };
    });
    return { areas, generado: new Date().toLocaleString(), hoy };
  }

  async function loadCruce(escribirHoja) {
    $('#ctlRows').innerHTML = '<tr><td colspan="11" class="muted">Calculando cruce…</td></tr>';
    try {
      ctl.data = isDemo() ? demoCruce() : await api('cruce', { escribirHoja: !!escribirHoja });
      renderCruce(); updateCtlBadge();
      if (escribirHoja) toast('Hoja OP_Cruce actualizada en el Sheet');
    } catch (e) {
      $('#ctlRows').innerHTML = '<tr><td colspan="11" class="err">No se pudo calcular el cruce: ' + esc(e.message) + '</td></tr>';
      toast(e.message, true);
    }
  }
  function updateCtlBadge() {
    if (!ctl.data) return;
    const n = ctl.data.areas.reduce((s, a) => s + a.resumen.sin + a.resumen.parcial, 0);
    const b = $('#ctlBadge'); b.hidden = !n; b.textContent = n;
    b.title = n + ' productos de AppSheet sin programar o incompletos';
  }
  function openControl() {
    $('#ctlArea').classList.add('show'); document.body.classList.add('controlling');
    $('#ctlSheet').hidden = isDemo();
    loadCruce(false);
  }
  function closeControl() { $('#ctlArea').classList.remove('show'); document.body.classList.remove('controlling'); }

  function renderCruce() {
    const D = ctl.data; if (!D) return;
    $('#ctlGen').textContent = 'Cruce de AppSheet con la programación y las órdenes · calculado ' + D.generado + (isDemo() ? ' · datos demo' : '');
    $('#ctlKpis').innerHTML = D.areas.map((a) => {
      const r = a.resumen, tot = r.productos || 1;
      return '<div class="kpi"><h3>' + esc(a.nombre) + '<span class="muted">' + r.pedidos + ' pedidos · ' + r.productos + ' productos</span></h3>' +
        '<div class="pct">' + r.porcentaje + '%<small>de las unidades pedidas ya programadas (' + r.unidadesProgramadas + ' de ' + r.unidades + ')</small></div>' +
        '<div class="bar">' + SIT_ORD.map((s) => '<i class="c-' + s + '" style="width:' + (r[s] / tot * 100) + '%" title="' + SIT[s] + ': ' + r[s] + '"></i>').join('') + '</div>' +
        '<div class="nums">' + SIT_ORD.map((s) => '<button class="c-' + s + '" data-ka="' + a.area + '" data-ks="' + s + '"><b>' + r[s] + '</b><span>' + SIT_K[s] + '</span></button>').join('') + '</div>' +
        (r.sin + r.parcial ? '<div class="alert">⚠ Falta mandar a producir ' + (r.sin + r.parcial) + ' producto' + (r.sin + r.parcial === 1 ? '' : 's') + ' (' + r.puntosPendientes + ' pts)' +
          (r.vencidosSinProgramar ? ' · ' + r.vencidosSinProgramar + ' con fecha de entrega vencida' : '') + '</div>'
          : '<div class="ok">✓ Todo lo pedido en AppSheet está programado</div>') + '</div>';
    }).join('');

    const filas = D.areas.flatMap((a) => a.filas);
    const cnt = (f) => filas.filter(f).length;
    const chips = [['pendiente', 'Falta programar (sin + parcial)', (x) => x.situacion === 'sin' || x.situacion === 'parcial'],
      ['programado', SIT.programado, (x) => x.situacion === 'programado'], ['enorden', SIT.enorden, (x) => x.situacion === 'enorden'], ['', 'Todos', () => true]];
    $('#ctlSit').innerHTML = chips.map((c) => '<button data-sit="' + c[0] + '" class="' + (ctl.sit === c[0] ? 'on' : '') + '">' + esc(c[1]) + ' (' + cnt(c[2]) + ')</button>').join('');
    const fSit = chips.find((c) => c[0] === ctl.sit)[2];
    const fa = $('#ctlAreaSel').value, q = norm($('#ctlQ').value.trim()), venc = $('#ctlVenc').checked;
    const rows = filas.filter((x) => fSit(x) && (!fa || x.area === fa) && (!venc || (x.fechaEntrega && x.fechaEntrega < D.hoy && x.situacion !== 'enorden')) &&
      (!q || norm([x.idPedido, x.cliente, x.producto, x.descripcion, x.estado].join(' ')).includes(q)))
      .sort((x, y) => SIT_ORD.indexOf(x.situacion) - SIT_ORD.indexOf(y.situacion) || (x.fechaEntrega || '9999').localeCompare(y.fechaEntrega || '9999'));
    $('#ctlCount').textContent = rows.length + ' producto' + (rows.length === 1 ? '' : 's');
    $('#ctlRows').innerHTML = rows.map((x) => {
      const vencido = x.fechaEntrega && x.fechaEntrega < D.hoy && x.situacion !== 'enorden';
      return '<tr class="' + (vencido ? 'venc' : '') + '"><td>' + esc(x.areaNombre) + '</td><td><b>#' + esc(x.idPedido) + '</b></td><td>' + esc(x.cliente) + '</td>' +
        '<td><span class="est ' + estCls(x.estado) + '">' + esc(x.estado) + '</span></td><td class="fe">' + fmtShort(x.fechaEntrega) + (vencido ? ' ⚠' : '') + '</td>' +
        '<td>' + esc(x.producto) + (x.descripcion ? '<div class="muted" style="font-size:11px">' + esc(x.descripcion) + '</div>' : '') + '</td>' +
        '<td class="num">' + x.cantidad + '</td><td class="num">' + x.programada + ' / ' + x.cantidad + '</td>' +
        '<td class="dias">' + (x.partes.length ? x.partes.map((p) => '<span>' + dayName(p.fecha) + ' ' + MESES[parseISO(p.fecha).getMonth()] + ' ×' + p.cantidad + (p.noOrden ? ' · <b>OP ' + p.noOrden + '</b>' : ' · sin orden') + '</span>').join('') : '—') + '</td>' +
        '<td><span class="sit ' + x.situacion + '">' + SIT[x.situacion] + '</span></td>' +
        '<td><button class="go ghost" data-goa="' + x.area + '" data-gop="' + esc(x.idPedido) + '" data-gof="' + (x.partes[0] ? x.partes[0].fecha : '') + '">' + (x.situacion === 'sin' || x.situacion === 'parcial' ? 'Programar →' : 'Ver →') + '</button></td></tr>';
    }).join('') || '<tr><td colspan="11" class="muted">Nada que mostrar con estos filtros.</td></tr>';
  }

  // Lleva al pedido: cambia de área, filtra la lista por el número y, si ya tiene días, salta a esa semana.
  async function irAPedido(area, idPedido, fecha) {
    closeControl();
    $('#search').value = idPedido; $('#onlyFree').checked = false; $('#fEstado').value = '';
    if (fecha) state.week = monday(parseISO(fecha));
    if (area !== state.area || !state.data) { state.area = area; state.vista = 0; state.data = null; await load(); } else { state.vista = 0; render(); }
    renderOrders();
  }

  // ───────── Control de remisiones (pedidos producidos ↔ Repositorio remisiones) ─────────
  const REM = { sinrem: 'Sin remisión', hoy: 'Producción hoy · sin remisión', enprod: 'Aún en producción', anticipada: 'Remisión anticipada', conrem: 'Con remisión' };
  const REM_ORD = ['sinrem', 'hoy', 'enprod', 'anticipada', 'conrem'];
  const REM_TXT = { sinrem: 'ya se produjo y no hay remisión', hoy: 'se produce hoy: falta remisión de salida', enprod: 'sus días aún no llegan', anticipada: 'remisión hecha antes de la producción', conrem: 'remisión registrada' };
  const remCls = (s) => s;
  const rem = { data: null, sit: 'alerta' };
  const nid = (x) => String(x == null ? '' : x).trim().replace(/^0+(?=\d)/, '');
  const LINEA = { salas: /sala/, colchones: /colch/, basecamas: /base|cama/, espumas: /espum/ };

  // Misma lógica que controlRemisiones_() del Apps Script, con los datos demo.
  function demoRemisiones() {
    const st = demoStore(); const hoy = todayISO();
    const rems = (window.DEMO_REMISIONES || []).map((r) => {
      const porId = String(r.id).split(/[,;\/y&\s]+/).map((x) => x.trim()).filter((x) => /^\d+(-\d+)?$/.test(x)).map((x) => nid(x.replace(/-\d+$/, '')));
      const porCom = []; const re = /O\.?\s*P\.?\s*(?:#|No\.?|N°)?\s*(\d{2,7})/gi; let m;
      while ((m = re.exec(r.comentarios || ''))) if (!porId.includes(nid(m[1]))) porCom.push(nid(m[1]));
      return Object.assign({}, r, { pedidos: porId, pedidosComentario: porCom });
    });
    const usadas = {}, existen = {}, filas = [];
    Object.keys(AREA_N).forEach((area) => {
      const ped = {};
      window.DEMO[area].pedidos.forEach((o) => { existen[nid(o.id)] = true; const v = String(o.estado || '').split(',').map((x) => x.trim()).filter(String); ped[nid(o.id)] = { cliente: o.cliente, estado: v.length ? v[v.length - 1] : 'Sin estado', fechaEntrega: o.fechaEntrega }; });
      const por = {};
      ((st.asig || {})[area] || []).forEach((a) => {
        const o = (por[nid(a.idPedido)] = por[nid(a.idPedido)] || { dias: {}, productos: 0, unidades: 0, cliente: a.cliente });
        o.dias[a.fecha] = (o.dias[a.fecha] || 0) + a.cantidad; o.productos++; o.unidades += a.cantidad;
      });
      Object.keys(por).forEach((id) => {
        const o = por[id], p = ped[id] || {}, dias = Object.keys(o.dias).sort();
        const deLinea = (r) => !r.linea || LINEA[area].test(norm(r.linea));
        const propias = rems.filter((r) => r.pedidos.includes(id) && deLinea(r));
        const todas = propias.concat(rems.filter((r) => r.pedidosComentario.includes(id) && deLinea(r)));
        todas.forEach((r) => (usadas[r.id] = true));
        const emit = (st.remEmit || []).filter((e) => e.area === area && e.idPedido === id);
        const ultima = todas.map((r) => r.fecha).concat(emit.map((e) => e.fecha)).sort().pop() || '';
        const prod = dias.filter((d) => d <= hoy);
        const sit = todas.length || emit.length ? (dias.some((d) => d > ultima) ? 'anticipada' : 'conrem') : !prod.length ? 'enprod' : prod.every((d) => d === hoy) ? 'hoy' : 'sinrem';
        filas.push({ area, areaNombre: AREA_N[area], idPedido: id, cliente: p.cliente || o.cliente, estado: p.estado || 'No está en la hoja de pedidos', fechaEntrega: p.fechaEntrega || '',
          dias: dias.map((d) => ({ fecha: d, cantidad: o.dias[d] })), primerDia: dias[0], unidades: o.unidades,
          remisiones: todas.map((r) => ({ id: r.id, fecha: r.fecha, foto: !!r.foto, comentarios: r.comentarios, porComentario: !propias.includes(r) })),
          emitidas: emit.map((e) => ({ no: e.no, fecha: e.fecha, unidades: e.unidades })),
          diasSinRemision: prod.length && !todas.length && !emit.length ? Math.round((parseISO(hoy) - parseISO(prod[0])) / 864e5) : 0, situacion: sit });
      });
    });
    const resumen = {}; REM_ORD.forEach((k) => (resumen[k] = filas.filter((f) => f.situacion === k).length));
    const sinPedido = rems.filter((r) => !usadas[r.id] && !r.pedidos.concat(r.pedidosComentario).some((x) => existen[x]));
    return { filas, resumen, sinPedido, totalRemisiones: rems.length, generado: new Date().toLocaleString(), hoy };
  }

  async function loadRem(escribirHoja) {
    $('#remRows').innerHTML = '<tr><td colspan="9" class="muted">Revisando remisiones…</td></tr>';
    try {
      rem.data = isDemo() ? demoRemisiones() : await api('remisiones', { escribirHoja: !!escribirHoja });
      renderRem(); updateRemBadge();
      if (escribirHoja) toast('Hoja OP_Remisiones actualizada en el Sheet');
    } catch (e) {
      $('#remRows').innerHTML = '<tr><td colspan="9" class="err">No se pudo revisar: ' + esc(e.message) + '</td></tr>';
      toast(e.message, true);
    }
  }
  function updateRemBadge() {
    if (!rem.data) return;
    const n = rem.data.resumen.sinrem;
    const b = $('#remBadge'); b.hidden = !n; b.textContent = n; b.title = n + ' pedidos producidos sin remisión completa';
  }
  function openRem() { $('#remArea').classList.add('show'); document.body.classList.add('controlling'); $('#remSheet').hidden = isDemo(); loadRem(false); }
  function closeRem() { $('#remArea').classList.remove('show'); document.body.classList.remove('controlling'); }

  function renderRem() {
    const D = rem.data; if (!D) return;
    $('#remGen').textContent = D.totalRemisiones + ' remisiones leídas · calculado ' + D.generado + (isDemo() ? ' · datos demo' : '');
    const r = D.resumen;
    $('#remKpis').innerHTML = REM_ORD.map((s) => '<button class="c-' + remCls(s) + (rem.sit === s ? ' on' : '') + '" data-rs="' + s + '"><b>' + r[s] + '</b><span>' + REM[s] + '</span><small>' + REM_TXT[s] + '</small></button>').join('');
    const chips = [['alerta', 'Falta remisión (' + (r.sinrem + r.hoy) + ')'], ['', 'Todos (' + D.filas.length + ')']].concat(REM_ORD.map((s) => [s, REM[s] + ' (' + r[s] + ')']));
    $('#remSit').innerHTML = chips.map((c) => '<button data-rs="' + c[0] + '" class="' + (rem.sit === c[0] ? 'on' : '') + '">' + esc(c[1]) + '</button>').join('');
    const fa = $('#remAreaSel').value, q = norm($('#remQ').value.trim());
    const okSit = (x) => (rem.sit === 'alerta' ? ['sinrem', 'hoy'].includes(x.situacion) : !rem.sit || x.situacion === rem.sit);
    const rows = D.filas.filter((x) => okSit(x) && (!fa || x.area === fa) && (!q || norm([x.idPedido, x.cliente, x.estado, ...x.remisiones.map((y) => y.id + ' ' + y.comentarios)].join(' ')).includes(q)))
      .sort((x, y) => REM_ORD.indexOf(x.situacion) - REM_ORD.indexOf(y.situacion) || String(x.primerDia).localeCompare(String(y.primerDia)));
    $('#remCount').textContent = rows.length + ' pedido' + (rows.length === 1 ? '' : 's');
    const dl = (f) => dayName(f) + ' ' + MESES[parseISO(f).getMonth()];
    $('#remRows').innerHTML = rows.map((x) => '<tr><td>' + esc(x.areaNombre) + '</td><td><b>#' + esc(x.idPedido) + '</b></td><td>' + esc(x.cliente) + '</td>' +
      '<td><span class="est ' + estCls(x.estado) + '">' + esc(x.estado) + '</span></td><td>' + (x.fechaEntrega ? fmtShort(x.fechaEntrega) : '<span class="muted">Sin fecha</span>') + '</td>' +
      '<td class="dias">' + x.dias.map((d) => '<span>' + dl(d.fecha) + ' ×' + d.cantidad + '</span>').join('') + '</td>' +
      '<td class="rem">' + (x.emitidas || []).map((y) => '<span class="emit">🧾 <b>No. ' + String(y.no).padStart(4, '0') + '</b> · ' + fmtShort(y.fecha) + ' <i class="muted">(impresa aquí)</i></span>').join('') + (x.remisiones.length ? x.remisiones.map((y) => '<span><b>' + esc(y.id) + '</b> · ' + fmtShort(y.fecha) + (y.foto ? ' 📷' : '') + (y.porComentario ? ' <i class="muted">(por comentario)</i>' : '') +
        (y.comentarios ? '<br><span class="com">' + esc(y.comentarios) + '</span>' : '') + '</span>').join('') : (x.emitidas || []).length ? '' : x.diasSinRemision ? '<span class="warn">No tiene remisión · ' + x.diasSinRemision + ' día' + (x.diasSinRemision === 1 ? '' : 's') + '</span>' : '<span class="muted">—</span>') + '</td>' +
      '<td><span class="sit ' + remCls(x.situacion) + '">' + REM[x.situacion] + '</span></td>' +
      '<td style="white-space:nowrap"><button class="go primary" data-remi="' + x.area + '|' + esc(x.idPedido) + '" title="Generar e imprimir la remisión con los datos del cliente">🧾 Remisión</button><button class="go ghost" data-goa="' + x.area + '" data-gop="' + esc(x.idPedido) + '" data-gof="' + (x.primerDia || '') + '">Ver →</button></td></tr>').join('') ||
      '<tr><td colspan="9" class="muted">' + (rem.sit === 'alerta' ? '✓ Todo lo producido tiene su remisión.' : 'Nada que mostrar con estos filtros.') + '</td></tr>';
    const o = D.sinPedido || [];
    $('#remOrf').hidden = !o.length;
    $('#remOrf summary').textContent = 'Remisiones sin pedido de ninguna área (' + o.length + '): sin código, retal u otros';
    $('#remOrfRows').innerHTML = o.map((y) => '<tr><td>' + esc(y.id) + '</td><td>' + fmtShort(y.fecha) + '</td><td>' + esc(y.linea) + '</td><td>' + esc(y.cliente) + '</td><td>' + esc(y.comentarios) + '</td></tr>').join('');
  }

  // ───────── Remisión de salida: formulario + impresión (formato del talonario) ─────────
  const EMP_DEF = { nit: '901.488.131', direccion: 'Bogotá: Calle 20 C No. 104 A - 27', telefono: '310 762 0068', web: 'osuhome.co' };
  const money = (n) => (Number(n) ? '$ ' + Math.round(Number(n)).toLocaleString('es-CO') : '');
  let remCur = null;

  function demoDatosRemision(area, idPedido) {
    const id = nid(idPedido);
    const o = window.DEMO[area].pedidos.find((x) => nid(x.id) === id);
    if (!o) throw new Error('No encuentro el pedido ' + id + ' en ' + AREA_N[area] + '.');
    const st = demoStore(); const asig = (st.asig || {})[area] || [];
    const cl = (window.DEMO_CLIENTES || []).find((c) => norm(c.nombre) === norm(o.cliente));
    const emit = (st.remEmit || []);
    return { area, areaNombre: AREA_N[area], pedido: { id, cliente: o.cliente, medioPago: o.medioPago || '', comentarios: o.comentarios || '', fechaEntrega: o.fechaEntrega, estado: o.estado },
      cliente: cl ? { cedula: cl.cedula, celular: cl.celular, direccion: cl.direccion, ciudad: cl.ciudad, encontrado: true } : { cedula: '', celular: '', direccion: '', ciudad: '', encontrado: false },
      productos: o.productos.map((p) => { const partes = asig.filter((a) => a.idDetalle === p.idDetalle); return { idDetalle: p.idDetalle, producto: p.producto, descripcion: p.descripcion, cantidad: p.cantidad, valor: p.valor || 0,
        programada: partes.reduce((s, a) => s + a.cantidad, 0), dias: partes.map((a) => ({ fecha: a.fecha, cantidad: a.cantidad, estado: a.estado })) }; }),
      siguiente: emit.reduce((m, e) => Math.max(m, e.no), 0) + 1, emitidas: emit.filter((e) => e.area === area && e.idPedido === id), empresa: EMP_DEF, hoy: todayISO() };
  }

  async function abrirRemision(area, idPedido) {
    try {
      const d = isDemo() ? demoDatosRemision(area, idPedido) : await api('datosRemision', { area, idPedido });
      remCur = d;
      const c = d.cliente, p = d.pedido;
      $('#rTitle').textContent = d.areaNombre + ' · pedido #' + p.id;
      $('#rInfo').innerHTML = (c.encontrado ? '✓ Datos del cliente traídos de la hoja Clientes.' : '⚠ El cliente no está en la hoja Clientes: completa los datos a mano.') +
        (d.emitidas.length ? ' Ya se imprimió: ' + d.emitidas.map((e) => 'No. ' + e.no + ' (' + fmtShort(e.fecha) + ')').join(', ') + '.' : '') +
        ' Revisa y corrige lo necesario antes de imprimir.';
      $('#rNo').value = d.siguiente; $('#rFecha').value = d.hoy || todayISO();
      $('#rCliente').value = p.cliente || ''; $('#rCedula').value = c.cedula || ''; $('#rTel').value = c.celular || '';
      $('#rDir').value = c.direccion || ''; $('#rBarrio').value = c.ciudad || ''; $('#rPago').value = p.medioPago || '';
      $('#rObs').value = 'Pedido #' + p.id + (p.comentarios ? ' · ' + p.comentarios : '');
      $('#rEntrega').value = cfg.user || ''; $('#rRecibe').value = '';
      $('#rItems').innerHTML = d.productos.map((x) => remRow({ incluir: true, cantidad: x.cantidad, descripcion: x.producto + (x.descripcion ? ' · ' + x.descripcion : ''), unitario: x.valor || '',
        prog: x.programada ? x.programada + ' de ' + x.cantidad + ' · ' + x.dias.map((y) => dayName(y.fecha) + (y.estado === 'Terminado' ? ' ✓' : '')).join(', ') : 'Sin programar' })).join('');
      $('#rValores').checked = d.productos.some((x) => x.valor > 0);
      remTotal(); $('#rMsg').textContent = ''; $('#rMsg').className = 'msg';
      $('#dlgRem').showModal();
    } catch (e) { toast(e.message, true); return e.message; }
    return '';
  }
  function remRow(x) {
    return '<tr class="' + (x.incluir ? '' : 'off') + '"><td><input type="checkbox" class="ri-i"' + (x.incluir ? ' checked' : '') + '></td>' +
      '<td><input type="number" class="ri-c" min="0" step="1" value="' + esc(x.cantidad) + '"></td>' +
      '<td><input type="text" class="ri-d" value="' + esc(x.descripcion) + '"></td>' +
      '<td><input type="number" class="ri-u" min="0" step="100" value="' + esc(x.unitario) + '"></td>' +
      '<td class="num ri-t"></td><td class="prg">' + esc(x.prog || '') + '</td></tr>';
  }
  function remItems() {
    return $$('#rItems tr').filter((tr) => tr.querySelector('.ri-i').checked).map((tr) => ({ cantidad: +tr.querySelector('.ri-c').value || 0, descripcion: tr.querySelector('.ri-d').value.trim(), unitario: +tr.querySelector('.ri-u').value || 0 }))
      .filter((x) => x.cantidad > 0 && x.descripcion);
  }
  function remTotal() {
    $$('#rItems tr').forEach((tr) => { tr.classList.toggle('off', !tr.querySelector('.ri-i').checked); tr.querySelector('.ri-t').textContent = money((+tr.querySelector('.ri-c').value || 0) * (+tr.querySelector('.ri-u').value || 0)); });
    $('#rTotal').textContent = money(remItems().reduce((s, x) => s + x.cantidad * x.unitario, 0));
  }

  function htmlRemision(r, emp) {
    const filas = r.items.map((x) => '<tr><td class="rm-c">' + x.cantidad + '</td><td>' + esc(x.descripcion) + '</td><td class="rm-n">' + (r.valores ? money(x.unitario) : '') + '</td><td class="rm-n">' + (r.valores ? money(x.cantidad * x.unitario) : '') + '</td></tr>').join('');
    const vacias = Math.max(0, 7 - r.items.length);
    const relleno = Array.from({ length: vacias }, () => '<tr><td class="rm-c"></td><td></td><td class="rm-n"></td><td class="rm-n"></td></tr>').join('');
    const total = r.items.reduce((s, x) => s + x.cantidad * x.unitario, 0);
    const copia = (etq) => '<div class="rm-copia">' +
      '<div class="rm-top"><div class="rm-lg"><img src="logo-osuhome.png" alt="Osuhome"><small>NIT. ' + esc(emp.nit) + '</small></div>' +
      '<div class="rm-emp"><b>' + esc(emp.web) + '</b><span>' + esc(emp.direccion) + '</span><span>Cel.: ' + esc(emp.telefono) + '</span></div>' +
      '<div class="rm-num"><div>REMISIÓN</div><span>' + String(r.numero).padStart(4, '0') + '</span></div></div>' +
      '<table class="rm-cli"><tr><td colspan="2"><b>CLIENTE:</b>' + esc(r.cliente) + '</td><td><b>NIT. O C.C.:</b>' + esc(r.cedula) + '</td><td><b>FECHA:</b>' + esc(fechaCorta(r.fecha)) + '</td></tr>' +
      '<tr><td colspan="3"><b>DIRECCIÓN:</b>' + esc(r.direccion) + '</td><td><b>BARRIO:</b>' + esc(r.barrio) + '</td></tr>' +
      '<tr><td colspan="3"><b>TELÉFONO:</b>' + esc(r.telefono) + '</td><td><b>FORMA DE PAGO:</b>' + esc(r.formaPago) + '</td></tr></table>' +
      '<table class="rm-det"><colgroup><col style="width:52px"><col><col style="width:105px"><col style="width:105px"></colgroup><tr><th>CANT.</th><th>DESCRIPCIÓN</th><th>VR. UNITARIO</th><th>VR. TOTAL</th></tr>' + filas + relleno +
      '<tr class="rm-tot"><td class="rm-c">' + r.items.reduce((s, x) => s + x.cantidad, 0) + '</td><td>Total unidades</td><td class="rm-n">' + (r.valores ? 'TOTAL' : '') + '</td><td class="rm-n">' + (r.valores ? money(total) : '') + '</td></tr></table>' +
      '<div class="rm-obs"><b>OBSERVACIONES:</b> ' + esc(r.observaciones) + '</div>' +
      '<table class="rm-fir"><tr><td><b>ENTREGA</b><i>Firma: ' + esc(r.entrega) + '</i>C.C. / NIT.</td><td><b>RECIBE</b><i>Firma: ' + esc(r.recibe) + '</i>C.C. / NIT.</td><td><b>RECIBIDO:</b><i>Firma:</i>C.C.</td></tr></table>' +
      '<span class="rm-etq">' + etq + '</span></div>';
    return '<div class="page rem-page"><div class="remision">' + copia('ORIGINAL') + copia('COPIA') + '</div></div>';
  }
  function setPageSize(css) { let s = document.getElementById('pageSize'); if (!s) { s = document.createElement('style'); s.id = 'pageSize'; document.head.appendChild(s); } s.textContent = '@media print { @page { ' + css + ' } }'; }

  async function imprimirRemision() {
    const msg = $('#rMsg'), d = remCur; if (!d) return;
    const items = remItems();
    if (!items.length) { msg.textContent = 'Incluye al menos un producto con cantidad.'; msg.className = 'msg err'; return; }
    if (!$('#rCliente').value.trim()) { msg.textContent = 'Falta el nombre del cliente.'; msg.className = 'msg err'; return; }
    const r = { area: d.area, idPedido: d.pedido.id, pedido: d.pedido.id, numero: +$('#rNo').value || 0, fecha: $('#rFecha').value || todayISO(), cliente: $('#rCliente').value.trim(),
      cedula: $('#rCedula').value.trim(), telefono: $('#rTel').value.trim(), direccion: $('#rDir').value.trim(), barrio: $('#rBarrio').value.trim(), formaPago: $('#rPago').value.trim(),
      items, valores: $('#rValores').checked, observaciones: $('#rObs').value.trim(), entrega: $('#rEntrega').value.trim(), recibe: $('#rRecibe').value.trim() };
    $('#rPrint').disabled = true; msg.textContent = 'Guardando remisión…'; msg.className = 'msg';
    try {
      let numero;
      if (isDemo()) {
        const st = demoStore(); st.remEmit = st.remEmit || [];
        if (r.numero && st.remEmit.some((e) => e.no === r.numero && e.idPedido !== nid(r.idPedido))) throw new Error('La remisión ' + r.numero + ' ya existe para otro pedido. Deja el número vacío para usar el siguiente.');
        numero = r.numero || st.remEmit.reduce((m, e) => Math.max(m, e.no), 0) + 1;
        st.remEmit = st.remEmit.filter((e) => e.no !== numero).concat([{ no: numero, area: r.area, idPedido: nid(r.idPedido), cliente: r.cliente, fecha: r.fecha, unidades: items.reduce((s, x) => s + x.cantidad, 0) }]);
        demoSave(st);
      } else numero = (await api('guardarRemision', { remision: r })).numero;
      r.numero = numero;
      $('#dlgRem').close();
      $('#prvTitle').textContent = 'Remisión No. ' + String(numero).padStart(4, '0') + ' · pedido #' + r.idPedido;
      $('#prvHint').textContent = 'Carta vertical · original y copia en la misma hoja';
      setPageSize('size: letter portrait; margin: 8mm;');
      $('#printPages').innerHTML = htmlRemision(r, Object.assign({}, EMP_DEF, d.empresa || {}));
      $('#printArea').classList.add('show'); document.body.classList.add('previewing');
      if ($('#remArea').classList.contains('show')) loadRem(false);
    } catch (e) { msg.textContent = e.message; msg.className = 'msg err'; }
    finally { $('#rPrint').disabled = false; }
  }

  // ───────── Reporte de programación por periodo ─────────
  function repRango(v) {
    const t = new Date(), lun = monday(t);
    if (v === 'd0') return [iso(t), iso(t)];
    if (v === 'd1') { const m = entregaProv(iso(t)); return [m, m]; } // mañana (domingo pasa a lunes)
    if (v[0] === 'w') { const n = +v[1]; return [iso(addDays(lun, -7 * (n - 1))), iso(addDays(lun, 5))]; }
    if (v === 'm0') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(new Date(t.getFullYear(), t.getMonth() + 1, 0))];
    if (v === 'm1') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
    return null;
  }
  let repData = null;
  const repTipo = () => $('#repTipo').value;
  function setTipoRep() {
    const ent = repTipo() === 'entregas';
    $('#repTitulo').textContent = ent ? 'Reporte de entregas' : 'Reporte general';
    $('#repDetalleL').style.display = ent ? 'none' : '';
    ['#repRangoL', '#repDesdeL', '#repHastaL'].forEach((x) => ($(x).style.display = ent ? 'none' : ''));
    $('#repFechaL').style.display = ent ? '' : 'none';
    if (ent && !$('#repFecha').value) $('#repFecha').value = todayISO();
  }
  function openRep() {
    setTipoRep();
    const r = repRango($('#repRango').value); if (r) { $('#repDesde').value = r[0]; $('#repHasta').value = r[1]; }
    $('#repArea').classList.add('show'); document.body.classList.add('controlling');
    renderRep();
  }
  function closeRep() { $('#repArea').classList.remove('show'); document.body.classList.remove('controlling'); }
  let repSeq = 0;
  async function renderRep() {
    const n = ++repSeq, msg = $('#repMsg');
    try {
      const R = await cargarReporte();
      if (n !== repSeq) return; // llegó una respuesta vieja
      repData = R; msg.textContent = ''; msg.className = 'msg';
      if (R.tipo === 'entregas') { renderEntregas(R); return; }
      $('#repGen').textContent = 'Periodo ' + fechaCorta(R.desde) + ' al ' + fechaCorta(R.hasta) + ' · ' + diasLab(R.desde, R.hasta) + ' días laborables' + (isDemo() ? ' · datos demo' : '');
      $('#repVista').innerHTML = R.areas.map((a) => vistaArea(a, R)).join('');
      const hay = R.areas.some((a) => a.items.length);
      $('#repDoc').innerHTML = hay ? htmlReporte(R, $('#repDetalle').checked) : '<p class="empty">No hay nada programado en ese periodo.</p>';
      const hojas = $$('#repDoc .page').length;
      $('#repHojas').textContent = hay ? '· ' + hojas + ' hoja' + (hojas === 1 ? '' : 's') + ' carta horizontal' : '';
      $('#repPrint').disabled = !hay;
    } catch (e) {
      if (n !== repSeq) return;
      repData = null; msg.textContent = e.message; msg.className = 'msg err';
      $('#repVista').innerHTML = ''; $('#repDoc').innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; $('#repPrint').disabled = true;
    }
  }
  // Una tarjeta por área: indicadores + barras de puntos por día contra la capacidad diaria (línea punteada).
  function vistaArea(a, R) {
    const r = resumenArea(a, R), cap = a.capacidad.diaria || 0;
    const dias = []; for (let d = parseISO(R.desde); iso(d) <= R.hasta; d = addDays(d, 1)) if (d.getDay() !== 0) dias.push(iso(d));
    const pts = {}; a.items.forEach((i) => (pts[i.fecha] = (pts[i.fecha] || 0) + (Number(i.puntos) || 0)));
    const max = Math.max(cap, ...dias.map((d) => pts[d] || 0), 1) * 1.1;
    const over = dias.filter((d) => cap && (pts[d] || 0) > cap).length;
    const cada = Math.ceil(dias.length / 14);
    return '<div class="rv"><h4>' + esc(a.nombre) + '<span>capacidad ' + cap + ' pts/día</span></h4>' +
      '<div class="rv-kpis"><div><b>' + r.pts + '</b><span>puntos programados</span></div><div><b>' + r.uso + '%</b><span>uso de la capacidad</span></div>' +
      '<div><b>' + r.und + '</b><span>unidades · ' + r.pedidos + ' pedidos</span></div><div><b>' + (r.und ? Math.round(r.term / r.und * 100) : 0) + '%</b><span>terminado ✓ (' + r.term + ')</span></div></div>' +
      '<div class="rv-chart">' + (cap ? '<div class="rv-cap" style="bottom:' + (cap / max * 100) + '%"><span>capacidad ' + cap + '</span></div>' : '') +
      dias.map((d) => { const v = r1(pts[d] || 0); return '<div class="rv-col' + (!v ? ' empty' : cap && v > cap ? ' over' : '') + '" data-tip="' + DIAS_LARGO[parseISO(d).getDay()] + ' ' + fechaCorta(d) + ': ' + v + ' de ' + cap + ' pts' + (a.ordenes[d] ? ' · Orden ' + a.ordenes[d] : '') + (cap && v > cap ? ' · sobrecupo' : '') + '"><i style="height:' + (v / max * 100) + '%"></i></div>'; }).join('') + '</div>' +
      '<div class="rv-x">' + dias.map((d, k) => '<span>' + (k % cada === 0 ? parseISO(d).getDate() + ' ' + MESES[parseISO(d).getMonth()] : '') + '</span>').join('') + '</div>' +
      '<div class="rv-note">Puntos por día (lunes a sábado) · línea punteada = capacidad diaria' + (over ? ' · <b class="over">▲ ' + over + ' día' + (over === 1 ? '' : 's') + ' con sobrecupo</b>' : '') + '</div></div>';
  }
  function printRep() {
    if (!repData) return;
    setPageSize('size: letter landscape; margin: 10mm;');
    $('#printPages').innerHTML = $('#repDoc').innerHTML;
    try { window.print(); } catch (e) { /* visor sin impresión */ }
    setTimeout(() => toast('Si no se abrió la impresión, este visor no lo permite: usa la página de GitHub Pages.'), 400);
  }
  function demoReporte(desde, hasta, areas) {
    const st = demoStore(); const map = (st.ord && st.ord.map) || {}; const emit = st.remEmit || [];
    return { desde, hasta, formato: FMT_DEF, generado: new Date().toLocaleString(), areas: areas.map((area) => {
      const D = Object.assign({}, window.DEMO[area], (st.cond || {})[area] || {});
      const items = ((st.asig || {})[area] || []).filter((a) => a.fecha >= desde && a.fecha <= hasta).map((a) => {
        const o = window.DEMO[area].pedidos.find((x) => x.id === a.idPedido) || {};
        const v = String(o.estado || '').split(',').map((x) => x.trim()).filter(String);
        return Object.assign({}, a, { puntos: a.puntosTotal, comentarios: o.comentarios || '', estadoPedido: v.length ? v[v.length - 1] : 'Sin estado', fechaEntrega: o.fechaEntrega || a.fechaEntrega, remision: emit.some((e) => e.area === area && e.idPedido === nid(a.idPedido)) });
      }).sort((x, y) => x.fecha.localeCompare(y.fecha) || String(x.idPedido).localeCompare(String(y.idPedido)));
      const ordenes = {}; items.forEach((i) => { ordenes[i.fecha] = map[area + '|' + i.fecha] || null; });
      return { area, nombre: AREA_N[area], capacidad: D.capacidad || {}, ordenes, items };
    }) };
  }
  async function cargarReporte() {
    const ent = repTipo() === 'entregas';
    const desde = ent ? $('#repFecha').value : $('#repDesde').value, hasta = ent ? desde : $('#repHasta').value;
    const areas = $$('.repA').filter((x) => x.checked).map((x) => x.value);
    const msg = $('#repMsg');
    if (!desde || !hasta) throw new Error(ent ? 'Elige la fecha de entrega al cliente.' : 'Elige las fechas desde y hasta.');
    if (hasta < desde) throw new Error('La fecha final es anterior a la inicial.');
    if (!areas.length) throw new Error('Elige al menos un área.');
    msg.textContent = 'Cargando…'; msg.className = 'msg';
    if (repTipo() === 'entregas') {
      // Lo que sale entre desde y hasta = lo producido el día hábil anterior (programado + 1; domingo pasa a lunes).
      const pd = iso(addDays(parseISO(desde), -2));
      const R = isDemo() ? demoReporte(pd, hasta, areas) : await api('reporte', { desde: pd, hasta, areas });
      R.areas.forEach((a) => (a.items = a.items.map((i) => Object.assign(i, { entrega: entregaProv(i.fecha) })).filter((i) => i.entrega >= desde && i.entrega <= hasta)
        .sort((x, y) => x.entrega.localeCompare(y.entrega) || ordenPrio(x, y))));
      return Object.assign(R, { tipo: 'entregas', desde, hasta });
    }
    return isDemo() ? demoReporte(desde, hasta, areas) : api('reporte', { desde, hasta, areas });
  }
  // Días laborables (lunes a sábado) del periodo, para la capacidad disponible.
  function diasLab(desde, hasta) { let n = 0; for (let d = parseISO(desde); iso(d) <= hasta; d = addDays(d, 1)) if (d.getDay() !== 0) n++; return n; }
  function resumenArea(a, R) {
    const dias = Object.keys(a.ordenes || {}), pts = r1(a.items.reduce((s, i) => s + (Number(i.puntos) || 0), 0));
    const und = a.items.reduce((s, i) => s + i.cantidad, 0), term = a.items.filter((i) => i.estado === 'Terminado').reduce((s, i) => s + i.cantidad, 0);
    const cap = r1((a.capacidad.diaria || 0) * diasLab(R.desde, R.hasta));
    return { dias: dias.length, pedidos: new Set(a.items.map((i) => i.idPedido)).size, productos: a.items.length, und, term, pts, cap,
      uso: cap ? Math.round(pts / cap * 100) : 0, ordenes: dias.filter((d) => a.ordenes[d]).length };
  }
  // Fecha de entrega proveedor a cliente = día de producción programado + 1 día (si cae domingo pasa al lunes).
  function entregaProv(fecha) { let d = addDays(parseISO(fecha), 1); if (d.getDay() === 0) d = addDays(d, 1); return iso(d); }
  function atrasoProv(i) { if (!i.fechaEntrega) return 0; const n = Math.round((parseISO(entregaProv(i.fecha)) - parseISO(i.fechaEntrega)) / 864e5); return n > 0 ? n : 0; }
  function entregaProvCell(i) {
    const f = entregaProv(i.fecha), n = atrasoProv(i);
    return '<td class="c' + (n ? ' rep-late' : '') + '"><b>' + fechaCorta(f) + '</b>' + (n ? '<br><small>' + n + ' día' + (n === 1 ? '' : 's') + ' después de lo pactado</small>' : i.fechaEntrega ? '<br><small>a tiempo</small>' : '') + '</td>';
  }
  function htmlReporte(R, detalle) {
    const fmt = Object.assign({}, FMT_DEF, R.formato || {});
    const per = fechaCorta(R.desde) + ' al ' + fechaCorta(R.hasta);
    const enc = (titulo) => '<table class="enc"><tr><td class="logo" rowspan="3"><img src="logo-osuhome.png" alt="' + esc(fmt.empresa) + '"></td><td class="tit" rowspan="2">PROGRAMACIÓN DE PRODUCCIÓN · ' + esc(titulo) + '</td>' +
      '<td class="meta">Periodo: ' + per + '</td></tr><tr><td class="meta">Días laborables: ' + diasLab(R.desde, R.hasta) + '</td></tr>' +
      '<tr><td class="sub">' + esc(fmt.subtitulo) + '</td><td class="meta">Generado: ' + esc(R.generado) + '</td></tr></table>';
    const rs = R.areas.map((a) => ({ a, r: resumenArea(a, R) }));
    const filaRes = (n, r) => '<tr><td class="l">' + esc(n) + '</td><td>' + r.dias + '</td><td>' + r.ordenes + '</td><td>' + r.pedidos + '</td><td>' + r.productos + '</td><td>' + r.und + '</td><td>' + r.term + ' (' + (r.und ? Math.round(r.term / r.und * 100) : 0) + '%)</td><td>' + r.pts + '</td><td>' + r.cap + '</td><td>' + r.uso + '%</td></tr>';
    const tot = rs.reduce((t, x) => { ['dias', 'ordenes', 'pedidos', 'productos', 'und', 'term', 'pts', 'cap'].forEach((k) => (t[k] += x.r[k])); return t; }, { dias: 0, ordenes: 0, pedidos: 0, productos: 0, und: 0, term: 0, pts: 0, cap: 0 });
    tot.pts = r1(tot.pts); tot.cap = r1(tot.cap); tot.uso = tot.cap ? Math.round(tot.pts / tot.cap * 100) : 0;
    const resumen = '<div class="page">' + enc(R.areas.length > 1 ? 'RESUMEN' : R.areas[0].nombre.toUpperCase()) +
      '<div class="rep-h">Resumen del periodo</div><table class="rep-res"><tr><th>Área</th><th>Días con programación</th><th>Órdenes generadas</th><th>Pedidos</th><th>Productos</th><th>Unidades</th><th>Unidades terminadas ✓</th><th>Puntos programados</th><th>Capacidad del periodo</th><th>Uso</th></tr>' +
      rs.map((x) => filaRes(x.a.nombre, x.r)).join('') + (rs.length > 1 ? '<tr class="rep-tot">' + filaRes('Total', tot).slice(4) : '') + '</table>' +
      '<p class="rep-nota">Capacidad del periodo = capacidad diaria del área (OP_Areas) × días laborables (lunes a sábado). Terminadas = partes marcadas ✓ en el calendario. Incluye pedidos ya entregados. F. entrega proveedor a cliente = día programado en producción + 1 día (domingo pasa a lunes); en rojo si queda después de la fecha de entrega pactada con el cliente.</p></div>';
    if (!detalle) return resumen;
    const paginas = R.areas.filter((a) => a.items.length).map((a) => {
      const dias = [...new Set(a.items.map((i) => i.fecha))];
      const filas = dias.map((f) => {
        const del = a.items.filter((i) => i.fecha === f).sort(ordenPrio), pts = r1(del.reduce((s, i) => s + (Number(i.puntos) || 0), 0));
        return '<tr class="rep-dia"><td colspan="12">' + DIAS_LARGO[parseISO(f).getDay()] + ' ' + fechaCorta(f) + ' · No. Orden: ' + (a.ordenes[f] || '— sin generar') + ' · ' + pts + ' / ' + (a.capacidad.diaria || 0) + ' pts</td></tr>' +
          del.map((i) => '<tr class="pr-' + PRIO_CLS[prioDe(i)] + '">' + celdaPrio(i) + '<td class="c">' + esc(i.idPedido) + '</td><td>' + esc(i.cliente) + '</td><td><b>' + esc(i.producto) + '</b></td><td>' + esc(i.descripcion) + '</td>' +
            '<td class="c"><b>' + i.cantidad + '</b>' + (i.cantidadPedido && i.cantidad < i.cantidadPedido ? '<br><small>(de ' + i.cantidadPedido + ')</small>' : '') + '</td><td class="c">' + r1(i.puntos) + '</td>' +
            '<td class="c">' + (i.fechaEntrega ? fechaCorta(i.fechaEntrega) : '<small>Sin fecha</small>') + '</td>' + entregaProvCell(i) + '<td class="com">' + esc(i.comentarios || '') + '</td>' +
            '<td class="c' + (i.estado === 'Terminado' ? ' ok' : '') + '">' + (i.estado === 'Terminado' ? '✓ Terminado' : esc(i.estado || 'Programado')) + '</td><td class="c">' + (i.remision ? '🧾' : '') + '</td></tr>').join('') +
          '<tr class="rep-sub"><td colspan="5" style="text-align:right">Total del día</td><td class="c">' + del.reduce((s, i) => s + i.cantidad, 0) + '</td><td class="c">' + pts + '</td><td colspan="5"></td></tr>';
      }).join('');
      return '<div class="page">' + enc(a.nombre.toUpperCase()) +
        '<table class="det"><tr><th>Prioridad</th><th>N° Pedido</th><th>Cliente</th><th>Producto</th><th>Descripción</th><th>Cant.</th><th>Pts</th><th>F. Entrega</th><th>F. entrega proveedor a cliente</th><th>Comentarios</th><th>Producción</th><th>Rem.</th></tr>' + filas + '</table></div>';
    }).join('');
    return resumen + paginas;
  }
  async function csvReporte() {
    const msg = $('#repMsg');
    try {
      const R = await cargarReporte();
      const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      if (R.tipo === 'entregas') {
        const rs = [['F. entrega a cliente', 'Área', 'N° Pedido', 'Cliente', 'Producto', 'Descripción', 'Cantidad', 'Cantidad pedido', 'Producción', 'Días de atraso', 'Prioridad', 'Comentarios', 'Remisión impresa']];
        R.areas.forEach((a) => a.items.forEach((i) => rs.push([i.entrega, a.nombre, i.idPedido, i.cliente, i.producto, i.descripcion, i.cantidad, i.cantidadPedido || '',
          i.estado || 'Programado', atrasoProv(i) || '', prioDe(i), i.comentarios || '', i.remision ? 'Sí' : ''])));
        if (rs.length === 1) { msg.textContent = 'No hay entregas en ese periodo.'; msg.className = 'msg err'; return; }
        descargarCsv(rs.map((r) => r.map(q).join(';')).join('\r\n'), 'Entregas_' + R.desde + '.csv');
        msg.textContent = 'Descargado: ' + (rs.length - 1) + ' filas.'; msg.className = 'msg ok'; return;
      }
      const rows = [['Área', 'Fecha', 'No. Orden', 'N° Pedido', 'Cliente', 'Producto', 'Descripción', 'Cantidad', 'Cantidad pedido', 'Categoría', 'Puntos', 'Prioridad', 'F. Entrega', 'F. entrega proveedor a cliente', 'Días de atraso', 'Comentarios', 'Producción', 'Remisión impresa']];
      R.areas.forEach((a) => a.items.forEach((i) => rows.push([a.nombre, i.fecha, a.ordenes[i.fecha] || '', i.idPedido, i.cliente, i.producto, i.descripcion, i.cantidad, i.cantidadPedido || '',
        i.categoria, String(r1(i.puntos)).replace('.', ','), prioDe(i), i.fechaEntrega || '', entregaProv(i.fecha), atrasoProv(i) || '', i.comentarios || '', i.estado || 'Programado', i.remision ? 'Sí' : ''])));
      if (rows.length === 1) { msg.textContent = 'No hay nada programado en ese periodo.'; msg.className = 'msg err'; return; }
      descargarCsv(rows.map((r) => r.map(q).join(';')).join('\r\n'), 'Reporte_general_' + R.desde + '_a_' + R.hasta + '.csv');
      msg.textContent = 'Descargado: ' + (rows.length - 1) + ' filas.'; msg.className = 'msg ok';
    } catch (e) { msg.textContent = e.message; msg.className = 'msg err'; }
  }

  function descargarCsv(txt, nombre) {
    const blob = new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = nombre;
    document.body.appendChild(link); link.click(); link.remove();
  }

  // ───────── Reporte de entregas: lo que debe salir al cliente (día programado + 1) ─────────
  function resumenEntregas(items) {
    const und = items.reduce((s, i) => s + i.cantidad, 0), term = items.filter((i) => i.estado === 'Terminado').reduce((s, i) => s + i.cantidad, 0);
    return { pedidos: new Set(items.map((i) => i.idPedido)).size, productos: items.length, und, term,
      rem: new Set(items.filter((i) => i.remision).map((i) => i.idPedido)).size, tarde: new Set(items.filter((i) => atrasoProv(i)).map((i) => i.idPedido)).size };
  }
  function renderEntregas(R) {
    const per = DIAS_LARGO[parseISO(R.desde).getDay()] + ' ' + fechaCorta(R.desde);
    $('#repGen').textContent = 'Pedidos que se entregan al cliente el ' + per + ' (lo producido el día hábil anterior: producción + 1 día)' + (isDemo() ? ' · datos demo' : '');
    $('#repVista').innerHTML = R.areas.map((a) => {
      const r = resumenEntregas(a.items);
      return '<div class="rv"><h4>' + esc(a.nombre) + '<span>' + per + '</span></h4><div class="rv-kpis">' +
        '<div><b>' + r.pedidos + '</b><span>pedidos a entregar · ' + r.productos + ' productos</span></div>' +
        '<div><b>' + r.term + ' / ' + r.und + '</b><span>unidades terminadas ✓</span></div>' +
        '<div><b>' + r.rem + '</b><span>pedidos con remisión impresa</span></div>' +
        '<div' + (r.tarde ? ' class="rv-bad"' : '') + '><b>' + r.tarde + '</b><span>pedidos después de lo pactado</span></div></div>' +
        (a.items.length ? '' : '<div class="rv-note">Nada para entregar en ese periodo.</div>') + '</div>';
    }).join('');
    const hay = R.areas.some((a) => a.items.length);
    $('#repDoc').innerHTML = hay ? htmlEntregas(R) : '<p class="empty">No hay pedidos para entregar en ese periodo (según lo programado).</p>';
    const hojas = $$('#repDoc .page').length;
    $('#repHojas').textContent = hay ? '· ' + hojas + ' hoja' + (hojas === 1 ? '' : 's') + ' carta horizontal' : '';
    $('#repPrint').disabled = !hay;
  }
  function htmlEntregas(R) {
    const fmt = Object.assign({}, FMT_DEF, R.formato || {});
    const dias = [...new Set(R.areas.flatMap((a) => a.items.map((i) => i.entrega)))].sort();
    return dias.map((dia) => {
      const secciones = R.areas.map((a) => ({ a, items: a.items.filter((i) => i.entrega === dia) })).filter((x) => x.items.length);
      const todos = secciones.flatMap((x) => x.items), r = resumenEntregas(todos);
      const enc = '<table class="enc"><tr><td class="logo" rowspan="3"><img src="logo-osuhome.png" alt="' + esc(fmt.empresa) + '"></td><td class="tit" rowspan="2">REPORTE DE ENTREGAS A CLIENTE</td>' +
        '<td class="meta">Entrega: ' + DIAS_LARGO[parseISO(dia).getDay()] + ' ' + fechaCorta(dia) + '</td></tr><tr><td class="meta">Pedidos: ' + r.pedidos + ' · Unidades: ' + r.und + '</td></tr>' +
        '<tr><td class="sub">' + esc(fmt.subtitulo) + '</td><td class="meta">Generado: ' + esc(R.generado) + '</td></tr></table>';
      const tabla = secciones.map(({ a, items }) => {
        const filas = items.map((i) => {
          const n = atrasoProv(i), term = i.estado === 'Terminado';
          return '<tr class="pr-' + PRIO_CLS[prioDe(i)] + '">' + celdaPrio(i) + '<td class="c"><b>' + esc(i.idPedido) + '</b></td><td>' + esc(i.cliente) + '</td><td><b>' + esc(i.producto) + '</b></td><td>' + esc(i.descripcion) + '</td>' +
            '<td class="c"><b>' + i.cantidad + '</b>' + (i.cantidadPedido && i.cantidad < i.cantidadPedido ? '<br><small>(de ' + i.cantidadPedido + ' · parcial)</small>' : '') + '</td>' +
            '<td class="c' + (n ? ' rep-late' : '') + '"><b>' + fechaCorta(i.entrega) + '</b>' + (n ? '<br><small>⚠ ' + n + ' día' + (n === 1 ? '' : 's') + ' tarde</small>' : '') + '</td>' +
            '<td class="c' + (term ? ' okt' : '') + '">' + (term ? '✓ Terminado' : esc(i.estado || 'Programado')) + '</td>' +
            '<td class="com">' + esc(i.comentarios || '') + '</td><td class="c">' + (i.remision ? '🧾' : '') + '</td><td style="width:44px"></td><td style="width:110px"></td></tr>';
        }).join('');
        return '<tr class="rep-dia"><td colspan="12">' + esc(a.nombre.toUpperCase()) + ' · ' + new Set(items.map((i) => i.idPedido)).size + ' pedidos · ' + items.reduce((s, i) => s + i.cantidad, 0) + ' unidades</td></tr>' + filas;
      }).join('');
      return '<div class="page">' + enc +
        '<table class="det"><tr><th>Prioridad</th><th>N° Pedido</th><th>Cliente</th><th>Producto</th><th>Descripción</th><th>Cant.</th><th>F. entrega a cliente</th><th>Producción</th><th>Comentarios</th><th>Rem.</th><th>Entregado ✓</th><th>Observaciones</th></tr>' + tabla + '</table>' +
        '<p class="rep-nota">F. entrega a cliente = día de producción + 1 (si cae domingo pasa al lunes). ⚠ en rojo: queda después de lo pactado con el cliente.</p>' +
        '<table class="firmas"><tr><td><span>ENTREGA PRODUCCIÓN</span></td><td><span>RECIBE LOGÍSTICA / DESPACHO</span></td></tr></table></div>';
    }).join('');
  }

  // ───────── Propuesta de programación (optimización de tiempos) ─────────
  let propCur = null; const prop = { sit: 'todos', sel: new Set() };
  const diasCat = (n) => { const c = (state.data.categorias || []).find((x) => x.nombre === n); return c && c.dias > 0 ? c.dias : 5; };
  const habil = (d, sab) => d.getDay() !== 0 && (sab || d.getDay() !== 6);
  function sumarHabiles(fecha, n, sab) { let d = parseISO(fecha), k = 1; while (k < n) { d = addDays(d, 1); if (habil(d, sab)) k++; } return iso(d); }
  function primerHabil(fecha, sab) { let d = parseISO(fecha); while (!habil(d, sab)) d = addDays(d, 1); return iso(d); }

  // Llena los días hacia adelante por fecha de entrega, sin pasar la capacidad diaria ni el máx/día de cada categoría.
  // sel: si se da, primero se colocan los seleccionados (son los que se aplican) y después el resto, solo para mostrarlos.
  function calcularPropuesta(desde, sab, sel) {
    const D = state.data, cap = (D.capacidad && D.capacidad.diaria) || 0;
    const carga = {}, porCat = {};
    D.asignaciones.forEach((a) => { carga[a.fecha] = (carga[a.fecha] || 0) + (Number(a.puntosTotal) || 0); const k = a.fecha + '|' + a.categoria; porCat[k] = (porCat[k] || 0) + a.cantidad; });
    (D.reservas || []).forEach((r) => { carga[r.fecha] = (carga[r.fecha] || 0) + (Number(r.puntosTotal) || 0); const k = r.fecha + '|' + r.categoria; porCat[k] = (porCat[k] || 0) + r.cantidad; });
    const maxCat = (n) => { const c = (D.categorias || []).find((x) => x.nombre === n); return c && c.maxDia > 0 ? c.maxDia : Infinity; };
    const cola = [];
    D.pedidos.forEach((o) => o.productos.forEach((p) => { if (p.pendiente > 0) cola.push({ o, p }); }));
    cola.sort((x, y) => (sel ? (sel.has(y.p.idDetalle) - sel.has(x.p.idDetalle)) : 0) || (x.o.fechaEntrega || '9999').localeCompare(y.o.fechaEntrega || '9999') || String(x.o.id).localeCompare(String(y.o.id)));
    const filas = [];
    const ultimo = { d: '' };
    const colocar = (pu, catN, cantidad) => {
      const partes = []; let resto = cantidad, d = primerHabil(desde, sab), guard = 0;
      while (resto > 0 && guard++ < 400) {
        const libre = cap - (carga[d] || 0), libreCat = maxCat(catN) - (porCat[d + '|' + catN] || 0);
        let n = pu > 0 ? Math.floor((libre + 1e-9) / pu) : resto;
        if (pu > cap && !(carga[d] > 0)) n = 1; // una sola unidad más grande que la capacidad: ocupa un día vacío
        n = Math.min(n, resto, libreCat);
        if (n > 0) { partes.push({ fecha: d, cantidad: n }); carga[d] = (carga[d] || 0) + n * pu; porCat[d + '|' + catN] = (porCat[d + '|' + catN] || 0) + n; resto -= n; if (d > ultimo.d) ultimo.d = d; }
        if (resto > 0) d = primerHabil(iso(addDays(parseISO(d), 1)), sab);
      }
      return partes;
    };
    cola.forEach(({ o, p }) => {
      const partes = colocar(p.puntosUnit, p.categoria, p.pendiente);
      if (!partes.length) return;
      const dias = diasCat(p.categoria), sale = sumarHabiles(partes[partes.length - 1].fecha, dias, sab);
      const holg = o.fechaEntrega ? Math.round((parseISO(o.fechaEntrega) - parseISO(sale)) / 864e5) : null;
      filas.push({ key: p.idDetalle, o, p, partes, dias, sale, holg, res: holg == null ? 'none' : holg < 0 ? 'late' : holg <= 1 ? 'soon' : 'ok' });
    });
    // Simulador: un pedido nuevo de 1 unidad por categoría, después de todo lo anterior
    const sim = (D.categorias || []).map((c) => { const k = { ...carga }, kc = { ...porCat }; const partes = colocar(c.puntos, c.nombre, 1); Object.assign(carga, k); Object.keys(carga).forEach((x) => { if (!(x in k)) delete carga[x]; }); Object.keys(porCat).forEach((x) => delete porCat[x]); Object.assign(porCat, kc);
      const f = partes[0] ? partes[0].fecha : ''; return { cat: c, inicio: f, sale: f ? sumarHabiles(f, c.dias || 5, sab) : '' }; });
    return { filas, sim, hasta: ultimo.d, cap };
  }
  function openProp() {
    if (!state.data) return;
    $('#propAreaN').textContent = state.data.nombre;
    if (!$('#propDesde').value || $('#propDesde').value < todayISO()) $('#propDesde').value = iso(addDays(new Date(), 1));
    $('#propArea').classList.add('show'); document.body.classList.add('controlling');
    prop.sit = 'todos'; renderProp(true);
  }
  function closeProp() { $('#propArea').classList.remove('show'); document.body.classList.remove('controlling'); }
  function renderProp(reset) {
    const desde = $('#propDesde').value || iso(addDays(new Date(), 1)), sab = $('#propSab').checked;
    if (reset) prop.sel = new Set(calcularPropuesta(desde, sab).filas.map((f) => f.key));
    const P = propCur = calcularPropuesta(desde, sab, prop.sel);
    P.filas.sort((x, y) => (x.o.fechaEntrega || '9999').localeCompare(y.o.fechaEntrega || '9999') || String(x.o.id).localeCompare(String(y.o.id)) || String(x.key).localeCompare(String(y.key)));
    const n = (r) => P.filas.filter((f) => f.res === r).length;
    $('#propKpis').innerHTML = '<div><b>' + P.filas.length + '</b><span>productos pendientes por programar</span></div>' +
      '<div><b>' + (P.hasta ? dayName(P.hasta) + ' ' + MESES[parseISO(P.hasta).getMonth()] : '—') + '</b><span>la producción queda copada hasta</span></div>' +
      '<div class="ok"><b>' + (n('ok') + n('soon')) + '</b><span>salen a tiempo (' + n('soon') + ' justos)</span></div>' +
      '<div class="bad"><b>' + n('late') + '</b><span>salen tarde</span></div>' +
      '<div><b>' + n('none') + '</b><span>sin fecha de entrega</span></div>';
    const chips = [['todos', 'Todos (' + P.filas.length + ')'], ['late', '🔴 Tarde (' + n('late') + ')'], ['soon', '🟠 Justo (' + n('soon') + ')'], ['ok', '🟢 A tiempo (' + n('ok') + ')'], ['none', 'Sin fecha (' + n('none') + ')']];
    $('#propSit').innerHTML = chips.map((c) => '<button data-ps="' + c[0] + '" class="' + (prop.sit === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('');
    const rows = P.filas.filter((f) => prop.sit === 'todos' || f.res === prop.sit);
    const dl = (f) => dayName(f) + ' ' + MESES[parseISO(f).getMonth()];
    const txt = (f) => f.holg == null ? 'Sin fecha de entrega' : f.holg < 0 ? 'Tarde ' + (-f.holg) + ' día' + (f.holg === -1 ? '' : 's') : f.holg === 0 ? 'Sale el mismo día de entrega' : f.holg === 1 ? 'Justo · 1 día antes' : 'A tiempo · ' + f.holg + ' días antes';
    $('#propRows').innerHTML = rows.map((f) => '<tr class="' + (prop.sel.has(f.key) ? '' : 'nosel') + '"><td><input type="checkbox" data-pk="' + esc(f.key) + '"' + (prop.sel.has(f.key) ? ' checked' : '') + '></td><td><b>#' + esc(f.o.id) + '</b></td><td>' + esc(f.o.cliente) + '</td>' +
      '<td>' + esc(f.p.producto) + '<div class="muted" style="font-size:11px">' + esc(f.p.categoria || 'Sin clasificar') + '</div></td><td class="num">' + f.p.pendiente + '</td><td class="num">' + r1(f.p.pendiente * f.p.puntosUnit) + '</td>' +
      '<td class="dias">' + f.partes.map((x) => '<span>' + dl(x.fecha) + (f.partes.length > 1 || f.p.pendiente > 1 ? ' ×' + x.cantidad : '') + '</span>').join('') + '</td><td class="num">' + f.dias + '</td>' +
      '<td><b>' + dl(f.sale) + '</b></td><td>' + (f.o.fechaEntrega ? dl(f.o.fechaEntrega) : '<span class="muted">—</span>') + '</td><td><span class="res ' + f.res + '">' + txt(f) + '</span></td></tr>').join('') ||
      '<tr><td colspan="11" class="muted">' + (P.filas.length ? 'Nada con este filtro.' : '✓ No hay nada pendiente por programar en ' + esc(state.data.nombre) + '.') + '</td></tr>';
    const sel = P.filas.filter((f) => prop.sel.has(f.key)).length;
    $('#propCount').textContent = sel + ' seleccionado' + (sel === 1 ? '' : 's');
    $('#propTodos').checked = sel && sel === P.filas.length;
    $('#propAplicar').textContent = 'Aplicar ' + (sel === P.filas.length ? 'toda la propuesta' : sel + ' seleccionado' + (sel === 1 ? '' : 's'));
    $('#propAplicar').disabled = !sel;
    $('#propSim').innerHTML = P.sim.map((s) => '<tr><td>' + esc(s.cat.nombre) + '</td><td class="num">' + s.cat.puntos + '</td><td class="num">' + (s.cat.dias || 5) + '</td><td>' + (s.inicio ? dl(s.inicio) : '—') + '</td><td><b>' + (s.sale ? dl(s.sale) : '—') + '</b></td></tr>').join('');
    if (!P.cap) { $('#propMsg').textContent = 'El área no tiene capacidad diaria: revísala en ⚙ Condiciones.'; $('#propMsg').className = 'msg err'; } else { $('#propMsg').textContent = ''; $('#propMsg').className = 'msg'; }
  }
  async function aplicarProp() {
    const P = propCur; if (!P) return;
    // Recalcular solo con lo seleccionado para no dejar huecos: lo no seleccionado no ocupa cupo
    const elegidos = P.filas.filter((f) => prop.sel.has(f.key));
    if (!elegidos.length) return;
    const ok = await ask('Aplicar propuesta', 'Se programarán ' + elegidos.length + ' producto' + (elegidos.length === 1 ? '' : 's') + ' de ' + state.data.nombre + ' en los días propuestos. Después los puedes mover o quitar en el calendario.');
    if (!ok) return;
    const items = [];
    elegidos.forEach((f) => f.partes.forEach((x) => items.push({ idDetalle: f.p.idDetalle, fecha: x.fecha, cantidad: x.cantidad, cantidadPedido: f.p.cantidad, categoria: f.p.categoria,
      idPedido: f.o.id, cliente: f.o.cliente, producto: f.p.producto, descripcion: f.p.descripcion, fechaEntrega: f.o.fechaEntrega })));
    $('#propAplicar').disabled = true; $('#propMsg').textContent = 'Programando ' + items.length + ' partes…'; $('#propMsg').className = 'msg';
    const err = await run('asignarVarios', { items }, elegidos.length + ' productos programados según la propuesta');
    if (err) { $('#propMsg').textContent = 'No se aplicó: ' + err; $('#propMsg').className = 'msg err'; $('#propAplicar').disabled = false; return; }
    closeProp();
    state.week = monday(parseISO(items[0].fecha)); render();
  }

  // ───────── En proceso: qué materiales tiene cada producto ─────────
  const AV_SIT = [['falta', 'Le falta algo'], ['nada', 'No tiene nada'], ['completo', 'Completos'], ['', 'Todos']];
  const av = { data: null, area: null, sit: 'falta', falta: '' };
  const AV_DEF = { salas: ['Tela pedida', 'Tela cosida', 'Esqueleto'], colchones: ['Tapas', 'Fuelles', 'Bandas'], basecamas: ['Tela', 'Esqueleto', 'Estructura'], espumas: ['Químicos / materia prima', 'Bloque espumado', 'Cortado'] };

  // Misma lógica que avance_() del Apps Script, sobre los datos demo.
  function demoAvance() {
    const st = demoStore(); const m = st.avance || window.DEMO_AVANCE || {}; const hoy = todayISO();
    return { hoy, generado: new Date().toLocaleString(), areas: Object.keys(AREA_N).map((area) => {
      const d = demoApi({ action: 'datos', area }), lista = AV_DEF[area];
      const resumen = { productos: 0, completos: 0, sinNada: 0, programadosIncompletos: 0, por: {} };
      lista.forEach((k) => (resumen.por[k] = 0));
      const filas = [];
      d.pedidos.forEach((o) => o.productos.forEach((pr) => {
        const tiene = {}; let n = 0;
        lista.forEach((k) => { const x = m[area + '|' + pr.idDetalle + '|' + k]; if (x && x.tiene) { tiene[k] = { usuario: x.usuario, actualizado: x.actualizado }; n++; resumen.por[k]++; } });
        const dias = pr.partes.map((x) => x.fecha).sort();
        resumen.productos++; if (n === lista.length) resumen.completos++; if (!n) resumen.sinNada++; if (dias.length && n < lista.length) resumen.programadosIncompletos++;
        filas.push({ area, idPedido: o.id, cliente: o.cliente, estado: o.estado, fechaEntrega: o.fechaEntrega, comentarios: o.comentarios || '', idDetalle: pr.idDetalle,
          producto: pr.producto, descripcion: pr.descripcion, cantidad: pr.cantidad, programada: pr.programada, primerDia: dias[0] || '', tiene, n });
      }));
      return { area, nombre: d.nombre, componentes: lista, resumen, filas };
    }) };
  }
  function demoMarcarAvance(cambios) {
    const st = demoStore(); st.avance = st.avance || Object.assign({}, window.DEMO_AVANCE || {});
    const ahora = new Date().toISOString().slice(0, 16).replace('T', ' ');
    cambios.forEach((c) => (st.avance[c.area + '|' + c.idDetalle + '|' + c.componente] = { tiene: !!c.tiene, usuario: cfg.user || 'demo', actualizado: ahora }));
    demoSave(st); return { usuario: cfg.user || 'demo', actualizado: ahora };
  }

  async function loadAv() {
    $('#avRows').innerHTML = '<tr><td colspan="12" class="muted">Cargando…</td></tr>';
    try {
      av.data = isDemo() ? demoAvance() : await api('avance');
      renderAv(); updateAvBadge();
    } catch (e) {
      $('#avRows').innerHTML = '<tr><td colspan="12" class="err">No se pudo cargar: ' + esc(e.message) + (/desconocida|Área inválida/.test(e.message) ? ' — pega el Code.gs nuevo y crea una Nueva versión.' : '') + '</td></tr>';
      toast(e.message, true);
    }
  }
  function updateAvBadge() {
    if (!av.data) return;
    const n = av.data.areas.reduce((s, a) => s + a.resumen.programadosIncompletos, 0);
    const b = $('#avBadge'); b.hidden = !n; b.textContent = n; b.title = n + ' productos ya programados a los que les falta material';
  }
  function openAv() { av.area = av.area || state.area; $('#avArea').classList.add('show'); document.body.classList.add('controlling'); loadAv(); }
  function closeAv() { $('#avArea').classList.remove('show'); document.body.classList.remove('controlling'); }
  const avArea = () => av.data.areas.find((a) => a.area === av.area) || av.data.areas[0];
  const avNivel = (f, n) => (f.n >= n ? 'ok' : f.n ? 'mid' : 'no');
  const avAlerta = (f, n, hoy) => f.primerDia && f.n < n && f.primerDia <= sumarHabiles(hoy, 3, true);

  function avFiltradas() {
    const A = avArea(), n = A.componentes.length, q = norm($('#avQ').value.trim()), soloProg = $('#avProg').checked;
    const okSit = (f) => (av.sit === 'falta' ? f.n < n : av.sit === 'nada' ? !f.n : av.sit === 'completo' ? f.n >= n : true);
    return A.filas.filter((f) => okSit(f) && (!av.falta || !f.tiene[av.falta]) && (!soloProg || f.primerDia) &&
      (!q || norm([f.idPedido, f.cliente, f.producto, f.descripcion, f.comentarios].join(' ')).includes(q)))
      .sort((x, y) => (x.primerDia || '9999').localeCompare(y.primerDia || '9999') || (x.fechaEntrega || '9999').localeCompare(y.fechaEntrega || '9999') || String(x.idPedido).localeCompare(String(y.idPedido)));
  }

  function renderAv() {
    const D = av.data; if (!D) return;
    const A = avArea(); av.area = A.area;
    if (av.falta && !A.componentes.includes(av.falta)) av.falta = '';
    $('#avGen').textContent = 'Pedidos pendientes de AppSheet · cargado ' + D.generado + (isDemo() ? ' · datos demo' : '');
    $('#avKpis').innerHTML = D.areas.map((a) => {
      const r = a.resumen, tot = r.productos || 1;
      return '<button class="kpi av-kpi' + (a.area === A.area ? ' on' : '') + '" data-ava="' + a.area + '"><h3>' + esc(a.nombre) + '<span class="muted">' + r.productos + ' productos</span></h3>' +
        '<div class="pct">' + r.completos + '<small>con todo listo (' + Math.round(r.completos / tot * 100) + '%)</small></div>' +
        a.componentes.map((k) => '<div class="av-bar"><span>' + esc(k) + '</span><i><em style="width:' + (r.por[k] / tot * 100) + '%"></em></i><b>' + r.por[k] + '/' + r.productos + '</b></div>').join('') +
        (r.programadosIncompletos ? '<div class="alert">⚠ ' + r.programadosIncompletos + ' programado' + (r.programadosIncompletos === 1 ? '' : 's') + ' sin todo el material</div>' : '<div class="ok">✓ Lo programado tiene su material</div>') + '</button>';
    }).join('');
    const n = A.componentes.length;
    const cnt = { falta: A.filas.filter((f) => f.n < n).length, nada: A.filas.filter((f) => !f.n).length, completo: A.filas.filter((f) => f.n >= n).length, '': A.filas.length };
    $('#avSit').innerHTML = AV_SIT.map((c) => '<button data-avs="' + c[0] + '" class="' + (av.sit === c[0] ? 'on' : '') + '">' + c[1] + ' (' + cnt[c[0]] + ')</button>').join('');
    $('#avFalta').innerHTML = '<option value="">Cualquier material</option>' + A.componentes.map((k) => '<option value="' + esc(k) + '"' + (av.falta === k ? ' selected' : '') + '>Le falta: ' + esc(k) + '</option>').join('');
    $('#avHead').innerHTML = '<tr><th>Pedido</th><th>Cliente</th><th>Producto</th><th>Cant.</th><th>Entrega</th><th>Programado</th>' +
      A.componentes.map((k) => '<th class="c">' + esc(k) + '</th>').join('') + '<th class="c">Avance</th><th></th></tr>';
    const rows = avFiltradas();
    $('#avCount').textContent = rows.length + ' producto' + (rows.length === 1 ? '' : 's');
    $('#avRows').innerHTML = rows.map((f) => {
      const alerta = avAlerta(f, n, D.hoy), venc = f.fechaEntrega && f.fechaEntrega < D.hoy;
      return '<tr class="' + (alerta ? 'av-alert' : '') + '" data-avd="' + esc(f.idDetalle) + '"><td><b>#' + esc(f.idPedido) + '</b></td><td>' + esc(f.cliente) + '</td>' +
        '<td><b>' + esc(f.producto) + '</b>' + (f.descripcion ? '<div class="muted av-desc">' + esc(f.descripcion) + '</div>' : '') + (f.comentarios ? '<div class="av-com">💬 ' + esc(f.comentarios) + '</div>' : '') + '</td>' +
        '<td class="num">' + f.cantidad + '</td><td class="fe' + (venc ? ' late' : '') + '">' + (f.fechaEntrega ? fmtShort(f.fechaEntrega) + (venc ? ' ⚠' : '') : '<span class="muted">Sin fecha</span>') + '</td>' +
        '<td class="dias">' + (f.primerDia ? (alerta ? '⚠ ' : '') + dayName(f.primerDia) + ' ' + MESES[parseISO(f.primerDia).getMonth()] + (f.programada < f.cantidad ? ' <span class="muted">(' + f.programada + '/' + f.cantidad + ')</span>' : '') : '<span class="muted">Sin programar</span>') + '</td>' +
        A.componentes.map((k) => { const t = f.tiene[k]; return '<td class="c av-c"><label title="' + (t ? esc(k) + ' · marcado por ' + esc(t.usuario || '—') + ' ' + esc(t.actualizado || '') : 'Marcar: ya tiene ' + esc(k)) + '"><input type="checkbox" data-avk="' + esc(k) + '"' + (t ? ' checked' : '') + '></label></td>'; }).join('') +
        '<td class="c"><span class="av-dot ' + avNivel(f, n) + '"></span> ' + f.n + '/' + n + '</td>' +
        '<td><button class="go ghost" data-avall="' + (f.n >= n ? '0' : '1') + '" title="' + (f.n >= n ? 'Desmarcar todo' : 'Marcar todo como listo') + '">' + (f.n >= n ? '✕ Todo' : '✓ Todo') + '</button></td></tr>';
    }).join('') || '<tr><td colspan="' + (8 + n) + '" class="muted">' + (av.sit === 'falta' ? '✓ Todo tiene su material.' : 'Nada que mostrar con estos filtros.') + '</td></tr>';
  }

  async function marcarAv(idDetalle, comps, tiene) {
    const A = avArea(), f = A.filas.find((x) => x.idDetalle === idDetalle); if (!f) return;
    const cambios = comps.filter((k) => !!f.tiene[k] !== tiene).map((k) => ({ area: A.area, idPedido: f.idPedido, idDetalle, producto: f.producto, componente: k, tiene }));
    if (!cambios.length) return;
    const antes = Object.assign({}, f.tiene);
    const aplicar = (u) => {
      cambios.forEach((c) => { if (tiene) f.tiene[c.componente] = u; else delete f.tiene[c.componente]; });
      f.n = A.componentes.filter((k) => f.tiene[k]).length;
      const r = A.resumen; r.completos = 0; r.sinNada = 0; r.programadosIncompletos = 0; A.componentes.forEach((k) => (r.por[k] = 0));
      A.filas.forEach((x) => { A.componentes.forEach((k) => { if (x.tiene[k]) r.por[k]++; }); if (x.n >= A.componentes.length) r.completos++; if (!x.n) r.sinNada++; if (x.primerDia && x.n < A.componentes.length) r.programadosIncompletos++; });
    };
    aplicar({ usuario: cfg.user || '', actualizado: 'guardando…' }); renderAv(); updateAvBadge();
    try {
      const res = isDemo() ? demoMarcarAvance(cambios) : await api('marcarAvance', { cambios });
      if (tiene) cambios.forEach((c) => (f.tiene[c.componente] = { usuario: res.usuario, actualizado: res.actualizado }));
      toast((tiene ? '✓ ' : '✕ ') + cambios.map((c) => c.componente).join(', ') + ' · #' + f.idPedido + ' ' + f.producto);
    } catch (e) {
      f.tiene = antes; aplicar(null); f.tiene = antes; f.n = A.componentes.filter((k) => f.tiene[k]).length;
      toast('No se guardó: ' + e.message, true);
    }
    renderAv(); updateAvBadge();
  }

  function htmlAvance() {
    const A = avArea(), rows = avFiltradas(), fmt = FMT_DEF;
    const filtro = AV_SIT.find((c) => c[0] === av.sit)[1] + (av.falta ? ' · le falta ' + av.falta : '') + ($('#avProg').checked ? ' · solo programados' : '') + ($('#avQ').value.trim() ? ' · “' + $('#avQ').value.trim() + '”' : '');
    const enc = '<table class="enc"><tr><td class="logo" rowspan="3"><img src="logo-osuhome.png" alt="' + esc(fmt.empresa) + '"></td><td class="tit" rowspan="2">PRODUCTOS EN PROCESO · ' + esc(A.nombre.toUpperCase()) + '</td>' +
      '<td class="meta">Filtro: ' + esc(filtro) + '</td></tr><tr><td class="meta">' + rows.length + ' productos</td></tr><tr><td class="sub">' + esc(fmt.subtitulo) + '</td><td class="meta">Generado: ' + esc(av.data.generado) + '</td></tr></table>';
    return '<div class="page">' + enc + '<table class="det"><tr><th>N° Pedido</th><th>Cliente</th><th>Producto</th><th>Descripción</th><th>Cant.</th><th>F. Entrega</th><th>Programado</th>' +
      A.componentes.map((k) => '<th>' + esc(k) + '</th>').join('') + '<th>Comentarios</th></tr>' +
      rows.map((f) => '<tr><td class="c">' + esc(f.idPedido) + '</td><td>' + esc(f.cliente) + '</td><td><b>' + esc(f.producto) + '</b></td><td>' + esc(f.descripcion) + '</td><td class="c">' + f.cantidad + '</td>' +
        '<td class="c">' + (f.fechaEntrega ? fechaCorta(f.fechaEntrega) : '<small>Sin fecha</small>') + '</td><td class="c">' + (f.primerDia ? fechaCorta(f.primerDia) : '—') + '</td>' +
        A.componentes.map((k) => '<td class="c av-box">' + (f.tiene[k] ? '☑' : '☐') + '</td>').join('') + '<td class="com">' + esc(f.comentarios) + '</td></tr>').join('') + '</table></div>';
  }
  function printAv() {
    if (!av.data) return;
    setPageSize('size: letter landscape; margin: 10mm;');
    $('#printPages').innerHTML = htmlAvance();
    try { window.print(); } catch (e) { /* visor sin impresión */ }
    setTimeout(() => toast('Si no se abrió la impresión, este visor no lo permite: usa la página de GitHub Pages.'), 400);
  }
  function csvAv() {
    if (!av.data) return;
    const A = avArea(), rows = avFiltradas(), q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const out = [['Área', 'N° Pedido', 'Cliente', 'Producto', 'Descripción', 'Cantidad', 'F. Entrega', 'Programado', 'Estado AppSheet', 'Comentarios'].concat(A.componentes, ['Avance'])];
    rows.forEach((f) => out.push([A.nombre, f.idPedido, f.cliente, f.producto, f.descripcion, f.cantidad, f.fechaEntrega, f.primerDia, f.estado, f.comentarios]
      .concat(A.componentes.map((k) => (f.tiene[k] ? 'Sí' : 'No')), [f.n + '/' + A.componentes.length])));
    const blob = new Blob(['﻿' + out.map((r) => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'En_proceso_' + A.nombre.replace(/\s/g, '_') + '_' + av.data.hoy + '.csv';
    document.body.appendChild(link); link.click(); link.remove();
  }

  // ───────── Eventos ─────────
  // ───────── Indicadores de gestión ─────────
  // 18 indicadores en 3 grupos. El servidor devuelve filas ya clasificadas; aquí se filtran por área y se arman los totales.
  const IND_AREA_N = { salas: 'Salas', colchones: 'Colchones', basecamas: 'Base camas', espumas: 'Espumas' };
  const ind = { data: null, sel: 'subida', chip: '' };
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const prom = (arr) => (arr.length ? r1(arr.reduce((s, x) => s + x, 0) / arr.length) : null);
  const semPct = (v, meta, menor) => (v == null ? '' : menor ? (v <= meta ? 'verde' : v <= meta + 10 ? 'amarillo' : 'rojo') : (v >= meta ? 'verde' : v >= meta - 10 ? 'amarillo' : 'rojo'));
  const semDias = (v, meta) => (v == null ? '' : v <= meta ? 'verde' : v <= meta * 1.25 + 0.5 ? 'amarillo' : 'rojo');
  const semCuenta = (v) => (v === 0 ? 'verde' : v <= 2 ? 'amarillo' : 'rojo');
  const cuenta = (rows, est) => (e) => rows.filter((x) => est(x) === e).length;
  const plural = (n, s, p) => n + ' ' + (n === 1 ? s : p || s + 's');
  const fc = (s) => (s ? fechaCorta(String(s).slice(0, 10)) : '—');
  const fh = (s) => (s ? fechaCorta(s.slice(0, 10)) + ' ' + s.slice(11, 16) : '—');
  const A_ = ['Área', (x) => IND_AREA_N[x.area]], PED = ['Pedido', (x) => '#' + x.idPedido], CLI = ['Cliente', (x) => x.cliente], VEN = ['Vendedor', (x) => x.vendedor || '—'];
  const leadMetaDe = (m, x) => ((m.porArea && m.porArea[x.area]) || {}).leadMeta || 6;
  const IND_GRUPOS = { A: 'A · Control administrativo (comercial y registro)', B: 'B · Programación de producción', C: 'C · Resultado de entrega al cliente' };
  const IND_DEF = [
    { k: 'subida', g: 'A', n: 1, t: 'Pedidos subidos a tiempo', src: 'subida', est: (x) => x.estado,
      d: 'Fecha del talonario → fecha en que se sube a AppSheet (Fecha venta). Pedidos con Fecha venta en el periodo.',
      E: { ok: ['A tiempo', 'ok'], tarde: ['Tarde', 'mal'], sindato: ['Sin fecha de talonario', 'neutro'], error: ['Talonario posterior a la subida', 'alerta'] },
      calc(r, m) { const n = cuenta(r, this.est), ok = n('ok'), b = ok + n('tarde'); const v = pct(ok, b);
        return { v, u: '%', meta: '≥ ' + m.IND_SUBIDA_META + '%', sem: semPct(v, m.IND_SUBIDA_META), txt: ok + ' de ' + b + ' pedidos subidos en ≤ ' + plural(m.IND_SUBIDA_DIAS, 'día hábil', 'días hábiles'),
          extra: [n('sindato') && n('sindato') + ' sin fecha de talonario (no cuentan)', n('error') && n('error') + ' con talonario posterior a la subida'] }; },
      cols: [A_, PED, CLI, VEN, ['F. talonario', (x) => fc(x.fechaTalonario)], ['F. subida (venta)', (x) => fc(x.fechaVenta)], ['Días háb.', (x) => (x.dias == null ? '—' : x.dias)]] },
    { k: 'promesa', g: 'A', n: 2, t: 'Promesas imposibles', src: 'subida', est: (x) => x.promesa, menor: true,
      d: 'Pedidos cuyo plazo venta → entrega pactada es menor que el mínimo del área (días hábiles). Pedidos con Fecha venta en el periodo.',
      E: { ok: ['Plazo posible', 'ok'], imposible: ['Promesa imposible', 'mal'], sinfecha: ['Sin fecha de entrega', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), b = n('ok') + n('imposible'), v = pct(n('imposible'), b);
        return { v, u: '%', meta: '≤ ' + m.IND_PROMESA_META + '%', sem: semPct(v, m.IND_PROMESA_META, true), txt: n('imposible') + ' de ' + b + ' pedidos prometidos en menos del mínimo',
          extra: ['Mínimos: ' + Object.keys(IND_AREA_N).map((a) => IND_AREA_N[a] + ' ' + (((m.porArea || {})[a] || {}).promesaMin || '—')).join(' · ') + ' días háb.', n('sinfecha') && n('sinfecha') + ' sin fecha de entrega (no cuentan)'] }; },
      cols: [A_, PED, CLI, VEN, ['F. venta', (x) => fc(x.fechaVenta)], ['F. pactada', (x) => fc(x.fechaPactada)], ['Plazo (días háb.)', (x) => (x.plazo == null ? '—' : x.plazo)], ['Mínimo', (x) => x.minimo]] },
    { k: 'calidad', g: 'A', n: 3, t: 'Calidad del registro', src: 'subida', est: (x) => x.calidad,
      d: 'Pedidos con todo completo: fecha de entrega, vendedor, foto de la factura y productos con cantidad. Pedidos con Fecha venta en el periodo.',
      E: { ok: ['Completo', 'ok'], incompleto: ['Incompleto', 'mal'] },
      calc(r, m) { const n = cuenta(r, this.est), v = pct(n('ok'), r.length), f = {}; r.forEach((x) => (x.faltantes || []).forEach((y) => (f[y] = (f[y] || 0) + 1)));
        return { v, u: '%', meta: '≥ ' + m.IND_CALIDAD_META + '%', sem: semPct(v, m.IND_CALIDAD_META), txt: n('ok') + ' de ' + r.length + ' pedidos completos',
          extra: Object.keys(f).sort((a, b) => f[b] - f[a]).slice(0, 4).map((y) => 'Sin ' + y + ': ' + f[y]) }; },
      cols: [A_, PED, CLI, VEN, ['F. venta', (x) => fc(x.fechaVenta)], ['Le falta', (x) => (x.faltantes || []).join(', ') || '—']] },
    { k: 'remop', g: 'A', n: 4, t: 'Remisión oportuna', src: 'pedidos', inc: (x) => x.enProd, est: (x) => x.remOportuna,
      d: 'Pedidos cuyo último día de producción cae en el periodo: ¿tienen remisión a más tardar N días hábiles después?',
      E: { ok: ['A tiempo', 'ok'], tarde: ['Remisión tarde', 'mal'], sinrem: ['Sin remisión · fuera de plazo', 'mal'], espera: ['Aún en plazo', 'neutro'], encurso: ['Producción hoy o futura', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), ok = n('ok'), b = ok + n('tarde') + n('sinrem'), v = pct(ok, b);
        return { v, u: '%', meta: '≥ ' + m.IND_REMISION_META + '%', sem: semPct(v, m.IND_REMISION_META), txt: ok + ' de ' + b + ' pedidos con remisión en ≤ ' + plural(m.IND_REMISION_DIAS, 'día hábil', 'días hábiles'),
          extra: [n('sinrem') && n('sinrem') + ' producidos sin remisión', n('tarde') && n('tarde') + ' con remisión tarde'] }; },
      cols: [A_, PED, CLI, ['Último día prod.', (x) => fc(x.ultimoDia)], ['Remisión', (x) => fc(x.ultimaRem)], ['Estado AppSheet', (x) => x.estadoApp]] },
    { k: 'estado', g: 'A', n: 5, t: 'Estado al día en AppSheet', src: 'pedidos', inc: (x) => x.enRem, est: (x) => (x.entregadoApp ? 'ok' : 'pendiente'),
      d: 'Pedidos con remisión en el periodo: ¿ya figuran como Entregado en AppSheet?',
      E: { ok: ['Entregado en AppSheet', 'ok'], pendiente: ['Falta marcar Entregado', 'mal'] },
      calc(r, m) { const n = cuenta(r, this.est), v = pct(n('ok'), r.length);
        return { v, u: '%', meta: '≥ ' + m.IND_ESTADO_META + '%', sem: semPct(v, m.IND_ESTADO_META), txt: n('ok') + ' de ' + r.length + ' pedidos con remisión ya marcados Entregado', extra: [] }; },
      cols: [A_, PED, CLI, VEN, ['Remisión', (x) => fc(x.ultimaRem)], ['Estado AppSheet', (x) => x.estadoApp]] },
    { k: 'cupos', g: 'A', n: 6, t: 'Precisión de cupos apartados', src: 'cupos', est: (x) => x.estado,
      d: 'Cupos apartados por los asesores para días del periodo: usados ÷ (usados + liberados + vencidos).',
      E: { Usada: ['Usado', 'ok'], Liberada: ['Liberado', 'alerta'], Vencida: ['Vencido sin usar', 'mal'], Activa: ['Activo (futuro)', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), b = n('Usada') + n('Liberada') + n('Vencida'), v = pct(n('Usada'), b), as = {};
        r.filter((x) => x.estado !== 'Activa').forEach((x) => { const o = (as[x.asesor || '—'] = as[x.asesor || '—'] || [0, 0]); o[1]++; if (x.estado === 'Usada') o[0]++; });
        return { v, u: '%', meta: '≥ ' + m.IND_CUPOS_META + '%', sem: semPct(v, m.IND_CUPOS_META), txt: n('Usada') + ' de ' + b + ' cupos se usaron',
          extra: Object.keys(as).sort((a, b) => as[b][1] - as[a][1]).slice(0, 4).map((a) => a + ': ' + pct(as[a][0], as[a][1]) + '% (' + as[a][1] + ')') }; },
      cols: [A_, ['Día', (x) => fc(x.fecha)], ['Asesor', (x) => x.asesor], CLI, ['Pedido', (x) => (x.idPedido ? '#' + x.idPedido : '—')], ['Categoría', (x) => x.categoria], ['Cant.', (x) => x.cantidad], ['Pts', (x) => r1(x.puntos)]] },
    { k: 'programacion', g: 'B', n: 7, t: 'Tiempo de programación', src: 'programacion', est: (x) => x.estado,
      d: 'Subida a AppSheet → primera vez que producción programa el pedido. Pedidos con Fecha venta en el periodo.',
      E: { ok: ['A tiempo', 'ok'], tarde: ['Tarde', 'mal'], pendiente: ['Sin programar · fuera de plazo', 'mal'], espera: ['Sin programar · aún en plazo', 'neutro'], nopaso: ['Entregado sin programar', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), ok = n('ok'), b = ok + n('tarde') + n('pendiente'), v = pct(ok, b), con = r.filter((x) => x.estado === 'ok' || x.estado === 'tarde');
        return { v, u: '%', meta: '≥ ' + m.IND_PROGRAMAR_META + '%', sem: semPct(v, m.IND_PROGRAMAR_META), txt: ok + ' de ' + b + ' pedidos programados en ≤ ' + plural(m.IND_PROGRAMAR_DIAS, 'día hábil', 'días hábiles'),
          extra: [con.length && 'Promedio: ' + prom(con.map((x) => x.dias)) + ' días hábiles', n('pendiente') && n('pendiente') + ' sin programar fuera de plazo', n('espera') && n('espera') + ' aún en plazo',
            r.some((x) => x.aprox) && r.filter((x) => x.aprox).length + ' con fecha aproximada (antes del historial)'] }; },
      cols: [A_, PED, CLI, VEN, ['F. subida', (x) => fc(x.fechaVenta)], ['1ª programación', (x) => (x.primeraProgramacion ? fh(x.primeraProgramacion) + (x.aprox ? ' ≈' : '') : '—')], ['Días háb.', (x) => (x.dias == null ? '—' : x.dias)]] },
    { k: 'planeado', g: 'B', n: 8, t: 'Programa a tiempo (planeado)', src: 'cumplimiento', est: (x) => x.planeado,
      d: 'Partes programadas en el periodo cuya entrega del proveedor (día de producción + 1) queda en o antes de la fecha pactada con el cliente.',
      E: { ok: ['Sale a tiempo', 'ok'], tarde: ['Sale después de lo pactado', 'mal'], sinfecha: ['Sin fecha pactada', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), b = n('ok') + n('tarde'), v = pct(n('ok'), b);
        return { v, u: '%', meta: '≥ ' + m.IND_PLANEADO_META + '%', sem: semPct(v, m.IND_PLANEADO_META), txt: n('ok') + ' de ' + b + ' partes programadas para salir a tiempo', extra: [n('sinfecha') && n('sinfecha') + ' sin fecha pactada (no cuentan)'] }; },
      cols: [A_, ['Día programado', (x) => fc(x.fecha)], ['Entrega proveedor', (x) => fc(x.entregaProveedor)], ['F. pactada', (x) => fc(x.fechaPactada)], PED, CLI, ['Producto', (x) => x.producto], ['Cant.', (x) => x.cantidad]] },
    { k: 'cumplimiento', g: 'B', n: 9, t: 'Cumplimiento del programa', src: 'cumplimiento', est: (x) => x.estado,
      d: 'Partes programadas en el periodo que se marcaron Terminado a tiempo.',
      E: { atiempo: ['Terminado a tiempo', 'ok'], tarde: ['Terminado tarde', 'mal'], noterminado: ['No terminado · vencido', 'mal'], sinfecha: ['Terminado (sin fecha registrada)', 'neutro'], encurso: ['Hoy o futuro', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), ok = n('atiempo'), b = ok + n('tarde') + n('noterminado'), v = pct(ok, b);
        const pb = r.filter((x) => ['atiempo', 'tarde', 'noterminado'].includes(x.estado)), po = pb.filter((x) => x.estado === 'atiempo');
        return { v, u: '%', meta: '≥ ' + m.IND_CUMPLIMIENTO_META + '%', sem: semPct(v, m.IND_CUMPLIMIENTO_META), txt: ok + ' de ' + b + ' partes terminadas a tiempo' + (m.IND_TOLERANCIA_TERMINADO ? ' (tolerancia ' + plural(m.IND_TOLERANCIA_TERMINADO, 'día') + ')' : ''),
          extra: [pb.length && 'Por puntos: ' + pct(po.reduce((s, x) => s + x.puntos, 0), pb.reduce((s, x) => s + x.puntos, 0)) + ' %', n('noterminado') && n('noterminado') + ' vencidas sin terminar', n('tarde') && n('tarde') + ' terminadas tarde', n('sinfecha') && n('sinfecha') + ' terminadas sin fecha registrada (no cuentan)'] }; },
      cols: [A_, ['Día programado', (x) => fc(x.fecha)], PED, CLI, ['Producto', (x) => x.producto], ['Cant.', (x) => x.cantidad], ['Pts', (x) => r1(x.puntos)], ['Terminado el', (x) => fh(x.fechaTerminado)], ['Días tarde', (x) => x.diasTarde || 0]] },
    { k: 'capacidad', g: 'B', n: 10, t: 'Uso de capacidad', src: 'capacidad', est: (x) => (x.uso == null ? 'sincap' : x.uso > ind.data.metas.IND_CAPACIDAD_MAX ? 'sobrecupo' : x.puntos === 0 ? 'vacio' : x.uso < ind.data.metas.IND_CAPACIDAD_MIN ? 'bajo' : 'ok'),
      d: 'Puntos programados ÷ capacidad diaria, por cada día hábil del periodo (lunes a sábado).',
      E: { ok: ['En rango', 'ok'], bajo: ['Por debajo', 'alerta'], vacio: ['Sin programación', 'neutro'], sobrecupo: ['Sobrecupo', 'mal'], sincap: ['Sin capacidad configurada', 'neutro'] },
      calc(r, m) { const c = r.filter((x) => x.uso != null), pts = c.reduce((s, x) => s + x.puntos, 0), cap = c.reduce((s, x) => s + x.capacidad, 0), v = pct(pts, cap), n = cuenta(r, this.est);
        let sem = v == null ? '' : v >= m.IND_CAPACIDAD_MIN && v <= m.IND_CAPACIDAD_MAX ? 'verde' : v >= m.IND_CAPACIDAD_MIN - 10 && v <= m.IND_CAPACIDAD_MAX + 10 ? 'amarillo' : 'rojo';
        if (sem === 'verde' && n('sobrecupo')) sem = 'amarillo';
        return { v, u: '%', meta: m.IND_CAPACIDAD_MIN + '–' + m.IND_CAPACIDAD_MAX + '%', sem, txt: r1(pts) + ' de ' + r1(cap) + ' puntos disponibles',
          extra: [n('sobrecupo') ? plural(n('sobrecupo'), 'día') + ' con sobrecupo' : 'Sin sobrecupos', n('vacio') && plural(n('vacio'), 'día') + ' sin programación'] }; },
      cols: [A_, ['Día', (x) => DIAS_LARGO[parseISO(x.fecha).getDay()] + ' ' + fc(x.fecha)], ['Puntos', (x) => r1(x.puntos)], ['Capacidad', (x) => x.capacidad || '—'], ['Uso', (x) => (x.uso == null ? '—' : x.uso + '%')]] },
    { k: 'reprog', g: 'B', n: 11, t: 'Reprogramaciones', src: 'reprog', menor: true, est: (x) => (!x.conHistorial ? 'sinhist' : x.vencidas > 0 ? 'vencida' : x.reprogramaciones > 0 ? 'movida' : 'cero'),
      d: 'Partes programadas en el periodo que se movieron de día (menos es mejor).',
      E: { cero: ['Sin mover', 'ok'], movida: ['Reprogramada', 'alerta'], vencida: ['Movida con el día vencido', 'mal'], sinhist: ['Sin historial (anterior)', 'neutro'] },
      calc(r, m) { const con = r.filter((x) => x.conHistorial), mov = con.filter((x) => x.reprogramaciones > 0), n = cuenta(r, this.est), v = pct(mov.length, con.length);
        return { v, u: '%', meta: '≤ ' + m.IND_REPROG_META + '%', sem: semPct(v, m.IND_REPROG_META, true), txt: mov.length + ' de ' + con.length + ' partes movidas de día',
          extra: [mov.length && con.reduce((s, x) => s + x.reprogramaciones, 0) + ' movimientos en total', n('vencida') && n('vencida') + ' movidas con el día ya vencido',
            mov.length && 'Corrimiento promedio: ' + prom(mov.map((x) => x.corrimiento)) + ' días hábiles', n('sinhist') && n('sinhist') + ' sin historial (no cuentan)'] }; },
      cols: [A_, ['Día actual', (x) => fc(x.fecha)], ['Día original', (x) => (x.conHistorial ? fc(x.fechaOriginal) : '—')], PED, CLI, ['Producto', (x) => x.producto], ['Veces movida', (x) => (x.conHistorial ? x.reprogramaciones : '—')], ['Con día vencido', (x) => (x.conHistorial ? x.vencidas : '—')], ['Corrimiento (días)', (x) => (x.conHistorial ? x.corrimiento : '—')]] },
    { k: 'carga', g: 'B', n: 12, t: 'Carga futura', src: 'carga', hoy: true, est: (x) => (x.capacidad && x.puntos > x.capacidad ? 'sobrecupo' : 'ok'),
      d: 'Foto de hoy (no depende del periodo): días de trabajo ya programados de hoy en adelante = puntos sin terminar ÷ capacidad diaria.',
      E: { ok: ['Dentro de capacidad', 'ok'], sobrecupo: ['Sobrecupo', 'mal'] },
      calc(r, m) { const ar = [...new Set(r.map((x) => x.area))], porA = ar.map((a) => r.filter((x) => x.area === a).reduce((s, x) => s + x.dias, 0));
        const v = ar.length ? r1(porA.reduce((s, x) => s + x, 0) / ar.length) : 0;
        const sem = v >= m.IND_CARGA_MIN && v <= m.IND_CARGA_MAX ? 'verde' : v >= m.IND_CARGA_MIN - 1 && v <= m.IND_CARGA_MAX + 2 ? 'amarillo' : 'rojo';
        return { v, u: ' días', meta: m.IND_CARGA_MIN + '–' + m.IND_CARGA_MAX + ' días', sem, txt: r1(r.reduce((s, x) => s + x.puntos, 0)) + ' puntos programados hacia adelante' + (ar.length > 1 ? ' (promedio de las áreas)' : ''),
          extra: [r.length && 'Hasta el ' + fc(r.map((x) => x.fecha).sort().pop())] }; },
      cols: [A_, ['Día', (x) => DIAS_LARGO[parseISO(x.fecha).getDay()] + ' ' + fc(x.fecha)], ['Puntos', (x) => r1(x.puntos)], ['Capacidad', (x) => x.capacidad || '—'], ['Días de trabajo', (x) => x.dias]] },
    { k: 'riesgo', g: 'B', n: 13, t: 'Pendientes sin programar en riesgo', src: 'riesgo', hoy: true, est: (x) => x.estado,
      d: 'Foto de hoy (no depende del periodo): pedidos con unidades sin programar y entrega pactada en pocos días o ya vencida.',
      E: { vencido: ['Entrega ya vencida', 'mal'], riesgo: ['En riesgo', 'alerta'], holgura: ['Con holgura', 'ok'], sinfecha: ['Sin fecha de entrega', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), v = n('riesgo') + n('vencido');
        return { v, u: ' pedidos', meta: '0', sem: semCuenta(v), txt: plural(n('riesgo'), 'pedido') + ' con entrega en ≤ ' + m.IND_RIESGO_DIAS + ' días hábiles',
          extra: [n('vencido') && n('vencido') + ' con la entrega ya vencida', plural(r.length, 'pedido') + ' con unidades sin programar'] }; },
      cols: [A_, PED, CLI, VEN, ['F. pactada', (x) => fc(x.fechaPactada)], ['Días háb. que faltan', (x) => (x.faltan == null ? '—' : x.faltan)], ['Unid. sin programar', (x) => x.pendientes], ['Unid. programadas', (x) => x.programadas]] },
    { k: 'otd', g: 'C', n: 14, t: 'Entregas a tiempo (OTD)', src: 'pedidos', inc: (x) => x.enPactada, est: (x) => x.otd,
      d: 'Pedidos con fecha pactada en el periodo: ¿la remisión salió en o antes de esa fecha?',
      E: { atiempo: ['A tiempo', 'ok'], tarde: ['Tarde', 'mal'], vencido: ['Vencido sin remisión', 'mal'], encurso: ['Aún no vence', 'neutro'], sinremision: ['Entregado en AppSheet sin remisión', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), ok = n('atiempo'), b = ok + n('tarde') + n('vencido'), v = pct(ok, b);
        return { v, u: '%', meta: '≥ ' + m.IND_OTD_META + '%', sem: semPct(v, m.IND_OTD_META), txt: ok + ' de ' + b + ' pedidos entregados a tiempo',
          extra: [n('tarde') && n('tarde') + ' con remisión después de lo pactado', n('vencido') && n('vencido') + ' vencidos sin remisión', n('sinremision') && n('sinremision') + ' entregados sin remisión registrada (no cuentan)'] }; },
      cols: [A_, PED, CLI, VEN, ['F. pactada', (x) => fc(x.fechaPactada)], ['Remisión', (x) => fc(x.ultimaRem)], ['Estado AppSheet', (x) => x.estadoApp]] },
    { k: 'otif', g: 'C', n: 15, t: 'A tiempo y completo (OTIF)', src: 'pedidos', inc: (x) => x.enPactada, est: (x) => x.otif,
      d: 'Igual que OTD, pero además completo: nada de lo programado quedó después de la última remisión.',
      E: { ok: ['A tiempo y completo', 'ok'], incompleto: ['A tiempo pero incompleto', 'alerta'], tarde: ['Tarde', 'mal'], vencido: ['Vencido sin remisión', 'mal'], encurso: ['Aún no vence', 'neutro'], sinremision: ['Entregado en AppSheet sin remisión', 'neutro'] },
      calc(r, m) { const n = cuenta(r, this.est), ok = n('ok'), b = ok + n('incompleto') + n('tarde') + n('vencido'), v = pct(ok, b);
        return { v, u: '%', meta: '≥ ' + m.IND_OTIF_META + '%', sem: semPct(v, m.IND_OTIF_META), txt: ok + ' de ' + b + ' pedidos a tiempo y completos', extra: [n('incompleto') && n('incompleto') + ' a tiempo pero con remisión parcial'] }; },
      cols: [A_, PED, CLI, ['F. pactada', (x) => fc(x.fechaPactada)], ['Último día prod.', (x) => fc(x.ultimoDia)], ['Remisión', (x) => fc(x.ultimaRem)], ['N° remisiones', (x) => x.remisiones]] },
    { k: 'leadtotal', g: 'C', n: 16, t: 'Lead time total', src: 'pedidos', inc: (x) => x.enRem && x.leadTotal != null, est: (x) => (x.leadTotal <= leadMetaDe(ind.data.metas, x) ? 'ok' : 'lento'),
      d: 'Días hábiles promedio desde la venta (subida) hasta la remisión. Pedidos con remisión en el periodo. Meta distinta por área.',
      E: { ok: ['Dentro de la meta', 'ok'], lento: ['Más lento que la meta', 'mal'] },
      calc(r, m) { const v = prom(r.map((x) => x.leadTotal)), meta = prom(r.map((x) => leadMetaDe(m, x))), n = cuenta(r, this.est);
        return { v, u: ' días', meta: '≤ ' + (meta == null ? '—' : meta) + ' días', sem: semDias(v, meta), txt: 'Promedio de ' + plural(r.length, 'pedido') + ' con remisión', extra: [r.length && pct(n('ok'), r.length) + '% dentro de la meta de su área'] }; },
      cols: [A_, PED, CLI, VEN, ['F. venta', (x) => fc(x.fechaVenta)], ['Remisión', (x) => fc(x.ultimaRem)], ['Días háb.', (x) => x.leadTotal], ['Meta', (x) => leadMetaDe(ind.data.metas, x)]] },
    { k: 'leadfab', g: 'C', n: 17, t: 'Lead time de fábrica', src: 'pedidos', inc: (x) => x.enRem && x.leadFabrica != null, est: (x) => (x.leadFabrica <= ind.data.metas.IND_LEAD_FABRICA ? 'ok' : 'lento'),
      d: 'Días hábiles promedio desde el último día programado hasta la remisión. Pedidos con remisión en el periodo.',
      E: { ok: ['Dentro de la meta', 'ok'], lento: ['Más lento que la meta', 'mal'] },
      calc(r, m) { const v = prom(r.map((x) => x.leadFabrica)), n = cuenta(r, this.est);
        return { v, u: ' días', meta: '≤ ' + m.IND_LEAD_FABRICA + ' días', sem: semDias(v, m.IND_LEAD_FABRICA), txt: 'Promedio de ' + plural(r.length, 'pedido') + ' producidos y remisionados', extra: [r.length && pct(n('ok'), r.length) + '% dentro de la meta'] }; },
      cols: [A_, PED, CLI, ['Último día prod.', (x) => fc(x.ultimoDia)], ['Remisión', (x) => fc(x.ultimaRem)], ['Días háb.', (x) => x.leadFabrica]] },
    { k: 'vencidos', g: 'C', n: 18, t: 'Pedidos vencidos abiertos', src: 'pedidos', inc: (x) => x.otd === 'vencido', est: (x) => (!x.ultimoDia ? 'sinprog' : x.terminadas >= x.unidades ? 'producido' : 'enprod'),
      d: 'Pedidos con fecha pactada en el periodo, ya pasada, sin remisión y no marcados Entregado en AppSheet.',
      E: { sinprog: ['Sin programar', 'mal'], enprod: ['Programado, sin terminar', 'alerta'], producido: ['Producido, falta remisión', 'neutro'] },
      calc(r) { const v = r.length, at = r.map((x) => x.atraso);
        return { v, u: ' pedidos', meta: '0', sem: semCuenta(v), txt: v ? 'Atraso promedio: ' + prom(at) + ' días hábiles' : 'Ningún pedido vencido abierto', extra: [v && 'Máximo: ' + Math.max(...at) + ' días hábiles'] }; },
      cols: [A_, PED, CLI, VEN, ['F. pactada', (x) => fc(x.fechaPactada)], ['Días de atraso', (x) => x.atraso], ['Último día prod.', (x) => fc(x.ultimoDia)], ['Estado AppSheet', (x) => x.estadoApp]] },
  ];
  const defDe = (k) => IND_DEF.find((d) => d.k === k);
  function indRango(v) {
    const t = new Date(), lun = monday(t);
    if (v === 'w1') return [iso(lun), iso(t)];
    if (v === 'w0') return [iso(addDays(lun, -7)), iso(addDays(lun, -2))];
    if (v === 'm0') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)];
    if (v === 'm1') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
    if (v === 'd30') return [iso(addDays(t, -29)), iso(t)];
    if (v === 'd90') return [iso(addDays(t, -89)), iso(t)];
    return null;
  }
  const filasDe = (d, area) => (ind.data ? ind.data[d.src] || [] : []).filter((x) => (!area || x.area === area) && (!d.inc || d.inc(x)));
  const filas = (d) => filasDe(d, $('#indArea2').value);
  const uni = (v, u) => (u === '%' ? '%' : v === 1 ? u.replace(/s$/, '') : u);
  const fmtV = (r) => (r.v == null ? '—' : r.v + (r.u === '%' ? '%' : '<small>' + uni(r.v, r.u) + '</small>'));
  function renderInd() {
    const D = ind.data; if (!D) return;
    const m = D.metas, a = $('#indArea2').value, areas = a ? [a] : Object.keys(IND_AREA_N);
    $('#indGen').textContent = (isDemo() ? 'MODO DEMO · ' : '') + 'Calculado ' + (D.generado || '') + ' · ' + fechaCorta(D.desde) + ' a ' + fechaCorta(D.hasta);
    const av = [];
    const sinTal = (D.areas || []).filter((x) => areas.includes(x.area) && !x.tieneTalonario).map((x) => x.nombre);
    if (sinTal.length) av.push('Indicador 1: falta la columna <b>“' + esc(D.columnaTalonario) + '”</b> en AppSheet (' + sinTal.join(', ') + '). Mientras no exista, esos pedidos salen “Sin fecha de talonario”.');
    if (m.historialDesde && D.desde < m.historialDesde) av.push('Indicadores 7, 9 y 11: el historial completo se guarda desde el <b>' + fechaCorta(m.historialDesde) + '</b>. Lo anterior sale como aproximado o sin historial y no cuenta en el %.');
    if (!m.historialDesde) av.push('Indicadores 7, 9 y 11: el historial empieza a guardarse con la primera programación hecha con esta versión del Apps Script.');
    if (D.avisoRemisiones) av.push('Remisiones: ' + esc(D.avisoRemisiones));
    $('#indAvisos').innerHTML = av.map((x) => '<div>' + x + '</div>').join('');
    $('#indKpis').innerHTML = Object.keys(IND_GRUPOS).map((g) => '<h3 class="ind-grupo">' + IND_GRUPOS[g] + '</h3><div class="ind-grid">' + IND_DEF.filter((d) => d.g === g).map((d) => {
      const r = d.calc(filas(d), m);
      const porArea = a ? '' : '<div class="areas">' + Object.keys(IND_AREA_N).map((ar) => { const x = d.calc(filasDe(d, ar), m); return '<span>' + IND_AREA_N[ar] + ': <b>' + (x.v == null ? '—' : x.v + uni(x.v, x.u)) + '</b></span>'; }).join('') + '</div>';
      const ex = r.extra.filter((x) => x);
      return '<button type="button" class="ind-kpi ' + r.sem + (ind.sel === d.k ? ' on' : '') + '" data-ind="' + d.k + '"><span class="n">Indicador ' + d.n + (d.hoy ? ' · foto de hoy' : '') + '</span><span class="tt">' + d.t + '</span>' +
        '<span class="val"><b>' + fmtV(r) + '</b><span>meta ' + r.meta + '</span></span>' +
        '<span class="sub">' + esc(r.txt) + (ex.length ? '<br>' + ex.map(esc).join('<br>') : '') + '</span>' + porArea + '</button>';
    }).join('') + '</div>').join('');
    renderIndDet();
  }
  function indDetFilas() {
    const d = defDe(ind.sel), q = norm($('#indQ').value.trim());
    return filas(d).filter((x) => (!ind.chip || d.est(x) === ind.chip) && (!q || norm([x.idPedido, x.cliente, x.vendedor, x.producto, x.asesor].join(' ')).includes(q)))
      .sort((x, y) => (x.fecha || x.fechaPactada || x.fechaVenta || '').localeCompare(y.fecha || y.fechaPactada || y.fechaVenta || '') || String(x.area).localeCompare(String(y.area)) || String(x.idPedido).localeCompare(String(y.idPedido)));
  }
  function renderIndDet() {
    const d = defDe(ind.sel), E = d.E, todas = filas(d);
    $('#indDetTitulo').textContent = 'Indicador ' + d.n + ' · ' + d.t + ' — detalle';
    $('#indDetNota').textContent = d.d + ' Días hábiles = lunes a sábado.';
    $('#indChips').innerHTML = '<button type="button" data-ich=""' + (ind.chip ? '' : ' class="on"') + '>Todos (' + todas.length + ')</button>' +
      Object.keys(E).map((e) => { const c = todas.filter((x) => d.est(x) === e).length; return c ? '<button type="button" data-ich="' + e + '"' + (ind.chip === e ? ' class="on"' : '') + '>' + E[e][0] + ' (' + c + ')</button>' : ''; }).join('');
    const rows = indDetFilas(), cols = d.cols;
    $('#indCount').textContent = plural(rows.length, 'fila');
    $('#indHead').innerHTML = '<tr>' + cols.map((c) => '<th>' + c[0] + '</th>').join('') + '<th>Resultado</th></tr>';
    $('#indRows').innerHTML = rows.length ? rows.map((x) => { const e = E[d.est(x)] || ['', 'neutro']; return '<tr>' + cols.map((c) => '<td>' + esc(c[1](x)) + '</td>').join('') + '<td><span class="st ' + e[1] + '">' + esc(e[0]) + '</span></td></tr>'; }).join('')
      : '<tr><td colspan="' + (cols.length + 1) + '" class="muted">Sin datos para este filtro.</td></tr>';
  }
  function demoIndicadores(desde, hasta) {
    // Datos ficticios estables para ver la pantalla sin conexión.
    const hoy = iso(new Date()), AR = Object.keys(IND_AREA_N);
    const metas = { historialDesde: iso(addDays(new Date(), -20)), porArea: { salas: { promesaMin: 6, leadMeta: 8 }, colchones: { promesaMin: 3, leadMeta: 5 }, basecamas: { promesaMin: 3, leadMeta: 5 }, espumas: { promesaMin: 2, leadMeta: 4 } },
      IND_SUBIDA_DIAS: 1, IND_SUBIDA_META: 95, IND_PROGRAMAR_DIAS: 1, IND_PROGRAMAR_META: 90, IND_CUMPLIMIENTO_META: 90, IND_TOLERANCIA_TERMINADO: 0, IND_REPROG_META: 10,
      IND_PROMESA_META: 5, IND_CALIDAD_META: 98, IND_REMISION_DIAS: 1, IND_REMISION_META: 95, IND_ESTADO_META: 95, IND_CUPOS_META: 80, IND_PLANEADO_META: 95,
      IND_CAPACIDAD_MIN: 85, IND_CAPACIDAD_MAX: 100, IND_CARGA_MIN: 3, IND_CARGA_MAX: 5, IND_RIESGO_DIAS: 3, IND_OTD_META: 90, IND_OTIF_META: 85, IND_LEAD_FABRICA: 2 };
    const CAP = { salas: 6, colchones: 12, basecamas: 8, espumas: 10 }, PTS = { salas: 2, colchones: 4, basecamas: 1, espumas: 2 };
    const out = { desde, hasta, hoy, generado: new Date().toLocaleString('es-CO'), columnaTalonario: 'Fecha talonario', metas,
      areas: AR.map((a, i) => ({ area: a, nombre: IND_AREA_N[a], tieneTalonario: i !== 2, capacidad: CAP[a] })), subida: [], programacion: [], cumplimiento: [], reprog: [], pedidos: [], cupos: [], capacidad: [], carga: [], riesgo: [] };
    let n = 0; const ptsDia = {};
    for (let d = parseISO(desde); iso(d) <= hasta && iso(d) <= hoy; d = addDays(d, 1)) {
      if (d.getDay() === 0) continue;
      const f = iso(d);
      AR.forEach((area, ai) => {
        for (let k = 0; k < 2; k++) {
          const h = (n * 7 + ai * 3 + k) % 10, id = String(7000 + n++), cli = 'Cliente Demo ' + String.fromCharCode(65 + (n % 20)), ven = 'Asesor ' + (1 + (n % 3));
          const ds = h < 8 ? h % 2 : 3, tal = iso(addDays(d, -ds)), plazo = h === 4 ? 2 : 6 + (h % 4), pact = iso(addDays(d, plazo + 1));
          const falta = h === 6 ? ['foto factura'] : h === 9 && ai === 2 ? ['vendedor'] : [];
          out.subida.push({ area, idPedido: id, cliente: cli, vendedor: ven, fechaVenta: f, fechaPactada: pact, fechaTalonario: ai === 2 ? '' : tal, dias: ai === 2 ? null : ds,
            estado: ai === 2 ? 'sindato' : ds <= 1 ? 'ok' : 'tarde', plazo, minimo: metas.porArea[area].promesaMin, promesa: plazo < metas.porArea[area].promesaMin ? 'imposible' : 'ok', faltantes: falta, calidad: falta.length ? 'incompleto' : 'ok' });
          const dp = h < 7 ? h % 2 : 2 + (h % 2), fp = iso(addDays(d, dp)), pend = fp > hoy;
          out.programacion.push({ area, idPedido: id, cliente: cli, vendedor: ven, fechaVenta: f, primeraProgramacion: pend ? '' : fp + ' 0' + (8 + k) + ':15:00', aprox: false, dias: pend ? 0 : dp, estado: pend ? 'espera' : dp <= 1 ? 'ok' : 'tarde' });
          const fprog = iso(addDays(d, 2 + k)), venc = fprog < hoy;
          const est = !venc ? 'encurso' : h < 7 ? 'atiempo' : h < 9 ? 'tarde' : 'noterminado';
          const ep = iso(addDays(parseISO(fprog), 1));
          const fila = { area, idPedido: id, cliente: cli, producto: ['Sala Kioto', 'Colchón 140x190', 'Combo 1.40', 'Lámina D23 140x190x4'][ai], cantidad: 1 + (h % 2), puntos: PTS[area] * (1 + (h % 2)), fecha: fprog, fechaPactada: pact, entregaProveedor: ep, planeado: ep <= pact ? 'ok' : 'tarde' };
          if (fprog <= hasta) {
            ptsDia[area + fprog] = (ptsDia[area + fprog] || 0) + fila.puntos * (ai === 0 ? 1.4 : 1.2);
            out.cumplimiento.push(Object.assign({}, fila, { estado: est, fechaTerminado: est === 'atiempo' ? fprog + ' 16:30:00' : est === 'tarde' ? ep + ' 09:10:00' : '', diasTarde: est === 'tarde' || est === 'noterminado' ? 1 : 0 }));
            const rp = h === 3 ? 1 : h === 8 ? 2 : 0;
            out.reprog.push(Object.assign({}, fila, { conHistorial: true, fechaOriginal: rp ? iso(addDays(parseISO(fprog), -rp)) : fprog, reprogramaciones: rp, vencidas: h === 8 ? 1 : 0, corrimiento: rp }));
          }
          const rem = h === 5 ? '' : iso(addDays(parseISO(fprog), h === 7 ? 3 : 1)), conRem = rem && rem <= hoy ? rem : '';
          const remOp = fprog >= hoy ? 'encurso' : conRem ? (h === 7 ? 'tarde' : 'ok') : 'sinrem';
          const otd = pact > hasta ? '' : conRem ? (conRem <= pact ? 'atiempo' : 'tarde') : pact < hoy ? 'vencido' : 'encurso';
          out.pedidos.push({ area, idPedido: id, cliente: cli, vendedor: ven, fechaVenta: f, fechaPactada: pact, primerDia: fprog, ultimoDia: fprog, unidades: fila.cantidad, terminadas: est === 'atiempo' || est === 'tarde' ? fila.cantidad : 0,
            primeraRem: conRem, ultimaRem: conRem, remisiones: conRem ? 1 : 0, completo: !!conRem && h !== 2, estadoApp: conRem && h !== 1 ? 'Entregado' : 'Producido( No entregado)', entregadoApp: !!conRem && h !== 1,
            enPactada: !!otd, enRem: !!conRem && conRem <= hasta, enProd: fprog <= hasta, remOportuna: remOp, otd, otif: otd === 'atiempo' ? (h !== 2 ? 'ok' : 'incompleto') : otd,
            leadTotal: conRem ? 3 + dp + (h === 7 ? 3 : 1) + (ai === 0 ? 3 : 0) : null, leadFabrica: conRem ? (h === 7 ? 3 : 1) : null, atraso: otd === 'vencido' ? Math.max(1, (parseISO(hoy) - parseISO(pact)) / 864e5 | 0) : 0 });
        }
        if (n % 4 === 0) out.cupos.push({ area, fecha: iso(addDays(d, 3)), asesor: 'Asesor ' + (1 + (n % 3)), cliente: 'Cliente Demo R' + n, idPedido: n % 3 ? String(7000 + n) : '', categoria: ['Sala Grande', 'Colchón', 'Combo', 'Láminas'][ai], cantidad: 1, puntos: PTS[area],
          estado: iso(addDays(d, 3)) >= hoy ? 'Activa' : ['Usada', 'Usada', 'Usada', 'Liberada', 'Vencida'][n % 5] });
      });
    }
    for (let d = parseISO(desde); iso(d) <= hasta; d = addDays(d, 1)) if (d.getDay() !== 0) AR.forEach((area) => { const p = r1(ptsDia[area + iso(d)] || 0); out.capacidad.push({ area, fecha: iso(d), puntos: p, capacidad: CAP[area], uso: Math.round((p / CAP[area]) * 1000) / 10, pasado: iso(d) < hoy }); });
    AR.forEach((area, ai) => { for (let i = 0, k = 0; k < 3 + ai; i++) { const d = addDays(new Date(), i); if (d.getDay() === 0) continue; k++; const p = r1(CAP[area] * (k === 1 ? 1.1 : 0.9)); out.carga.push({ area, fecha: iso(d), puntos: p, capacidad: CAP[area], dias: Math.round((p / CAP[area]) * 100) / 100 }); } });
    [['salas', -2, 1], ['salas', 2, 2], ['colchones', 1, 1], ['basecamas', 6, 1], ['colchones', 9, 2]].forEach((x, i) => out.riesgo.push({ area: x[0], idPedido: String(8100 + i), cliente: 'Cliente Demo P' + i, vendedor: 'Asesor ' + (1 + (i % 3)), fechaVenta: iso(addDays(new Date(), -5)),
      fechaPactada: iso(addDays(new Date(), x[1])), pendientes: x[2], programadas: 0, faltan: x[1], estado: x[1] < 0 ? 'vencido' : x[1] <= 3 ? 'riesgo' : 'holgura' }));
    return out;
  }
  async function cargarInd() {
    const desde = $('#indDesde').value, hasta = $('#indHasta').value;
    if (!desde || !hasta) return toast('Elige las fechas desde y hasta', true);
    if (hasta < desde) return toast('La fecha final es anterior a la inicial', true);
    $('#indKpis').innerHTML = '<p class="muted">Calculando…</p>';
    try {
      ind.data = isDemo() ? demoIndicadores(desde, hasta) : await api('indicadores', { desde, hasta });
      renderInd();
    } catch (e) { $('#indKpis').innerHTML = '<p class="muted">No se pudo calcular: ' + esc(e.message) + '</p>'; toast(e.message, true); }
  }
  function setIndRango() {
    const r = indRango($('#indRango').value);
    if (r) { $('#indDesde').value = r[0]; $('#indHasta').value = r[1]; }
  }
  function openInd() {
    $('#indArea').classList.add('show'); document.body.classList.add('controlling');
    if (!$('#indDesde').value) setIndRango();
    cargarInd();
  }
  function closeInd() { $('#indArea').classList.remove('show'); document.body.classList.remove('controlling'); }
  const resultadoDe = (d, x) => (d.E[d.est(x)] || [''])[0];
  function csvInd() {
    if (!ind.data) return;
    const d = defDe(ind.sel), q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const txt = [d.cols.map((c) => c[0]).concat('Resultado').map(q).join(';')].concat(indDetFilas().map((x) => d.cols.map((c) => q(c[1](x))).concat(q(resultadoDe(d, x))).join(';'))).join('\r\n');
    descargarCsv(txt, 'Indicador_' + d.n + '_' + d.k + '_' + ind.data.desde + '_a_' + ind.data.hasta + ($('#indArea2').value ? '_' + $('#indArea2').value : '') + '.csv');
  }
  function csvIndResumen() {
    if (!ind.data) return;
    const m = ind.data.metas, q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', a = $('#indArea2').value;
    const head = ['Grupo', 'N°', 'Indicador', 'Resultado', 'Meta', 'Base'].concat(a ? [] : Object.values(IND_AREA_N));
    const filasR = IND_DEF.map((d) => { const r = d.calc(filas(d), m); return [IND_GRUPOS[d.g], d.n, d.t, r.v == null ? '' : r.v + uni(r.v, r.u), r.meta, r.txt]
      .concat(a ? [] : Object.keys(IND_AREA_N).map((ar) => { const x = d.calc(filasDe(d, ar), m); return x.v == null ? '' : x.v + uni(x.v, x.u); })); });
    descargarCsv([head].concat(filasR).map((r) => r.map(q).join(';')).join('\r\n'), 'Indicadores_resumen_' + ind.data.desde + '_a_' + ind.data.hasta + (a ? '_' + a : '') + '.csv');
  }
  function printInd() {
    if (!ind.data) return;
    const m = ind.data.metas, a = $('#indArea2').value, d = defDe(ind.sel);
    const res = IND_DEF.map((x) => { const r = x.calc(filas(x), m); return '<tr><td>' + x.n + '</td><td>' + x.t + '</td><td><b>' + (r.v == null ? '—' : r.v + uni(r.v, r.u)) + '</b></td><td>' + r.meta + '</td><td>' + esc(r.txt) + '</td></tr>'; }).join('');
    setPageSize('size: letter landscape; margin: 10mm;');
    $('#printPages').innerHTML = '<div class="ind-print"><h2>Indicadores de gestión · ' + (a ? IND_AREA_N[a] : 'Todas las áreas') + '</h2><p>Periodo ' + fechaCorta(ind.data.desde) + ' a ' + fechaCorta(ind.data.hasta) + ' · calculado ' + esc(ind.data.generado || '') + '</p>' +
      '<table><thead><tr><th>#</th><th>Indicador</th><th>Resultado</th><th>Meta</th><th>Base</th></tr></thead><tbody>' + res + '</tbody></table>' +
      '<h2>' + esc($('#indDetTitulo').textContent) + '</h2><table><thead><tr>' + d.cols.map((c) => '<th>' + c[0] + '</th>').join('') + '<th>Resultado</th></tr></thead><tbody>' +
      indDetFilas().map((x) => '<tr>' + d.cols.map((c) => '<td>' + esc(c[1](x)) + '</td>').join('') + '<td>' + esc(resultadoDe(d, x)) + '</td></tr>').join('') + '</tbody></table></div>';
    try { window.print(); } catch (e) { /* visor sin impresión */ }
  }
  $('#btnInd').onclick = openInd;
  $('#indClose').onclick = closeInd;
  $('#indReload').onclick = cargarInd;
  $('#indCalc').onclick = cargarInd;
  $('#indCsv').onclick = csvInd;
  $('#indCsvRes').onclick = csvIndResumen;
  $('#indPrint').onclick = printInd;
  $('#indRango').onchange = () => { setIndRango(); if ($('#indRango').value !== 'custom') cargarInd(); };
  $('#indDesde').onchange = $('#indHasta').onchange = () => { $('#indRango').value = 'custom'; };
  $('#indArea2').onchange = () => { ind.chip = ''; renderInd(); };
  $('#indQ').oninput = renderIndDet;
  $('#indKpis').onclick = (e) => { const b = e.target.closest('[data-ind]'); if (!b) return; ind.sel = b.dataset.ind; ind.chip = ''; renderInd(); $('#indDetTitulo').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  $('#indChips').onclick = (e) => { const b = e.target.closest('[data-ich]'); if (!b) return; ind.chip = b.dataset.ich; renderIndDet(); };

  $('#btnAv').onclick = openAv;
  $('#avClose').onclick = closeAv;
  $('#avReload').onclick = loadAv;
  $('#avPrint').onclick = printAv;
  $('#avCsv').onclick = csvAv;
  $('#avKpis').addEventListener('click', (e) => { const b = e.target.closest('[data-ava]'); if (b) { av.area = b.dataset.ava; renderAv(); } });
  $('#avSit').addEventListener('click', (e) => { const b = e.target.closest('[data-avs]'); if (b) { av.sit = b.dataset.avs; renderAv(); } });
  $('#avFalta').addEventListener('change', (e) => { av.falta = e.target.value; renderAv(); });
  $('#avQ').addEventListener('input', renderAv);
  $('#avProg').addEventListener('change', renderAv);
  $('#avRows').addEventListener('change', (e) => { const c = e.target.closest('[data-avk]'); if (c) marcarAv(c.closest('tr').dataset.avd, [c.dataset.avk], c.checked); });
  $('#avRows').addEventListener('click', (e) => { const b = e.target.closest('[data-avall]'); if (b) marcarAv(b.closest('tr').dataset.avd, avArea().componentes, b.dataset.avall === '1'); });
  $('#btnProp').onclick = openProp;
  $('#propClose').onclick = closeProp;
  $('#propAplicar').onclick = aplicarProp;
  $('#propDesde').addEventListener('change', () => renderProp(true));
  $('#propSab').addEventListener('change', () => renderProp(true));
  $('#propSit').addEventListener('click', (e) => { const b = e.target.closest('[data-ps]'); if (b) { prop.sit = b.dataset.ps; renderProp(false); } });
  $('#propRows').addEventListener('change', (e) => { const c = e.target.closest('[data-pk]'); if (!c) return; if (c.checked) prop.sel.add(c.dataset.pk); else prop.sel.delete(c.dataset.pk); renderProp(false); });
  $('#propTodos').addEventListener('change', (e) => { prop.sel = e.target.checked ? new Set(propCur.filas.map((f) => f.key)) : new Set(); renderProp(false); });
  $('#btnRep').onclick = openRep;
  $('#repTipo').addEventListener('change', () => { setTipoRep(); renderRep(); });
  $('#repFecha').addEventListener('change', renderRep);
  $('#repFechaL').addEventListener('click', (e) => { const b = e.target.closest('[data-rf]'); if (!b) return; e.preventDefault(); $('#repFecha').value = b.dataset.rf === '1' ? entregaProv(todayISO()) : todayISO(); renderRep(); });
  $('#repRango').addEventListener('change', () => { const r = repRango($('#repRango').value); if (r) { $('#repDesde').value = r[0]; $('#repHasta').value = r[1]; } renderRep(); });
  ['#repDesde', '#repHasta'].forEach((s) => $(s).addEventListener('change', () => { $('#repRango').value = 'custom'; renderRep(); }));
  $$('.repA').forEach((x) => x.addEventListener('change', renderRep));
  $('#repDetalle').addEventListener('change', () => { if (repData) { $('#repDoc').innerHTML = htmlReporte(repData, $('#repDetalle').checked); const n = $$('#repDoc .page').length; $('#repHojas').textContent = '· ' + n + ' hoja' + (n === 1 ? '' : 's') + ' carta horizontal'; } });
  $('#repCsv').onclick = csvReporte;
  $('#repPrint').onclick = printRep;
  $('#repClose').onclick = closeRep;
  $('#repVista').addEventListener('mousemove', (e) => { const c = e.target.closest('[data-tip]'), t = $('#repTip'); if (!c) { t.hidden = true; return; } t.textContent = c.dataset.tip; t.hidden = false; t.style.left = (e.clientX + 12) + 'px'; t.style.top = (e.clientY - 30) + 'px'; });
  $('#repVista').addEventListener('mouseleave', () => ($('#repTip').hidden = true));
  $('#rItems').addEventListener('input', remTotal);
  $('#rItems').addEventListener('change', remTotal);
  $('#rAdd').onclick = () => { $('#rItems').insertAdjacentHTML('beforeend', remRow({ incluir: true, cantidad: 1, descripcion: '', unitario: '', prog: 'Línea agregada' })); $('#rItems tr:last-child .ri-d').focus(); remTotal(); };
  $('#rPrint').onclick = imprimirRemision;
  $('#remNueva').onclick = () => { $('#rpArea').value = $('#remAreaSel').value || state.area; $('#rpId').value = ''; $('#rpMsg').textContent = ''; $('#dlgRemPick').showModal(); $('#rpId').focus(); };
  $('#rpOk').onclick = async () => {
    const id = $('#rpId').value.trim(); if (!id) { $('#rpMsg').textContent = 'Escribe el número del pedido.'; $('#rpMsg').className = 'msg err'; return; }
    $('#dlgRemPick').close(); const err = await abrirRemision($('#rpArea').value, id);
    if (err) { $('#dlgRemPick').showModal(); $('#rpMsg').textContent = err; $('#rpMsg').className = 'msg err'; }
  };
  $('#rpId').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#rpOk').click(); } });
  $('#btnRem').onclick = openRem;
  $('#remClose').onclick = closeRem;
  $('#remReload').onclick = () => loadRem(false);
  $('#remSheet').onclick = () => loadRem(true);
  $('#remKpis').addEventListener('click', (e) => { const b = e.target.closest('[data-rs]'); if (b) { rem.sit = rem.sit === b.dataset.rs ? 'alerta' : b.dataset.rs; renderRem(); } });
  $('#remSit').addEventListener('click', (e) => { const b = e.target.closest('[data-rs]'); if (b) { rem.sit = b.dataset.rs; renderRem(); } });
  $('#remAreaSel').addEventListener('change', renderRem);
  $('#remQ').addEventListener('input', renderRem);
  $('#remRows').addEventListener('click', (e) => { const ri = e.target.closest('[data-remi]'); if (ri) { const [ar, id] = ri.dataset.remi.split('|'); abrirRemision(ar, id); return; } const b = e.target.closest('[data-goa]'); if (b) { closeRem(); irAPedido(b.dataset.goa, b.dataset.gop, b.dataset.gof); } });
  $('#btnControl').onclick = openControl;
  $('#ctlClose').onclick = closeControl;
  $('#ctlReload').onclick = () => loadCruce(false);
  $('#ctlSheet').onclick = () => loadCruce(true);
  $('#ctlSit').addEventListener('click', (e) => { const b = e.target.closest('[data-sit]'); if (b) { ctl.sit = b.dataset.sit; renderCruce(); } });
  $('#ctlKpis').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ks]'); if (!b) return;
    ctl.sit = b.dataset.ks === 'sin' || b.dataset.ks === 'parcial' ? 'pendiente' : b.dataset.ks; $('#ctlAreaSel').value = b.dataset.ka; renderCruce();
  });
  $('#ctlAreaSel').addEventListener('change', renderCruce);
  $('#ctlQ').addEventListener('input', renderCruce);
  $('#ctlVenc').addEventListener('change', renderCruce);
  $('#ctlRows').addEventListener('click', (e) => { const b = e.target.closest('[data-goa]'); if (b) irAPedido(b.dataset.goa, b.dataset.gop, b.dataset.gof); });
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || state.busy) return; state.area = b.dataset.area; state.vista = 0; state.data = null; load(); });
  const alInicio = () => { $('#days').scrollLeft = 0; };
  $('#prevW').onclick = () => { state.week = addDays(state.week, -7); render(); alInicio(); };
  $('#nextW').onclick = () => { state.week = addDays(state.week, 7); render(); alInicio(); };
  $('#todayW').onclick = () => {
    state.week = monday(new Date()); render();
    const hoy = document.querySelector('#days .day.today'); if (hoy) hoy.scrollIntoView({ block: 'nearest', inline: 'start' }); else alInicio();
  };
  $('#btnReload').onclick = load;
  $('#search').addEventListener('input', renderOrders);
  $('#onlyFree').addEventListener('change', renderOrders);
  $('#fEstado').addEventListener('change', renderOrders);
  $('#capbar').addEventListener('click', (e) => { if (e.target.closest('[data-auto]') && state.data) return toggleAuto(); if (e.target.closest('[data-cond]') && state.data) openCond(); });
  $('#cAdd').onclick = () => { $('#cCats').insertAdjacentHTML('beforeend', catRow({ nombre: '', puntos: '', maxDia: '', claves: '', dias: 5 })); $('#cCats tr:last-child .cn').focus(); };
  $('#cSave').onclick = saveCond;
  ['#cOper', '#cMeta', '#cFija'].forEach((s) => $(s).addEventListener('input', condRes));
  $('#cCats').addEventListener('input', condRes);
  $('#cCats').addEventListener('click', (e) => {
    const tr = e.target.closest('tr'); if (!tr) return;
    if (e.target.closest('[data-up]') && tr.previousElementSibling) tr.parentNode.insertBefore(tr, tr.previousElementSibling);
    if (e.target.closest('[data-down]') && tr.nextElementSibling) tr.parentNode.insertBefore(tr.nextElementSibling, tr);
    if (e.target.closest('[data-delrow]')) tr.remove();
  });
  $('#pSearch').addEventListener('input', renderProg);
  $('#pSearch').addEventListener('focus', renderProg);
  $('#pSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; renderProg(); }
    if (e.key === 'Enter') { const b = $('#pResults button[data-go]'); if (b) irAProgramado(b.dataset.go); }
  });
  $('#pResults').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) irAProgramado(b.dataset.go); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.psearch')) $('#pResults').hidden = true; });
  $('#btnOrders').onclick = openOrders;
  $('#ordPdf').onclick = () => genOrders(false);
  $('#ordMail').onclick = () => genOrders(true);
  $('#ordPrint').onclick = previewOrders;
  $('#prvClose').onclick = closePreview;
  $('#prvPrint').onclick = doPrint;
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('#printArea').classList.contains('show')) closePreview(); else if ($('#propArea').classList.contains('show')) closeProp(); else if ($('#repArea').classList.contains('show')) closeRep(); else if ($('#remArea').classList.contains('show')) closeRem(); else if ($('#ctlArea').classList.contains('show')) closeControl();
  });

  $('#btnSettings').onclick = () => { $('#cfgUrl').value = cfg.url; $('#cfgToken').value = cfg.token; $('#cfgUser').value = cfg.user; $('#dlgSettings').showModal(); };
  $('#cfgSave').onclick = () => {
    cfg.url = $('#cfgUrl').value.trim(); cfg.token = $('#cfgToken').value.trim(); cfg.user = $('#cfgUser').value.trim();
    ls.set('osu_url', cfg.url); ls.set('osu_token', cfg.token); ls.set('osu_user', cfg.user);
    $('#dlgSettings').close(); load();
  };

  // Lista de pedidos: categoría + selección táctil
  $('#orderList').addEventListener('change', (e) => {
    const s = e.target.closest('select[data-cat]'); if (!s) return;
    const f = findProduct(s.dataset.cat); if (!f || !s.value) return renderOrders();
    run('categoria', { idDetalle: f.p.idDetalle, producto: f.p.producto, categoria: s.value }, '“' + f.p.producto + '” queda como ' + s.value + ' (se recordará)');
  });
  $('#orderList').addEventListener('click', (e) => {
    if (e.target.closest('select')) return;
    const p = e.target.closest('.prod:not(.done)'); if (!p) return;
    state.sel = state.sel === p.dataset.det ? null : p.dataset.det;
    document.body.classList.toggle('picking', !!state.sel);
    $$('.prod').forEach((x) => x.classList.toggle('sel', x.dataset.det === state.sel));
  });

  // Calendario: botones
  $('#days').addEventListener('click', (e) => {
    const ad = e.target.closest('[data-adel]'); if (ad) return adelantar(ad.dataset.adel);
    const pick = e.target.closest('[data-pick]'); if (pick && state.sel) return programarProducto(state.sel, pick.dataset.pick);
    const ed = e.target.closest('[data-edit]'); if (ed) return editarParte(ed.dataset.edit);
    const pt = e.target.closest('[data-pts]'); if (pt) return editarPuntos(pt.dataset.pts);
    const pr = e.target.closest('[data-prio]'); if (pr) return elegirPrioridad(pr.dataset.prio);
    const rv = e.target.closest('[data-resv]'); if (rv) return cerrarReserva(rv.dataset.resv);
    const del = e.target.closest('[data-del]'); if (del) { const a = findAsig(del.dataset.del); return run('desasignar', { idAsignacion: del.dataset.del }, a ? a.producto + ' quitado del ' + dayName(a.fecha) : ''); }
  });
  $('#subBar').addEventListener('click', (e) => { const b = e.target.closest('[data-vista]'); if (!b) return; state.vista = +b.dataset.vista; state.sel = null; document.body.classList.remove('picking'); render(); });
  $('#days').addEventListener('change', (e) => { const sl = e.target.closest('[data-slisto]'); if (sl) { const s = subActual(), a = findAsig(sl.dataset.slisto); return run('subListo', { idAsignacion: sl.dataset.slisto, orden: s.orden, listo: sl.checked }, (a ? a.producto + ': ' : '') + s.componente + (sl.checked ? ' listo' : ' pendiente')); } });
  $('#days').addEventListener('change', (e) => { const c = e.target.closest('[data-done]'); if (c) run('marcar', { idAsignacion: c.dataset.done, estado: c.checked ? 'Terminado' : 'Programado' }); });

  // Drag & drop: "p:<idDetalle>" desde la lista, "a:<idAsignacion>" desde el calendario
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest && e.target.closest('.prod, .item'); if (!el) return;
    e.dataTransfer.setData('text/plain', el.dataset.det ? 'p:' + el.dataset.det : 'a:' + el.dataset.asig);
    e.dataTransfer.effectAllowed = 'move';
  });
  $('#days').addEventListener('dragover', (e) => { const d = e.target.closest('.drop'); if (!d) return; e.preventDefault(); $$('.drop.over').forEach((x) => x !== d && x.classList.remove('over')); d.classList.add('over'); });
  $('#days').addEventListener('dragleave', (e) => { const d = e.target.closest('.drop'); if (d && !d.contains(e.relatedTarget)) d.classList.remove('over'); });
  $('#days').addEventListener('drop', (e) => {
    const d = e.target.closest('.drop'); if (!d) return; e.preventDefault(); d.classList.remove('over');
    const v = e.dataTransfer.getData('text/plain');
    if (v.startsWith('p:')) programarProducto(v.slice(2), d.dataset.fecha);
    else if (v.startsWith('a:')) moverParte(v.slice(2), d.dataset.fecha);
  });
  // Soltar una parte del calendario sobre la lista = quitarla del día
  $('#orderList').addEventListener('dragover', (e) => e.preventDefault());
  $('#orderList').addEventListener('drop', (e) => {
    e.preventDefault();
    const v = e.dataTransfer.getData('text/plain');
    if (v.startsWith('a:')) run('desasignar', { idAsignacion: v.slice(2) }, 'Quitado del día');
  });

  // Al abrir: carga el área y, en segundo plano, el contador de “falta programar” del botón Control.
  load().then(async () => {
    try { ctl.data = isDemo() ? demoCruce() : await api('cruce', {}); updateCtlBadge(); } catch (e) { /* Apps Script anterior: sin contador */ }
    try { rem.data = isDemo() ? demoRemisiones() : await api('remisiones', {}); updateRemBadge(); } catch (e) { /* sin hoja de remisiones o versión anterior */ }
  });
})();
