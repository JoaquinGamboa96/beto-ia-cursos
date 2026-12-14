'use strict';
// El curso sale del enlace: /c/<curso>. No hay login, PIN ni código.
const course = decodeURIComponent(window.location.pathname.replace(/\/+$/, '').split('/').pop());
// Modo automático: la burbuja envía el contenido de la página de Moodle donde está pegada.
const AUTO = window.location.pathname.replace(/\/+$/, '') === '/auto';
let pageContext = null;
const params = new URLSearchParams(window.location.search);
if (params.get('vista') === 'compacta') document.body.classList.add('compact');
const el = (id) => document.getElementById(id);
let busy = false;
let courseName = '';
let activities = [];
let materials = [];
const TZ = 'America/Guayaquil';
const fmt = (iso) => new Date(iso).toLocaleString('es-EC', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function timeLeft(iso) {
  const ms = new Date(iso) - Date.now();
  const h = Math.floor(ms / 3600000);
  if (h < 1) return 'menos de 1 hora';
  if (h < 48) return `${h} horas`;
  return `${Math.floor(h / 24)} días`;
}

let isTeacher = false;
let actsChecked = true;

function pending() {
  const now = Date.now();
  return activities.filter((a) => !a.done && (!a.closes || new Date(a.closes) > now));
}

/* ---------- Leer en voz alta (voz del navegador, gratis) ---------- */
let speakingBtn = null;
function speakButton(getText) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'speak';
  b.title = 'Leer en voz alta';
  b.setAttribute('aria-label', 'Leer en voz alta');
  b.textContent = '🔊';
  if (!('speechSynthesis' in window)) { b.hidden = true; return b; }
  b.addEventListener('click', () => {
    const synth = window.speechSynthesis;
    const wasMe = speakingBtn === b;
    synth.cancel();
    if (speakingBtn) speakingBtn.textContent = '🔊';
    speakingBtn = null;
    if (wasMe) return;
    const text = getText().replace(/\[\d+\]/g, '').replace(/[•📌📘📖📝⏰📂🔊↗]/gu, '').slice(0, 4000);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-ES';
    const voice = synth.getVoices().find((v) => /^es(-|_)(EC|MX|US|419|CO|PE|ES)/i.test(v.lang)) || synth.getVoices().find((v) => /^es/i.test(v.lang));
    if (voice) u.voice = voice;
    u.rate = 1;
    u.onend = () => { b.textContent = '🔊'; if (speakingBtn === b) speakingBtn = null; };
    speakingBtn = b;
    b.textContent = '⏹';
    synth.speak(u);
  });
  return b;
}

function richMessage(title, rows, kind) {
  const msg = document.createElement('div');
  msg.className = 'message assistant';
  const bubble = document.createElement('div');
  bubble.className = 'bubble card ' + kind;
  const h = document.createElement('strong');
  h.textContent = title;
  bubble.appendChild(h);
  bubble.appendChild(speakButton(() => bubble.innerText));
  rows.forEach((row) => bubble.appendChild(row));
  msg.appendChild(bubble);
  el('messages').appendChild(msg);
  el('messages').scrollTop = msg.offsetTop - el('messages').offsetTop - 8;
}

let courseOrigin = '';
function linkEl(text, href, cls) {
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  // Los enlaces del propio Moodle se abren en la misma página del curso; los externos, en otra pestaña.
  let sameCourseSite = false;
  try { sameCourseSite = courseOrigin && new URL(href).origin === courseOrigin && !/pluginfile|forcedownload/.test(href); } catch (e) { /* enlace inválido */ }
  a.target = sameCourseSite ? '_top' : '_blank';
  a.rel = 'noopener';
  if (cls) a.className = cls;
  return a;
}

function activityRow(a, kind) {
  const now = Date.now();
  const row = document.createElement('div');
  row.className = 'item';
  const name = document.createElement('b');
  name.textContent = a.name;
  const info = document.createElement('small');
  if (kind === 'done') {
    info.textContent = a.closes ? `Cierre: ${fmt(a.closes)}` : 'Ya cumpliste';
    row.classList.add('done');
  } else if (kind === 'late') {
    info.textContent = `Cerró el ${fmt(a.closes)} y no encontré tu envío`;
    row.classList.add('late');
  } else if (!a.closes) {
    info.textContent = 'Pendiente · sin fecha de cierre';
    row.classList.add('open');
  } else {
    const notYet = a.opens && new Date(a.opens) > now;
    const left = new Date(a.closes) - now;
    info.textContent = notYet
      ? `Abre el ${fmt(a.opens)} · cierra el ${fmt(a.closes)}`
      : `Abierta · cierra en ${timeLeft(a.closes)} (${fmt(a.closes)})`;
    row.classList.add(notYet ? 'soon' : left < 48 * 3600000 ? 'urgent' : 'open');
  }
  const tags = document.createElement('div');
  tags.className = 'pills';
  const notOpen = a.opens && new Date(a.opens) > now;
  const closed = a.closes && new Date(a.closes) <= now;
  const state = document.createElement('span');
  state.className = 'pill ' + (closed ? 'closed' : notOpen ? 'soon' : 'active');
  state.textContent = closed ? '● Inactiva / cerrada' : notOpen ? '● Por abrir' : '● Activa';
  const sent = document.createElement('span');
  sent.className = 'pill ' + (a.done ? 'sent' : 'missing');
  sent.textContent = a.done ? '✓ Enviada' : '○ No enviada';
  tags.append(state);
  if (!isTeacher) tags.append(sent);
  row.append(name, tags, info);
  if (a.link && kind !== 'done') row.appendChild(linkEl('Ir a la actividad ↗', a.link, 'go'));
  return row;
}

function groupTitle(text) {
  const g = document.createElement('div');
  g.className = 'group';
  g.textContent = text;
  return g;
}

function showActivities(auto) {
  const now = Date.now();
  const todo = pending();
  const done = activities.filter((a) => a.done);
  const late = activities.filter((a) => !a.done && a.closes && new Date(a.closes) <= now);
  if (!todo.length && !done.length) {
    if (!auto) addMessage(activities.length ? '¡Bien! No hay actividades abiertas o por abrir en este curso.' : 'No encontré tareas ni cuestionarios en este curso.', 'assistant');
    return;
  }
  const rows = [];
  if (todo.length) {
    if (done.length || late.length) rows.push(groupTitle('Te falta'));
    todo.forEach((a) => rows.push(activityRow(a, 'todo')));
  }
  if (late.length) {
    rows.push(groupTitle('Ya cerraron'));
    late.forEach((a) => rows.push(activityRow(a, 'late')));
  }
  if (done.length) {
    rows.push(groupTitle(`Ya cumpliste (${done.length})`));
    done.slice(0, auto ? 4 : 30).forEach((a) => rows.push(activityRow(a, 'done')));
    if (auto && done.length > 4) rows.push(groupTitle(`… y ${done.length - 4} más`));
  }
  const foot = document.createElement('small');
  foot.className = 'note';
  foot.textContent = isTeacher
    ? 'Estás viendo como docente: cada estudiante verá aquí lo que le falta según lo que haya enviado.'
    : 'Beto revisa tus envíos cada vez que abres el curso.';
  rows.push(foot);
  const title = todo.length
    ? `⏰ Tienes ${todo.length} actividad${todo.length > 1 ? 'es' : ''} pendiente${todo.length > 1 ? 's' : ''}`
    : '✅ ¡Estás al día! No tienes nada pendiente por subir';
  richMessage(title, rows, todo.length ? 'alert' : 'ok');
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

const WANTS_OVERVIEW = /^(resumen|res[uú]meme)|de qu[eé] (trata|va)|qu[eé] (temas|secciones|unidades) (tiene|hay)|contenido del curso|estructura del curso/i;
const WANTS_WHERE = /d[oó]nde (est[aá]n?|encuentro|queda|quedan|hallo|veo|subo|entrego|se entrega)|ubicaci[oó]n de|ll[eé]vame a/i;
const WANTS_GLOSSARY = /glosario|t[eé]rminos clave|conceptos clave|vocabulario/i;
const WANTS_QUIZ = /repaso|\bquiz\b|cuestionario de pr[aá]ctica|preg[uú]ntame|eval[uú]ame|practicar|ponme a prueba/i;
const WANTS_FILES = /descarg|\bbajar\b|(los|ver|mis) (materiales|archivos|recursos)|(materiales|archivos|recursos) del curso/i;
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
  if (role === 'assistant') bubble.appendChild(speakButton(() => body));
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

function applyCourse(data) {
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
}

function startAuto() {
  let greeted = false;
  let actsShown = false;
  el('modeLabel').textContent = 'Leyendo el curso…';
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !e.data) return;
    if (e.data.type === 'beto-contexto') {
      const ctx = e.data.data || {};
      pageContext = {
        course: String(ctx.course || 'Curso').slice(0, 200), sections: Array.isArray(ctx.sections) ? ctx.sections : [],
        items: Array.isArray(ctx.items) ? ctx.items : [], faq: Array.isArray(ctx.faq) ? ctx.faq : [],
      };
      try { courseOrigin = new URL(ctx.url).origin; } catch (err) { courseOrigin = ''; }
      glossaryCache = null;
      const acts = Array.isArray(ctx.activities) ? ctx.activities : [];
      isTeacher = !!ctx.teacher;
      actsChecked = ctx.checked !== false;
      applyCourse({
        name: pageContext.course, mode: 'demo', activities: acts, materials: ctx.materials || [],
        notice: 'Beto lee el contenido y los archivos de este curso. Ante dudas, consulta a tu docente.',
        suggestions: ['📘 Resumen del curso', '📖 Glosario', '📝 Preguntas de repaso', '⏰ ¿Qué me falta?', '📂 Ver los materiales'],
      });
      if (!greeted) { greeted = true; greet(); }
      if (actsChecked && !actsShown) { actsShown = true; showActivities(true); }
    } else if (e.data.type === 'beto-progreso') {
      const p = e.data;
      el('readStatus').hidden = false;
      el('readStatus').textContent = p.end
        ? `📚 Leí ${p.read} archivo${p.read === 1 ? '' : 's'} del curso.`
        : `📚 Leyendo los archivos del curso… ${p.done} de ${p.total}`;
    }
  });
  window.parent.postMessage({ type: 'beto-listo' }, '*');
  setTimeout(() => {
    if (!pageContext) {
      el('modeLabel').textContent = 'Sin curso';
      addMessage('Para usar este modo, pega la burbuja de Beto en la página de un curso de Moodle.', 'assistant');
    }
  }, 4000);
}

function showOverview() {
  const secs = (pageContext && pageContext.sections || []).filter((s) => !/^Archivo: /.test(s.title));
  if (!secs.length) { addMessage('Todavía no pude leer el contenido del curso.', 'assistant'); return; }
  const rows = secs.map((s) => {
    const row = document.createElement('div');
    row.className = 'item';
    const b = document.createElement('b');
    b.textContent = s.title;
    const small = document.createElement('small');
    const first = s.text.split('\n').map((x) => x.replace(/^•\s*/, '').trim()).filter((x) => x.length > 3).slice(0, 4).join(' · ');
    small.textContent = first.slice(0, 220) + (first.length > 220 ? '…' : '');
    row.append(b, small);
    return row;
  });
  richMessage(`📘 ${courseName}: ${secs.length} sección${secs.length === 1 ? '' : 'es'}`, rows, 'overview');
}

/* ---------- Mapa del curso: «¿dónde está…?» ---------- */
const STOPWORDS = new Set('donde esta estan encuentro queda quedan hallo veo subo entrego entrega llevame ubicacion como cual cuales que del las los una uno para por con sobre curso the'.split(' '));
const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const words = (t) => plain(t).match(/[a-z0-9]{3,}/g)?.filter((w) => !STOPWORDS.has(w)).map((w) => w.replace(/(es|s)$/, '')) || [];

function showWhere(question) {
  const q = words(question);
  const pool = [...(pageContext?.items || []), ...materials.map((m) => ({ name: m.title, kind: m.type || 'archivo', link: m.link, section: m.group }))];
  const scored = pool.map((it) => {
    const w = new Set(words(it.name + ' ' + (it.section || '')));
    const hits = q.filter((t) => [...w].some((x) => x.startsWith(t) || t.startsWith(x))).length;
    return { it, score: hits + (q.every((t) => words(it.name).some((x) => x.startsWith(t))) ? 1 : 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  const seen = new Set();
  const best = scored.filter((x) => !seen.has(x.it.link) && seen.add(x.it.link)).slice(0, 5);
  if (!best.length) { addMessage('No encontré eso en el curso. Prueba con otra palabra, por ejemplo el nombre de la tarea o del archivo.', 'assistant'); return; }
  const kinds = { assign: 'Tarea', quiz: 'Cuestionario', forum: 'Foro', resource: 'Archivo', folder: 'Carpeta', url: 'Enlace', page: 'Página', label: 'Texto' };
  const rows = best.map(({ it }) => {
    const row = document.createElement('div');
    row.className = 'item';
    const b = document.createElement('b');
    b.textContent = it.name;
    const small = document.createElement('small');
    small.textContent = `${kinds[it.kind] || it.kind}${it.section && it.section !== it.name ? ' · en ' + it.section : ''}`;
    row.append(b, small, linkEl('Ir ahí ↗', it.link, 'go'));
    return row;
  });
  richMessage('🧭 Esto es lo que encontré en el curso', rows, 'map');
}

/* ---------- Glosario automático ---------- */
let glossaryCache = null;
async function postPage(path) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ course: pageContext.course, sections: pageContext.sections }) });
  if (!r.ok) throw new Error('No se pudo procesar el material.');
  return r.json();
}

async function showGlossary() {
  if (!pageContext) return;
  const pendingMsg = addMessage('Buscando términos y definiciones en el material…', 'assistant');
  try {
    if (!glossaryCache) glossaryCache = (await postPage('/api/glossary')).terms;
    pendingMsg.remove();
    if (!glossaryCache.length) { addMessage('No encontré definiciones claras en el material (frases del tipo «X es…» o «X: …»).', 'assistant'); return; }
    const rows = glossaryCache.map((g) => {
      const row = document.createElement('div');
      row.className = 'item';
      const b = document.createElement('b');
      b.textContent = g.term;
      const small = document.createElement('small');
      small.textContent = g.definition;
      const src = document.createElement('small');
      src.className = 'src';
      src.textContent = 'Fuente: ' + g.source;
      row.append(b, small, src);
      return row;
    });
    richMessage(`📖 Glosario del curso (${glossaryCache.length} términos)`, rows, 'glossary');
  } catch (e) { pendingMsg.remove(); addMessage(e.message, 'assistant'); }
}

/* ---------- Preguntas de repaso ---------- */
async function showQuiz() {
  if (!pageContext) return;
  const pendingMsg = addMessage('Armando preguntas de repaso con el material…', 'assistant');
  try {
    const { questions } = await postPage('/api/quiz');
    pendingMsg.remove();
    if (!questions.length) { addMessage('Todavía no hay suficiente texto en el material para armar preguntas. Espera a que termine de leer los archivos.', 'assistant'); return; }
    let answered = 0, right = 0;
    const score = document.createElement('small');
    score.className = 'note';
    score.textContent = `Responde las ${questions.length} preguntas.`;
    const rows = questions.map((q, i) => {
      const row = document.createElement('div');
      row.className = 'item quiz';
      const b = document.createElement('b');
      b.textContent = `${i + 1}. ${q.type === 'vf' ? '¿Verdadero o falso?' : 'Completa la frase:'}`;
      const text = document.createElement('small');
      text.className = 'qtext';
      text.textContent = q.text;
      const opts = document.createElement('div');
      opts.className = 'opts';
      const why = document.createElement('small');
      why.className = 'why';
      why.hidden = true;
      q.options.forEach((o) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = o;
        btn.addEventListener('click', () => {
          opts.querySelectorAll('button').forEach((x) => {
            x.disabled = true;
            if (x.textContent === q.answer) x.classList.add('ok');
          });
          const good = o === q.answer;
          if (!good) btn.classList.add('bad');
          answered++; if (good) right++;
          why.hidden = false;
          why.textContent = (good ? '✅ ¡Correcto! ' : '❌ No exactamente. ') + 'En el material: «' + q.explanation + '» (' + q.source + ')';
          score.textContent = answered === questions.length
            ? `Resultado: ${right} de ${questions.length}. ${right === questions.length ? '¡Excelente!' : 'Pide otro repaso para practicar más.'}`
            : `Llevas ${right} de ${answered}.`;
        });
        opts.appendChild(btn);
      });
      row.append(b, text, opts, why);
      return row;
    });
    rows.push(score);
    richMessage('📝 Preguntas de repaso', rows, 'quizcard');
  } catch (e) { pendingMsg.remove(); addMessage(e.message, 'assistant'); }
}

async function loadCourse() {
  if (AUTO) { startAuto(); return; }
  try {
    const r = await fetch(`/api/course/${encodeURIComponent(course)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Este curso no está disponible. Revisa el enlace.');
    const data = await r.json();
    applyCourse(data);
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
  const local = AUTO && (
    WANTS_WHERE.test(question) ? () => showWhere(question)
      : WANTS_GLOSSARY.test(question) ? showGlossary
        : WANTS_QUIZ.test(question) ? showQuiz : null);
  if (local) {
    el('messageInput').value = '';
    addMessage(question, 'user');
    local();
    return;
  }
  if (AUTO && WANTS_OVERVIEW.test(question)) {
    el('messageInput').value = '';
    addMessage(question, 'user');
    showOverview();
    return;
  }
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
    const r = AUTO
      ? await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, course: pageContext ? pageContext.course : 'Curso', sections: pageContext ? pageContext.sections : [], faq: pageContext ? pageContext.faq.slice(0, 60) : [] })
      })
      : await fetch(`/api/chat/${encodeURIComponent(course)}`, {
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
