'use strict';
// El curso sale del enlace: /c/<curso>. No hay login, PIN ni código.
const course = decodeURIComponent(window.location.pathname.replace(/\/+$/, '').split('/').pop());
const params = new URLSearchParams(window.location.search);
if (params.get('vista') === 'compacta') document.body.classList.add('compact');
const el = (id) => document.getElementById(id);
let busy = false;
let courseName = '';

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
    showSuggestions(data.suggestions || []);
    greet();
  } catch (e) {
    el('courseName').textContent = e.message;
    el('modeLabel').textContent = 'Sin conexión';
    addMessage(e.message, 'assistant');
    el('sendButton').disabled = true;
  }
}

async function ask(question) {
  if (busy || !question || question.length < 4) return;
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
el('resetButton').addEventListener('click', greet);
loadCourse();
