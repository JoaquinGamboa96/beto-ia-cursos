'use strict';
// El curso sale del enlace: /c/<curso>. No hay login, PIN ni código.
const course = decodeURIComponent(window.location.pathname.replace(/\/+$/, '').split('/').pop());
const params = new URLSearchParams(window.location.search);
if (params.get('vista') === 'compacta') document.body.classList.add('compact');
const el = (id) => document.getElementById(id);
let busy = false;
let courseName = '';
let activities = [];
let materials = [];
const TZ = 'America/Guayaquil';
const fmt = (iso) => new Date(iso).toLocaleString('es-EC', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function timeLeft(iso) {
  const ms = new Date(iso) - Date.now();
  const h = Math.floor(ms / 3600000);
  if (h < 1) return 'menos de 1 hora';
  if (h < 48) return `${h} horas`;
  return `${Math.floor(h / 24)} días`;
}

function pending() {
  const now = Date.now();
  return activities.filter((a) => new Date(a.closes) > now);
}

function richMessage(title, rows, kind) {
  const msg = document.createElement('div');
  msg.className = 'message assistant';
  const bubble = document.createElement('div');
  bubble.className = 'bubble card ' + kind;
  const h = document.createElement('strong');
  h.textContent = title;
  bubble.appendChild(h);
  rows.forEach((row) => bubble.appendChild(row));
  msg.appendChild(bubble);
  el('messages').appendChild(msg);
  el('messages').scrollTop = msg.offsetTop - el('messages').offsetTop - 8;
}

function linkEl(text, href, cls) {
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  if (cls) a.className = cls;
  return a;
}

function showActivities(auto) {
  const list = pending();
  if (!list.length) {
    if (!auto) addMessage(activities.length ? '¡Bien! No hay actividades abiertas o por abrir en este curso.' : 'Este curso no tiene actividades con fecha registradas en Beto.', 'assistant');
    return;
  }
  const now = Date.now();
  const rows = list.map((a) => {
    const row = document.createElement('div');
    row.className = 'item';
    const name = document.createElement('b');
    name.textContent = a.name;
    const info = document.createElement('small');
    const notYet = a.opens && new Date(a.opens) > now;
    const left = new Date(a.closes) - now;
    info.textContent = notYet
      ? `Abre el ${fmt(a.opens)} · cierra el ${fmt(a.closes)}`
      : `Abierta · cierra en ${timeLeft(a.closes)} (${fmt(a.closes)})`;
    row.classList.add(notYet ? 'soon' : left < 48 * 3600000 ? 'urgent' : 'open');
    row.append(name, info);
    if (a.link) row.appendChild(linkEl('Ir a la actividad ↗', a.link, 'go'));
    return row;
  });
  const foot = document.createElement('small');
  foot.className = 'note';
  foot.textContent = 'Recordatorio según las fechas del curso. Si ya la enviaste, ignora este aviso.';
  rows.push(foot);
  richMessage(`⏰ Tienes ${list.length} actividad${list.length > 1 ? 'es' : ''} pendiente${list.length > 1 ? 's' : ''}`, rows, 'alert');
}

function showMaterials() {
  if (!materials.length) { addMessage('Este curso todavía no tiene materiales para descargar registrados en Beto.', 'assistant'); return; }
  const rows = [];
  let group = '';
  materials.forEach((m) => {
    if (m.group !== group) {
      group = m.group;
      const g = document.createElement('div');
      g.className = 'group';
      g.textContent = group;
      rows.push(g);
    }
    const row = document.createElement('div');
    row.className = 'item file';
    const tag = document.createElement('span');
    tag.className = 'tag ' + (m.type || 'doc').toLowerCase();
    tag.textContent = m.type || 'DOC';
    row.append(tag, linkEl(m.title, m.link, 'dl'));
    rows.push(row);
  });
  richMessage('📂 Materiales del curso para descargar', rows, 'files');
}

const WANTS_FILES = /descarg|material|\bpdf\b|\bppt|presentaci|diapositiva/i;
const WANTS_TODO = /pendiente|recordatorio|me falta|faltan|falta|por entregar|fecha.*(cierre|entrega|limite)|cuando (cierra|vence)|actividades/i;

function addMessage(body, role, sources = []) {
  const msg = document.createElement('div');
  msg.className = 'message ' + role;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = body; // Nunca usar innerHTML con respuestas o documentos.
  if (sources.length) {
    const cite = document.createElement('div');
    cite.className = 'sources';
    cite.textContent = 'Fuentes: ' + sources.map((s, i) => `[${i + 1}] ${s.source} — ${s.location}`).join(' · ');
    bubble.appendChild(cite);
  }
  msg.appendChild(bubble);
  el('messages').appendChild(msg);
  el('messages').scrollTop = el('messages').scrollHeight;
  return msg;
}

function greet() {
  el('messages').replaceChildren();
  addMessage(`¡Hola! Soy Beto 👋\n¿Qué deseas saber sobre ${courseName || 'el curso'}? Te respondo con el material del curso y su fuente.`, 'assistant');
}

function showSuggestions(list) {
  const box = el('suggestions');
  box.replaceChildren();
  list.forEach((q) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'suggestion';
    b.textContent = q;
    b.addEventListener('click', () => ask(q));
    box.appendChild(b);
  });
  box.hidden = list.length === 0;
}

async function loadCourse() {
  try {
    const r = await fetch(`/api/course/${encodeURIComponent(course)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Este curso no está disponible. Revisa el enlace.');
    const data = await r.json();
    courseName = data.name;
    document.title = `Beto · ${data.name}`;
    el('courseName').textContent = data.name;
    el('chatSubtitle').textContent = data.name;
    el('modeLabel').textContent = data.mode === 'ai' ? 'IA activada' : 'Modo material del curso';
    el('disclaimer').textContent = data.notice;
    activities = data.activities || [];
    materials = data.materials || [];
    el('materialsButton').hidden = !materials.length;
    el('todoButton').hidden = !activities.length;
    showSuggestions(data.suggestions || []);
    greet();
    showActivities(true);
  } catch (e) {
    el('courseName').textContent = e.message;
    el('modeLabel').textContent = 'Sin conexión';
    addMessage(e.message, 'assistant');
    el('sendButton').disabled = true;
  }
}

async function ask(question) {
  if (busy || !question || question.length < 4) return;
  if (WANTS_FILES.test(question) && materials.length) {
    el('messageInput').value = '';
    addMessage(question, 'user');
    showMaterials();
    return;
  }
  if (WANTS_TODO.test(question) && activities.length) {
    el('messageInput').value = '';
    addMessage(question, 'user');
    showActivities(false);
    return;
  }
  busy = true;
  el('sendButton').disabled = true;
  el('messageInput').value = '';
  addMessage(question, 'user');
  const pending = addMessage('Buscando en el material del curso…', 'assistant');
  try {
    const r = await fetch(`/api/chat/${encodeURIComponent(course)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question })
    });
    const data = await r.json();
    if (!r.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No se pudo procesar la consulta.');
    pending.remove();
    addMessage(data.answer, 'assistant', data.sources);
  } catch (e) {
    pending.remove();
    addMessage('No se pudo completar la consulta: ' + String(e.message || 'error'), 'assistant');
  } finally { busy = false; el('sendButton').disabled = false; el('messageInput').focus(); }
}

el('chatForm').addEventListener('submit', (e) => { e.preventDefault(); ask(el('messageInput').value.trim()); });
el('resetButton').addEventListener('click', () => { greet(); showActivities(true); });
el('materialsButton').addEventListener('click', showMaterials);
el('todoButton').addEventListener('click', () => showActivities(false));
loadCourse();
