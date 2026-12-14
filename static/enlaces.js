'use strict';
const list = document.getElementById('courseList');

function copyRow(label, value) {
  const row = document.createElement('div');
  row.className = 'copy-row';
  const name = document.createElement('small');
  name.textContent = label;
  const box = document.createElement('div');
  box.className = 'copy-box';
  const input = document.createElement(value.length > 90 ? 'textarea' : 'input');
  input.readOnly = true;
  input.value = value;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Copiar';
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(value); } catch { input.select(); document.execCommand('copy'); }
    btn.textContent = '¡Copiado!';
    setTimeout(() => { btn.textContent = 'Copiar'; }, 1500);
  });
  box.append(input, btn);
  row.append(name, box);
  return row;
}

async function load() {
  try {
    const r = await fetch('/api/courses', { cache: 'no-store' });
    const courses = await r.json();
    list.replaceChildren();
    const generic = document.createElement('article');
    generic.className = 'link-card';
    const gt = document.createElement('h2');
    gt.textContent = '⭐ Código único para cualquier curso (lector automático)';
    const gp = document.createElement('p');
    gp.textContent = 'Pégalo en una "Área de texto y medios" de cualquier curso (botón </> o Ver → Código fuente). Beto lee solo ese curso: secciones, actividades con fechas y archivos PDF, Word y PowerPoint. No hay que configurar nada.';
    generic.append(gt, gp, copyRow('Burbuja automática "Pregúntale a Beto"', `<script src="${window.location.origin}/static/widget.js" defer></script>`));
    list.appendChild(generic);
    if (!courses.length) { list.textContent = 'No hay cursos con documentos en la carpeta knowledge/.'; return; }
    courses.forEach((c) => {
      const url = `${window.location.origin}/c/${encodeURIComponent(c.slug)}`;
      const card = document.createElement('article');
      card.className = 'link-card';
      const title = document.createElement('h2');
      title.textContent = c.name;
      const meta = document.createElement('p');
      meta.textContent = `Carpeta: ${c.slug} · ${c.documents} documento(s)`;
      const open = document.createElement('a');
      open.href = url; open.target = '_blank'; open.rel = 'noopener'; open.textContent = 'Probar Beto en este curso ↗';
      const iframe = `<iframe src="${url}?vista=compacta" width="100%" height="650" style="border:0;border-radius:12px" title="Beto - ${c.name.replace(/"/g, '')}"></iframe>`;
      const widget = `<script src="${window.location.origin}/static/widget.js" data-curso="${c.slug}" defer></script>`;
      card.append(title, meta,
        copyRow('Burbuja flotante "Pregúntale a Beto" en la esquina (pegar en una Etiqueta con el botón </>)', widget),
        copyRow('Enlace para pegar en el curso', url),
        copyRow('Código para incrustar dentro de una página o etiqueta (opcional)', iframe),
        open);
      list.appendChild(card);
    });
  } catch {
    list.textContent = 'No se pudo cargar la lista de cursos.';
  }
}
load();
