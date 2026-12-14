"""Herramientas de estudio gratuitas (sin IA): glosario, repaso, preguntas frecuentes y estadísticas."""
from __future__ import annotations

import json
import random
import re
import time
import unicodedata
from collections import Counter
from pathlib import Path
from threading import Lock

from app.retrieval import STOP, normalized_terms

ARTICLES = r'(?:(?:El|La|Los|Las|Un|Una|Unos|Unas)\s+)'
BAD_TERM = set('esto esta este estos estas eso ello aquí aqui que lo cual donde cuando también tambien '
               'objetivo resultado unidad semana tema actividad nota importante recuerda fecha clase '
               'página pagina documento'.split())
LABELS = set('asignatura contexto formato fuente fuentes listo introduccion objetivo objetivos tema docente modalidad '
             'duracion nombre rol tarea instrucciones instruccion producto entregable paso nota criterio criterios '
             'fecha hora enlace link ejemplo resultado resultados lectura importante idea clave recuerda pregunta '
             'respuesta prompt tiempo lugar materiales recursos evaluacion puntaje valor total'.split())
IMPERATIVES = set('escribe titula pulsa elige usa abre haz crea copia pega selecciona entra ingresa sube comparte '
                  'redacta revisa descarga participa agrega guarda presiona anade da dale marca completa responde '
                  'lee mira observa busca inicia cierra envia pide refina toma trabaja conecta prueba'.split())
DANGLING = set('de del y e o u en la el los las a al que para con por un una su sus como'.split())
DEF_VERBS = r'(?:es|son|se define como|se definen como|se entiende como|se entiende por|consiste en|consisten en|se refiere a|se refieren a|significa)'


def _plain(text: str) -> str:
    text = unicodedata.normalize('NFKD', text.lower())
    return ''.join(c for c in text if not unicodedata.combining(c))


def sentences(text: str) -> list[str]:
    text = re.sub(r'\[(?:página|diapositiva) \d+\]', ' ', text)
    parts = re.split(r'(?<=[.!?])\s+|\n+', text)
    return [re.sub(r'\s+', ' ', p).strip(' •-–\t') for p in parts if p and len(p.strip()) > 15]


def _good_term(term: str) -> bool:
    words = term.split()
    if not 1 <= len(words) <= 5 or len(term) < 3 or len(term) > 50:
        return False
    first = _plain(words[0])
    return first not in BAD_TERM and first not in STOP and not re.search(r'\d', term)


def glossary(sections: list[tuple[str, str]], limit: int = 30) -> list[dict]:
    """Busca definiciones escritas en el propio material: «X es …», «X: …», «se define como»."""
    found: dict[str, dict] = {}
    all_text = _plain(' '.join(t for _, t in sections))
    for title, text in sections:
        text = re.sub(r'(?<=[a-záéíóúñü,])\n(?=[a-záéíóúñü])', ' ', text)
        for line in sentences(text):
            colon = False
            m = re.match(rf'^{ARTICLES}?([A-Za-zÁÉÍÓÚÑáéíóúñü][\wÁÉÍÓÚÑáéíóúñü /()-]{{2,48}}?)\s+{DEF_VERBS}\s+(.{{25,320}})$', line)
            if not m:
                m = re.match(r'^([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü /()-]{2,48}?)\s*[:–—]\s+(.{25,320})$', line)
                colon = True
            if not m:
                continue
            term = m.group(1).strip(' :-–()')
            if not _good_term(term):
                continue
            definition = m.group(2).strip()
            last = _plain(re.sub(r'[.!;,]+$', '', definition)).split()[-1:]
            if re.search(r'[\[\]|]', definition) or (last and last[0] in DANGLING):
                continue
            if colon and (_plain(term.split()[0]) in LABELS or len(term.split()) > 4
                          or len(definition.split()) < 6 or re.search(r'[áéíó][a-zñ]*(lo|la|los|las|te|le|les)$', term.split()[0].lower())):
                continue
            key = _plain(term)
            if key in found:
                continue
            definition = definition[0].upper() + definition[1:]
            found[key] = {'term': term[0].upper() + term[1:], 'definition': definition.rstrip('.') + '.',
                          'source': title, 'weight': all_text.count(key)}
    best = sorted(found.values(), key=lambda x: -x['weight'])[:limit]
    for item in best:
        item.pop('weight')
    return sorted(best, key=lambda x: _plain(x['term']))


GENERIC = set('manera forma estudiante estudiantes docente docentes tiempo partir través traves cada otros otras '
              'mediante siempre entre puede pueden debe deben tienen tiene hacer sobre desde hasta mismo misma '
              'utiliza utilizan permite permiten trabajo general proceso parte nivel ejemplo durante momento '
              'despues completa completo completar actividad actividades siguiente siguientes ademas tambien '
              'importante diferentes diferente informacion realizar realiza unidad semana semanas clase clases '
              'recursos recurso material materiales archivo archivos presentacion presentaciones descargar '
              'entrega entregar fecha fechas apertura cierre docente tarea tareas taller talleres revisar '
              'encuentra encuentran mientras aunque cuales nuestro nuestra nuestros nuestras vuestro'.split())


def keywords(sections: list[tuple[str, str]], limit: int = 40) -> list[str]:
    counts = Counter()
    for _, text in sections:
        for w in re.findall(r'[A-Za-zÁÉÍÓÚÑáéíóúñü]{7,}', text):
            p = _plain(w)
            if (p not in STOP and p not in GENERIC and p not in IMPERATIVES and not p.endswith('mente')
                    and not re.search(r'(ar|er|ir)$', p)):
                counts[w.lower()] += 1
    return [w for w, n in counts.most_common(limit * 2) if n >= 2][:limit]


def _looks_like_title(sentence: str) -> bool:
    """Títulos de unidad o diapositiva: casi todas las palabras con mayúscula o sin punto final ni verbo."""
    words = [w for w in re.findall(r'[A-Za-zÁÉÍÓÚÑáéíóúñü]+', sentence) if len(w) > 3]
    if not words:
        return True
    upper = sum(1 for w in words if w[0].isupper())
    return upper / len(words) > 0.45 or sentence.isupper()


def quiz(sections: list[tuple[str, str]], count: int = 6, seed: int | None = None) -> list[dict]:
    """Preguntas de repaso con frases reales del material (completar y verdadero/falso)."""
    rnd = random.Random(seed)
    terms = [g['term'].lower() for g in glossary(sections, limit=40) if len(g['term'].split()) <= 3]
    words = [w for w in keywords(sections) if w not in terms]
    groups = {k: terms for k in terms}
    groups.update({k: words for k in words})
    keys = terms + words  # Los términos del glosario tienen prioridad.
    if len(keys) < 4:
        return []
    pool = []
    for title, text in sections:
        # En PDF las líneas se cortan a mitad de frase: se unen antes de dividir en oraciones.
        text = re.sub(r'(?<=[a-záéíóúñü,])\n(?=[a-záéíóúñü])', ' ', text)
        for s in sentences(text):
            if (not re.match(r'^[A-ZÁÉÍÓÚÑ¿¡]', s) or not s.endswith(('.', '!'))
                    or _plain(s.split()[0]).strip('¿¡,') in IMPERATIVES or '[' in s):
                continue
            if not 60 <= len(s) <= 240 or s.endswith('?') or s.count(':') > 1 or _looks_like_title(s):
                continue
            for k in keys:
                if re.search(rf'(?<![\wáéíóúñ]){re.escape(k)}(?![\wáéíóúñ])', s, flags=re.I):
                    pool.append((s, k, title))
                    break
    rnd.shuffle(pool)
    questions, used = [], set()
    for s, k, title in pool:
        if s in used or len(questions) >= count:
            continue
        used.add(s)
        same = groups.get(k, keys)
        others = [o for o in (same if len(same) >= 4 else keys) if o != k and _plain(o) not in _plain(s)]
        if len(others) < 3:
            continue
        pattern = re.compile(rf'(?<![\wáéíóúñ]){re.escape(k)}(?![\wáéíóúñ])', flags=re.I)
        if len(questions) % 2 == 0:
            options = rnd.sample(others, 3) + [k]
            rnd.shuffle(options)
            questions.append({'type': 'completar', 'text': pattern.sub('_____', s, count=1), 'options': options,
                              'answer': k, 'explanation': s, 'source': title})
        else:
            is_true = rnd.random() < 0.5
            shown = s if is_true else pattern.sub(rnd.choice(others), s, count=1)
            questions.append({'type': 'vf', 'text': shown, 'options': ['Verdadero', 'Falso'],
                              'answer': 'Verdadero' if is_true else 'Falso', 'explanation': s, 'source': title})
    return questions


def match_faq(question: str, faq: list[tuple[str, str]]) -> tuple[str, str] | None:
    terms = set(normalized_terms(question))
    if not terms:
        return None
    best, best_score = None, 0.0
    for q, a in faq:
        qt = set(normalized_terms(q))
        if not qt:
            continue
        score = len(terms & qt) / len(terms | qt)
        if score > best_score:
            best, best_score = (q, a), score
    return best if best_score >= 0.5 else None


# ---------- Estadísticas anónimas ----------
class Stats:
    """Cuenta preguntas por curso, sin IP ni datos de quien pregunta."""

    def __init__(self, path: Path):
        self.path = path
        self.lock = Lock()
        self.data: dict[str, dict] = {}
        try:
            self.data = json.loads(path.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            self.data = {}
        self.last_save = 0.0

    @staticmethod
    def anonymize(question: str) -> str:
        q = re.sub(r'\S+@\S+', '[correo]', question)
        q = re.sub(r'\d{6,}', '[número]', q)
        return re.sub(r'\s+', ' ', q).strip()[:200]

    def record(self, course: str, question: str, answered: bool):
        course = re.sub(r'\s+', ' ', course).strip()[:200] or 'Curso'
        q = self.anonymize(question)
        with self.lock:
            c = self.data.setdefault(course, {'total': 0, 'sin_respuesta': 0, 'preguntas': {}, 'terminos': {}})
            c['total'] += 1
            if not answered:
                c['sin_respuesta'] += 1
            key = _plain(q).rstrip('?¿ ').lstrip('¿ ')
            c['preguntas'][key] = c['preguntas'].get(key, 0) + 1
            for t in set(normalized_terms(q)):
                c['terminos'][t] = c['terminos'].get(t, 0) + 1
            if len(c['preguntas']) > 2000:
                c['preguntas'] = dict(Counter(c['preguntas']).most_common(1000))
            if time.time() - self.last_save > 30:
                self.save()

    def save(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps(self.data, ensure_ascii=False), encoding='utf-8')
            self.last_save = time.time()
        except OSError:
            pass

    def summary(self) -> list[dict]:
        with self.lock:
            out = []
            for course, c in sorted(self.data.items(), key=lambda kv: -kv[1]['total']):
                out.append({'course': course, 'total': c['total'], 'unanswered': c['sin_respuesta'],
                            'top_questions': Counter(c['preguntas']).most_common(10),
                            'top_terms': Counter(c['terminos']).most_common(15)})
            return out
