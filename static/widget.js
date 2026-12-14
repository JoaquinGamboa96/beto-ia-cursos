/* Burbuja flotante "Pregúntale a Beto" para pegar en cualquier página (por ejemplo una Etiqueta de Moodle).
 * Uso:
 *   <script src="https://TU-SITIO/static/widget.js" data-curso="nombre-de-la-carpeta" defer></script>
 * Sin login: abre el chat del curso en un panel en la esquina inferior derecha.
 */
(function () {
  'use strict';
  var script = document.currentScript || document.querySelector('script[data-curso][src*="widget.js"]');
  if (!script || window.__betoWidget) return;
  window.__betoWidget = true;
  var curso = (script.getAttribute('data-curso') || '').trim();
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(curso)) return;
  var origin = new URL(script.src, window.location.href).origin;
  var texto = script.getAttribute('data-texto') || 'Pregúntale a Beto';

  var css = '' +
    '#beto-w-btn{position:fixed;right:22px;bottom:22px;z-index:2147483000;display:flex;align-items:center;gap:10px;' +
    'padding:7px 18px 7px 7px;border:0;border-radius:999px;background:#fff;color:#0b2540;cursor:pointer;' +
    'font:600 14px/1 Inter,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;box-shadow:0 6px 24px rgba(11,36,65,.22);' +
    'transition:transform .15s ease,box-shadow .15s ease}' +
    '#beto-w-btn:hover{transform:translateY(-2px);box-shadow:0 10px 30px rgba(11,36,65,.28)}' +
    '#beto-w-btn img{width:38px;height:38px;border-radius:50%;display:block}' +
    '#beto-w-panel{position:fixed;right:22px;bottom:84px;z-index:2147483000;width:400px;height:600px;' +
    'max-width:calc(100vw - 24px);max-height:calc(100vh - 110px);border-radius:18px;overflow:hidden;background:#fff;' +
    'box-shadow:0 18px 60px rgba(11,36,65,.30);opacity:0;transform:translateY(12px) scale(.98);pointer-events:none;' +
    'transition:opacity .18s ease,transform .18s ease}' +
    '#beto-w-panel.beto-open{opacity:1;transform:none;pointer-events:auto}' +
    '#beto-w-panel iframe{width:100%;height:100%;border:0;display:block}' +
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

  var loaded = false;
  btn.addEventListener('click', function () {
    if (!loaded) {
      var frame = document.createElement('iframe');
      frame.src = origin + '/c/' + encodeURIComponent(curso) + '?vista=compacta';
      frame.title = 'Beto - asistente del curso';
      frame.setAttribute('allow', 'clipboard-write');
      panel.appendChild(frame);
      loaded = true;
    }
    var open = panel.classList.toggle('beto-open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    label.textContent = open ? 'Cerrar' : texto;
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('beto-open')) btn.click();
  });

  function mount() { document.body.appendChild(panel); document.body.appendChild(btn); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
