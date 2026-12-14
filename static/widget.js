/* Burbuja flotante "Pregúntale a Beto".
 *
 * Modo automático (recomendado, el MISMO código para todos los cursos):
 *   <script src="https://TU-SITIO/static/widget.js" defer></script>
 *   Beto lee la página del curso donde está pegado: secciones, textos, actividades con fechas
 *   y archivos. No hay que configurar nada por curso.
 *
 * Modo carpeta (material cargado en knowledge/<curso>):
 *   <script src="https://TU-SITIO/static/widget.js" data-curso="nombre-de-la-carpeta" defer></script>
 */
(function () {
  'use strict';
  var script = document.currentScript || document.querySelector('script[src*="widget.js"]');
  if (!script || window.__betoWidget) return;
  window.__betoWidget = true;
  var origin = new URL(script.src, window.location.href).origin;
  var curso = (script.getAttribute('data-curso') || '').trim();
  var auto = !curso || curso === 'auto';
  if (!auto && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(curso)) return;
  var texto = script.getAttribute('data-texto') || 'Pregúntale a Beto';

  /* ---------- Lectura automática de la página de Moodle ---------- */
  var MONTHS = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8,
    octubre: 9, noviembre: 10, diciembre: 11, january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6,
    august: 7, september: 8, october: 9, november: 10, december: 11 };

  function clean(t) { return String(t || '').replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim(); }

  function parseDate(t) {
    // "martes, 15 de diciembre de 2026, 00:00"  |  "Tuesday, 15 December 2026, 12:00 AM"
    var m = /(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\s+(?:de\s+)?(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*([ap]\.?\s?m\.?)?)?/i.exec(t);
    if (!m) return null;
    var month = MONTHS[m[2].toLowerCase()];
    if (month === undefined) return null;
    var h = m[4] ? parseInt(m[4], 10) : 23, min = m[5] ? parseInt(m[5], 10) : 59;
    if (m[6]) { var pm = /p/i.test(m[6]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    return new Date(parseInt(m[3], 10), month, parseInt(m[1], 10), h, min);
  }

  function readDates(text) {
    var opens = null, closes = null;
    text.split(/\n|(?=(?:Abre|Abrió|Apertura|Fecha de apertura|Disponible desde|Desde|Cierra|Cerró|Cierre|Fecha de cierre|Disponible hasta|Hasta|Vence|Venció|Vencimiento|Fecha de entrega|Fecha límite|Opens|Opened|Closes|Closed|Due)\s*:)/i).forEach(function (part) {
      var label = /^\s*([^:]+):/.exec(part);
      if (!label) return;
      var d = parseDate(part);
      if (!d) return;
      if (/abr|apert|desde|open/i.test(label[1])) opens = d;
      else if (/cierr|cerr|vence|venci|entrega|l[ií]mite|hasta|close|due/i.test(label[1])) closes = d;
    });
    return { opens: opens, closes: closes };
  }

  function activityName(li) {
    // En orden de preferencia: algunos temas envuelven el nombre en .activitytitle junto al ícono.
    var n = li.querySelector('.instancename') || li.querySelector('.activityname') || li.querySelector('.activitytitle');
    if (!n) return '';
    var copy = n.cloneNode(true);
    copy.querySelectorAll('.accesshide, .sr-only, .visually-hidden').forEach(function (x) { x.remove(); });
    return clean(copy.textContent).split('\n')[0];
  }

  // Actividades que el estudiante debe entregar o rendir.
  var TRACKED = /^(assign|quiz|workshop|lesson|h5pactivity|scorm|lti|feedback|choice|forum)$/;

  function isDone(li) {
    var id = (li.id || '').replace('module-', '');
    var idx = id && document.querySelector('[data-for="cm"][data-id="' + id + '"] [data-for="cm_completion"]');
    // 1 = completada, 2 = aprobada (Moodle). Sin finalización, Moodle pone NaN o 0.
    if (idx && /^[12]$/.test(idx.getAttribute('data-value') || '')) return true;
    var info = li.querySelector('[data-region="completionrequirements"], [data-region="completion-info"], .completion-info, .automatic-completion-conditions');
    if (!info) return false;
    var badges = info.querySelectorAll('.badge, [role="listitem"], button');
    if (!badges.length) return /\b(hecho|done|completad|finalizad)/i.test(info.textContent) && !/por hacer|to do/i.test(info.textContent);
    return Array.prototype.every.call(badges, function (b) { return /hecho|done|completad|finalizad/i.test(b.textContent) && !/por hacer|to do|sin hacer/i.test(b.textContent); });
  }

  function fileType(href, label) {
    var s = (href + ' ' + label).toLowerCase();
    if (/export\/pptx|\.pptx?\b/.test(s)) return 'PPTX';
    if (/export\/pdf|\.pdf\b|\bpdf\b/.test(s)) return 'PDF';
    if (/\.docx?\b/.test(s)) return 'DOCX';
    if (/\.xlsx?\b/.test(s)) return 'XLSX';
    if (/drive\.google|docs\.google/.test(s)) return 'DRIVE';
    if (/\.(mp4|mov|avi)\b|youtube|youtu\.be|vimeo/.test(s)) return 'VIDEO';
    return 'ARCHIVO';
  }

  function readCourse() {
    var root = document.querySelector('#region-main .course-content') || document.querySelector('#region-main') || document.body;
    var titleEl = document.querySelector('.page-header-headings h1, #page-header h1, h1');
    var course = clean(titleEl ? titleEl.textContent : document.title) || document.title;
    var sections = [], activities = [], materials = [], seen = {}, items = [], faq = [];
    var pageUrl = window.location.href.split('#')[0];

    function addMaterial(title, href, group) {
      if (!href || seen[href] || !(/^https:\/\//.test(href) || sameSite(href))) return;
      if (!/pluginfile\.php|mod\/(resource|folder|url|page)\/view|export\/(pdf|pptx)|drive\.google|docs\.google/.test(href)) return;
      seen[href] = 1;
      var name = clean(title) || decodeURIComponent(href.split('?')[0].split('/').pop() || 'Archivo');
      materials.push({ title: name.slice(0, 160), group: (group || 'Materiales').slice(0, 80), type: fileType(href, name), link: href });
    }

    var secEls = root.querySelectorAll('li.section, .course-section');
    if (!secEls.length) secEls = [root];
    Array.prototype.forEach.call(secEls, function (sec) {
      var nameEl = sec.querySelector('.sectionname, .course-section-header h3, h3');
      var secName = clean(nameEl ? nameEl.textContent : '') || course;
      var secLink = sec.id ? pageUrl + '#' + sec.id : pageUrl;
      if (sec !== root) items.push({ name: secName.slice(0, 160), kind: 'Sección', link: secLink, section: secName });
      var parts = [];
      var summary = sec.querySelector('.summarytext, .summary');
      if (summary) parts.push(clean(summary.innerText || summary.textContent));
      sec.querySelectorAll('li.activity').forEach(function (li) {
        var type = ((/modtype_(\w+)/.exec(li.className) || [])[1] || '');
        var name = activityName(li);
        var link = li.querySelector('a.aalink, .activityname a, .activity-instance a');
        var datesEl = li.querySelector('[data-region="activity-dates"], .activity-dates');
        var body = li.querySelector('.activity-altcontent, .contentwithoutlink, .description, .no-overflow');
        if (name && link) items.push({ name: name.slice(0, 160), kind: type || 'actividad', link: link.href, section: secName });
        var line = name ? '• ' + name : '';
        if (datesEl) line += (line ? ' — ' : '') + clean(datesEl.innerText || datesEl.textContent).replace(/\n/g, ' ');
        if (line) parts.push(line);
        if (body) parts.push(clean(body.innerText || body.textContent));
        var d = datesEl ? readDates(datesEl.innerText || datesEl.textContent) : {};
        if (name && (d.closes || TRACKED.test(type))) {
          activities.push({ name: name.slice(0, 120), opens: d.opens ? d.opens.toISOString() : null,
            closes: d.closes ? d.closes.toISOString() : null, link: link ? link.href : '', done: isDone(li),
            type: type, section: secName.slice(0, 120) });
        }
        if (link && /^(resource|folder|url|page)$/.test(type)) addMaterial(name, link.href, secName);
        li.querySelectorAll('a[href]').forEach(function (a) { addMaterial(a.textContent || name, a.href, secName); });
        li.querySelectorAll('iframe[src]').forEach(function (f) { addMaterial(name || f.title, f.src, secName); });
      });
      if (!sec.querySelector('li.activity')) parts.push(clean(sec.innerText || sec.textContent));
      var text = parts.filter(Boolean).join('\n\n');
      if (text) sections.push({ title: secName.slice(0, 200), text: text.slice(0, 20000) });
    });
    // Preguntas frecuentes del docente: cualquier texto del curso con pares «P: …» / «R: …».
    var faqRe = /(?:^|\s)(?:P|Pregunta)\s*[:)]\s*([^\n]{4,300}?)\s+(?:R|Respuesta)\s*[:)]\s*([^\n]{2,2000}?)(?=\s(?:P|Pregunta)\s*[:)]|\n|$)/gi;
    var whole = root.innerText || root.textContent || '';
    var m;
    while ((m = faqRe.exec(whole)) && faq.length < 60) faq.push({ q: clean(m[1]), a: clean(m[2]) });
    // Solo quien puede editar el curso ve el botón «Modo de edición». Con «Cambiar rol a… Estudiante» desaparece.
    var teacher = document.body.classList.contains('editing') ||
      !!document.querySelector('.editmode-switch-form, input[name="setmode"], [data-action="toggle-edit-mode"]');
    return { course: course.slice(0, 200), url: pageUrl, teacher: teacher, checked: false, sections: sections.slice(0, 150),
      activities: activities.slice(0, 40), materials: materials.slice(0, 120), items: items.slice(0, 300), faq: faq };
  }

  /* ---------- Interfaz: botón, panel y aviso ---------- */
  var css = '' +
    '#beto-w-btn{position:fixed;right:22px;bottom:22px;z-index:2147483000;display:flex;align-items:center;gap:10px;' +
    'padding:7px 18px 7px 7px;border:0;border-radius:999px;background:#fff;color:#0b2540;cursor:pointer;' +
    'font:600 14px/1 Inter,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;box-shadow:0 6px 24px rgba(11,36,65,.22);' +
    'transition:transform .15s ease,box-shadow .15s ease}' +
    '#beto-w-btn:hover{transform:translateY(-2px);box-shadow:0 10px 30px rgba(11,36,65,.28)}' +
    '#beto-w-btn img{width:38px;height:38px;border-radius:50%;display:block}' +
    '#beto-w-badge{position:absolute;top:-4px;left:30px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;' +
    'background:#e0482f;color:#fff;font:700 11px/20px system-ui,Arial,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff}' +
    '#beto-w-tip{position:fixed;right:22px;bottom:86px;z-index:2147483000;max-width:300px;padding:12px 34px 12px 14px;' +
    'border-radius:14px;background:#fff6e8;border:1px solid #ffd79a;color:#4a3410;box-shadow:0 10px 30px rgba(11,36,65,.22);' +
    'font:13px/1.45 Inter,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;cursor:pointer}' +
    '#beto-w-tip b{display:block;color:#0b2540;margin-bottom:3px}' +
    '#beto-w-tip button{position:absolute;top:6px;right:8px;border:0;background:none;font-size:16px;color:#8a6a3a;cursor:pointer}' +
    '#beto-w-panel{position:fixed;right:22px;bottom:84px;z-index:2147483000;width:400px;height:600px;' +
    'max-width:calc(100vw - 24px);max-height:calc(100vh - 110px);border-radius:18px;overflow:hidden;background:#fff;' +
    'box-shadow:0 18px 60px rgba(11,36,65,.30);opacity:0;transform:translateY(12px) scale(.98);pointer-events:none;' +
    'transition:opacity .18s ease,transform .18s ease}' +
    '#beto-w-panel.beto-open{opacity:1;transform:none;pointer-events:auto}' +
    '#beto-w-panel{display:flex;flex-direction:column;min-width:300px;min-height:320px}' +
    '#beto-w-panel iframe{width:100%;flex:1;min-height:0;border:0;display:block}' +
    '#beto-w-bar{display:flex;align-items:center;gap:6px;height:34px;flex:none;padding:0 6px 0 12px;background:#0b2540;color:#fff;' +
    'cursor:move;user-select:none;touch-action:none;font:700 12px/1 Inter,system-ui,-apple-system,"Segoe UI",Arial,sans-serif}' +
    '#beto-w-bar span{flex:1;opacity:.85;letter-spacing:.3px}' +
    '#beto-w-bar button{width:28px;height:26px;border:0;border-radius:8px;background:rgba(255,255,255,.12);color:#fff;' +
    'font:700 14px/1 system-ui,Arial,sans-serif;cursor:pointer}' +
    '#beto-w-bar button:hover{background:rgba(255,255,255,.26)}' +
    '#beto-w-grip{position:absolute;right:0;bottom:0;width:18px;height:18px;cursor:nwse-resize;touch-action:none;z-index:2;' +
    'background:linear-gradient(135deg,transparent 50%,rgba(11,37,64,.35) 50%,rgba(11,37,64,.35) 60%,transparent 60%,transparent 70%,rgba(11,37,64,.35) 70%,rgba(11,37,64,.35) 80%,transparent 80%)}' +
    '#beto-w-panel.beto-max{left:2vw!important;top:2vh!important;right:auto!important;bottom:auto!important;width:96vw!important;height:96vh!important;max-height:96vh!important;max-width:96vw!important}' +
    '#beto-w-panel.beto-max #beto-w-grip{display:none}' +
    '#beto-w-panel.beto-moving{transition:none}#beto-w-panel.beto-moving iframe{pointer-events:none}' +
    '#beto-w-btn.beto-moving{transition:none;cursor:grabbing}' +
    '@media(max-width:520px){#beto-w-panel{right:12px;left:12px;width:auto;bottom:78px}#beto-w-btn{right:12px;bottom:14px}}';
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var panel = document.createElement('div');
  panel.id = 'beto-w-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Chat con Beto');
  var btn = document.createElement('button');
  btn.id = 'beto-w-btn';
  btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false');
  var img = document.createElement('img');
  img.src = origin + '/static/beto.png';
  img.alt = '';
  var label = document.createElement('span');
  label.textContent = texto;
  btn.appendChild(img);
  btn.appendChild(label);
  btn.title = 'Clic para abrir. Arrastra para moverlo.';

  // Barra superior: arrastrar, ampliar, minimizar. Esquina inferior derecha: cambiar tamaño.
  var bar = document.createElement('div');
  bar.id = 'beto-w-bar';
  var barTitle = document.createElement('span');
  barTitle.textContent = 'Beto · arrastra para mover';
  function barButton(text, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    b.setAttribute('aria-label', title);
    return b;
  }
  var minBtn = barButton('–', 'Minimizar');
  var maxBtn = barButton('⤢', 'Ampliar');
  bar.append(barTitle, minBtn, maxBtn);
  var grip = document.createElement('div');
  grip.id = 'beto-w-grip';
  grip.title = 'Arrastra para cambiar el tamaño';
  panel.append(bar, grip);

  function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* nada */ } }
  function load(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function placeButton(pos) {
    if (!pos) return;
    var w = btn.offsetWidth || 180, h = btn.offsetHeight || 52;
    btn.style.left = clamp(pos.left, 4, window.innerWidth - w - 4) + 'px';
    btn.style.top = clamp(pos.top, 4, window.innerHeight - h - 4) + 'px';
    btn.style.right = 'auto';
    btn.style.bottom = 'auto';
  }
  function placePanel(g) {
    if (!g) return;
    var width = clamp(g.width, 300, window.innerWidth - 8), height = clamp(g.height, 320, window.innerHeight - 8);
    panel.style.width = width + 'px';
    panel.style.height = height + 'px';
    panel.style.maxWidth = 'none';
    panel.style.maxHeight = 'none';
    panel.style.left = clamp(g.left, 4, window.innerWidth - width - 4) + 'px';
    panel.style.top = clamp(g.top, 4, window.innerHeight - height - 4) + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  }
  // Sin posición guardada, el chat se abre junto a la burbuja, esté donde esté.
  function panelNearButton() {
    if (load('betoPanel') || !load('betoBoton')) return;
    var r = btn.getBoundingClientRect();
    var width = Math.min(400, window.innerWidth - 8);
    var above = r.top - 14, below = window.innerHeight - r.bottom - 14;
    var height = Math.min(600, Math.max(above, below));
    var top = above >= below ? r.top - 10 - height : r.bottom + 10;
    placePanel({ left: r.right - width, top: top, width: width, height: height });
  }
  function placeTip(tip) {
    if (!load('betoBoton')) return;
    var r = btn.getBoundingClientRect();
    tip.style.right = 'auto';
    tip.style.bottom = 'auto';
    tip.style.left = clamp(r.right - 300, 4, window.innerWidth - 304) + 'px';
    tip.style.top = (r.top > 140 ? r.top - 10 - tip.offsetHeight : r.bottom + 10) + 'px';
  }

  // Arrastre con mouse o dedo. onMove recibe cuánto se movió desde el inicio.
  function draggable(handle, target, onStart, onMove, onEnd) {
    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || (e.target !== handle && e.target.tagName === 'BUTTON' && handle !== btn)) return;
      var sx = e.clientX, sy = e.clientY, start = onStart(), moved = false;
      function move(ev) {
        var dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
        if (!moved) { moved = true; target.classList.add('beto-moving'); try { handle.setPointerCapture(e.pointerId); } catch (er) { /* nada */ } }
        ev.preventDefault();
        onMove(start, dx, dy);
      }
      function up() {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        target.classList.remove('beto-moving');
        if (moved) onEnd();
        handle.betoDragged = moved;
      }
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }
  draggable(btn, btn, function () { return btn.getBoundingClientRect(); }, function (r, dx, dy) {
    placeButton({ left: r.left + dx, top: r.top + dy });
  }, function () {
    var r = btn.getBoundingClientRect();
    store('betoBoton', { left: r.left, top: r.top });
    var t = document.getElementById('beto-w-tip');
    if (t) placeTip(t);
  });
  draggable(bar, panel, function () { return panel.getBoundingClientRect(); }, function (r, dx, dy) {
    if (panel.classList.contains('beto-max')) return;
    placePanel({ left: r.left + dx, top: r.top + dy, width: r.width, height: r.height });
  }, savePanel);
  draggable(grip, panel, function () { return panel.getBoundingClientRect(); }, function (r, dx, dy) {
    placePanel({ left: r.left, top: r.top, width: r.width + dx, height: r.height + dy });
  }, savePanel);
  function savePanel() {
    if (panel.classList.contains('beto-max')) return;
    var r = panel.getBoundingClientRect();
    store('betoPanel', { left: r.left, top: r.top, width: r.width, height: r.height });
  }
  function toggleMax() {
    var on = panel.classList.toggle('beto-max');
    maxBtn.textContent = on ? '❐' : '⤢';
    maxBtn.title = on ? 'Restaurar tamaño' : 'Ampliar';
    maxBtn.setAttribute('aria-label', maxBtn.title);
  }
  maxBtn.addEventListener('click', toggleMax);
  bar.addEventListener('dblclick', function (e) { if (e.target === bar || e.target === barTitle) toggleMax(); });
  minBtn.addEventListener('click', function () { if (panel.classList.contains('beto-open')) btn.click(); });
  window.addEventListener('resize', function () {
    placeButton(load('betoBoton'));
    if (load('betoPanel')) placePanel(load('betoPanel'));
  });

  var context = null;
  var frame = null;
  function sendContext() {
    if (frame && frame.contentWindow && context) frame.contentWindow.postMessage({ type: 'beto-contexto', data: context }, origin);
  }
  window.addEventListener('message', function (e) {
    if (e.origin === origin && frame && e.source === frame.contentWindow && e.data && e.data.type === 'beto-listo') { sendContext(); if (lastProgress) post(lastProgress); }
  });

  /* ---------- Lectura de los recursos (archivos) del curso ---------- */
  var resourcesStarted = false;
  var lastProgress = null;
  function post(msg) {
    if (msg.type === 'beto-progreso') lastProgress = msg;
    if (frame && frame.contentWindow) frame.contentWindow.postMessage(msg, origin);
  }

  function cacheGet(link) {
    try {
      var c = JSON.parse(localStorage.getItem('betoDoc:' + link) || 'null');
      return c && Date.now() - c.t < 3 * 86400000 ? c.text : null;
    } catch (e) { return null; }
  }
  function cachePut(link, text) {
    if (!text) return;  // No se guardan lecturas fallidas: se reintentan la próxima vez.
    try { localStorage.setItem('betoDoc:' + link, JSON.stringify({ t: Date.now(), text: text })); } catch (e) { /* sin espacio */ }
  }

  function sameSite(href) { try { return new URL(href).origin === window.location.origin; } catch (e) { return false; } }

  function fileNameFrom(resp, href) {
    var cd = resp.headers.get('content-disposition') || '';
    var m = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd);
    var name = m ? m[1] : href.split('?')[0].split('/').pop();
    try { return decodeURIComponent(name); } catch (e) { return name; }
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (resolve) { setTimeout(function () { resolve(''); }, ms); })]);
  }
  function readOne(item) {
    var cached = cacheGet(item.link);
    if (cached !== null) return Promise.resolve(cached);
    if (/drive\.google|docs\.google/.test(item.link)) {
      return fetch(origin + '/api/extract-url', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: item.link }) })
        .then(function (r) { return r.ok ? r.json() : { text: '' }; })
        .then(function (d) { cachePut(item.link, d.text || ''); return d.text || ''; });
    }
    if (!sameSite(item.link)) return Promise.resolve('');
    var url = item.link;
    if (/mod\/resource\/view\.php/.test(url) && !/redirect=1/.test(url)) url += '&redirect=1';
    if (/mod\/url\/view\.php/.test(url) && !/forceview=1/.test(url)) url += '&forceview=1';  // Sin saltar al sitio externo
    return fetch(url, { credentials: 'include' }).then(function (resp) {
      var type = resp.headers.get('content-type') || '';
      if (!resp.ok) return '';
      if (/text\/html/.test(type)) {
        // Carpeta o página de Moodle: se buscan sus archivos y se agregan a la lista.
        return resp.text().then(function (html) {
          var doc = new DOMParser().parseFromString(html, 'text/html');
          doc.querySelectorAll('#region-main a[href], #region-main iframe[src]').forEach(function (a) {
            var raw = a.getAttribute('href') || a.getAttribute('src');
            var href;
            try { href = new URL(raw, url).href; } catch (e) { return; }
            if (!/pluginfile\.php|drive\.google\.com\/(file|open|uc)|docs\.google\.com\/(presentation|document)\/d\//.test(href)) return;
            queue.push({ title: item.title || (a.textContent || '').trim() || href.split('/').pop(), link: href, type: 'ARCHIVO', group: item.title });
          });
          var main = doc.querySelector('#region-main [role="main"], #region-main');
          return main && /mod\/page\//.test(url) ? (main.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80000) : '';
        });
      }
      var len = parseInt(resp.headers.get('content-length') || '0', 10);
      if (len > 12 * 1024 * 1024) return '';
      var name = fileNameFrom(resp, resp.url || url);
      if (!/\.(pdf|pptx|docx|txt|md)$/i.test(name) && !/pdf|presentation|wordprocessing|text\/plain/.test(type)) return '';
      return resp.blob().then(function (blob) {
        if (blob.size > 12 * 1024 * 1024) return '';
        return fetch(origin + '/api/extract', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(name) }, body: blob })
          .then(function (r) { return r.ok ? r.json() : { text: '' }; })
          .then(function (d) { cachePut(item.link, d.text || ''); return d.text || ''; });
      });
    }).catch(function () { return ''; });
  }

  var queue = [];
  function readResources() {
    if (resourcesStarted || !context) return;
    resourcesStarted = true;
    queue = (context.materials || []).filter(function (m) { return m.type !== 'VIDEO'; }).slice(0, 40);
    var done = 0, read = 0, index = 0, running = 0, seenLinks = {};
    function update() { post({ type: 'beto-progreso', done: done, total: queue.length, read: read }); }
    update();
    function next() {
      while (running < 3 && index < queue.length && index < 60) {
        var item = queue[index++];
        if (seenLinks[item.link]) { done++; continue; }
        seenLinks[item.link] = 1;
        running++;
        withTimeout(readOne(item), 60000).catch(function () { return ''; }).then(function (it) {
          return function (text) {
            running--; done++;
            if (text && text.length > 40) {
              read++;
              context.sections.push({ title: ('Archivo: ' + it.title).slice(0, 200), text: text.slice(0, 80000) });
              sendContext();
            }
            update();
            if (done >= queue.length || index >= 60) { if (!running) post({ type: 'beto-progreso', done: done, total: done, read: read, end: true }); }
            next();
          };
        }(item));
      }
      if (!running && index >= queue.length) post({ type: 'beto-progreso', done: done, total: done, read: read, end: true });
    }
    next();
  }

  btn.addEventListener('click', function () {
    if (btn.betoDragged) { btn.betoDragged = false; return; }  // Fue un arrastre, no un clic.
    if (auto) readResources();
    if (!panel.classList.contains('beto-open')) panelNearButton();
    if (!frame) {
      frame = document.createElement('iframe');
      frame.src = auto ? origin + '/auto?vista=compacta' : origin + '/c/' + encodeURIComponent(curso) + '?vista=compacta';
      frame.title = 'Beto - asistente del curso';
      panel.appendChild(frame);
    }
    var open = panel.classList.toggle('beto-open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    label.textContent = open ? 'Cerrar' : texto;
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('beto-open')) btn.click();
  });

  function fmt(iso) {
    return new Date(iso).toLocaleString('es-EC', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  // Revisa cada tarea o cuestionario con la sesión del estudiante: fechas que el curso no muestra
  // y si ya la envió. Lo ya cumplido se recuerda en este navegador para no volver a consultarlo.
  function doneKey(link) { return 'betoHecho:' + link; }
  function pageDone(doc, type) {
    var text = (doc.querySelector('#region-main') || doc.body || {}).textContent || '';
    if (doc.querySelector('.submissionstatussubmitted, table.quizattemptsummary, .quizattemptsummary')) return true;
    if (type === 'assign' && /Enviado para calificar|Submitted for grading/i.test(text)) return true;
    if (type === 'quiz' && /(Resumen de (sus|tus) intentos (previos|anteriores)|Summary of your previous attempts|Calificaci[oó]n final|Your final grade)/i.test(text)) return true;
    var info = doc.querySelector('#region-main [data-region="completionrequirements"], #region-main [data-region="completion-info"], #region-main .automatic-completion-conditions');
    if (info) {
      var badges = info.querySelectorAll('.badge, [role="listitem"], button');
      if (badges.length && Array.prototype.every.call(badges, function (b) { return /hecho|done|completad|finalizad/i.test(b.textContent) && !/por hacer|to do|sin hacer/i.test(b.textContent); })) return true;
    }
    return false;
  }
  function checkSubmissions(acts) {
    var list = (acts || []).filter(function (a) {
      if (a.done || !a.link || !sameSite(a.link)) return false;
      try { if (localStorage.getItem(doneKey(a.link))) { a.done = true; return false; } } catch (e) { /* nada */ }
      return true;
    }).slice(0, 30);
    var index = 0;
    function worker() {
      if (index >= list.length) return Promise.resolve();
      var a = list[index++];
      return withTimeout(fetch(a.link, { credentials: 'include' }).then(function (r) { return r.ok ? r.text() : ''; }), 9000)
        .catch(function () { return ''; })
        .then(function (html) {
          if (!html) return;
          var doc = new DOMParser().parseFromString(html, 'text/html');
          if (!a.closes) {
            var dEl = doc.querySelector('[data-region="activity-dates"], .activity-dates');
            var d = readDates(dEl ? (dEl.innerText || dEl.textContent) : '');
            if (d.closes) a.closes = d.closes.toISOString();
            if (d.opens && !a.opens) a.opens = d.opens.toISOString();
          }
          if (!context.teacher && pageDone(doc, a.type)) {
            a.done = true;
            try { localStorage.setItem(doneKey(a.link), '1'); } catch (e) { /* nada */ }
          }
        })
        .then(worker);
    }
    return Promise.all([worker(), worker(), worker(), worker()]).then(function () {
      // Foros y otras actividades sin fecha ni entrega no se recuerdan.
      context.activities = acts.filter(function (a) { return a.closes || a.done || /^(assign|quiz)$/.test(a.type); });
      context.activities.sort(function (x, y) { return (x.closes ? Date.parse(x.closes) : 9e15) - (y.closes ? Date.parse(y.closes) : 9e15); });
      context.checked = true;
    });
  }
  function showReminders(acts) {
    var now = Date.now();
    acts = acts || [];
    var list = acts.filter(function (a) { return !a.done && (!a.closes || new Date(a.closes) > now); });
    var allDone = acts.length > 0 && !list.length && acts.some(function (a) { return a.done; });
    if (!list.length && !allDone) return;
    var old = document.getElementById('beto-w-badge');
    if (old) old.remove();
    var badge = document.createElement('span');
    badge.id = 'beto-w-badge';
    badge.textContent = list.length ? String(list.length) : '✓';
    if (!list.length) badge.style.background = '#16a87e';
    btn.appendChild(badge);
    var key = 'betoTip:' + (auto ? location.pathname + location.search : curso) + ':' + new Date().toDateString() + ':' + list.length;
    try { if (sessionStorage.getItem(key)) return; } catch (e) { /* sin almacenamiento */ }
    var tip = document.createElement('div');
    tip.id = 'beto-w-tip';
    tip.setAttribute('role', 'status');
    var title = document.createElement('b');
    var text = document.createElement('span');
    if (list.length) {
      var first = list[0];
      title.textContent = '⏰ Tienes ' + list.length + (list.length > 1 ? ' actividades pendientes' : ' actividad pendiente');
      var opensLater = first.opens && new Date(first.opens) > now;
      text.textContent = first.name + (!first.closes ? ' (sin fecha de cierre)' :
        (opensLater ? ' abre el ' + fmt(first.opens) + ' y cierra el ' : ' cierra el ') + fmt(first.closes));
    } else {
      title.textContent = '✅ ¡Estás al día!';
      text.textContent = 'Ya cumpliste todas las actividades. No tienes nada pendiente por subir.';
    }
    var close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar aviso');
    close.textContent = '×';
    function dismiss(e) {
      if (e) e.stopPropagation();
      tip.remove();
      try { sessionStorage.setItem(key, '1'); } catch (err) { /* nada */ }
    }
    close.addEventListener('click', dismiss);
    tip.addEventListener('click', function () { dismiss(); if (!panel.classList.contains('beto-open')) btn.click(); });
    btn.addEventListener('click', function () { if (tip.isConnected) dismiss(); });
    tip.append(title, text, close);
    var prev = document.getElementById('beto-w-tip');
    if (prev) prev.remove();
    document.body.appendChild(tip);
    placeTip(tip);
  }


  function start() {
    document.body.appendChild(panel);
    document.body.appendChild(btn);
    placeButton(load('betoBoton'));
    placePanel(load('betoPanel'));
    if (auto) {
      // Espera un momento a que Moodle termine de dibujar el curso.
      setTimeout(function () {
        try { context = readCourse(); } catch (e) { context = { course: document.title, sections: [], activities: [], materials: [] }; }
        sendContext();
        checkSubmissions(context.activities).then(function () {
          showReminders(context.activities);
          sendContext();
        });
      }, 800);
    } else {
      fetch(origin + '/api/course/' + encodeURIComponent(curso), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (info) { if (info) showReminders(info.activities); })
        .catch(function () { /* servidor dormido: la burbuja funciona igual */ });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
