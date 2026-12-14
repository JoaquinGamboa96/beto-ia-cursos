(function () {
  const box = document.getElementById('stats');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  fetch('/api/stats', { cache: 'no-store' }).then(r => r.json()).then(data => {
    box.textContent = '';
    if (!data.length) { box.textContent = 'Aún no hay preguntas registradas.'; return; }
    data.forEach(c => {
      const card = el('article', 'course-card stats-card');
      card.appendChild(el('h2', null, c.course));
      card.appendChild(el('p', 'hint', `${c.total} preguntas · ${c.unanswered} sin respuesta en el material`));
      const cols = el('div', 'stats-cols');
      const q = el('div'); q.appendChild(el('h3', null, 'Preguntas más repetidas'));
      const ol = el('ol'); c.top_questions.forEach(([t, n]) => ol.appendChild(el('li', null, `${t} (${n})`))); q.appendChild(ol);
      const t = el('div'); t.appendChild(el('h3', null, 'Temas más consultados'));
      const tags = el('div', 'tags'); c.top_terms.forEach(([w, n]) => tags.appendChild(el('span', 'tag', `${w} · ${n}`))); t.appendChild(tags);
      cols.appendChild(q); cols.appendChild(t); card.appendChild(cols); box.appendChild(card);
    });
  }).catch(() => { box.textContent = 'No se pudieron cargar las estadísticas.'; });
})();
