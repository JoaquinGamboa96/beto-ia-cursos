"""Extracción y recuperación lexical local de fragmentos con fuente.

No emplea servicios externos ni modifica archivos fuente. La búsqueda lexical puede
perder preguntas formuladas con sinónimos: es intencional en esta primera versión.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

SUPPORTED = {'.pdf', '.pptx', '.docx', '.md', '.txt'}
STOP = set('a al algo ante asi como con cual cuales cuando de del desde donde dos el ella en entre era es esa eso esta este esto estos fue ha hay la las le lo los mas me mi mis muy no o para pero por porque que quien se ser si sin sobre son su sus te tu un una uno unos y ya puede puedo hacer curso tema explica indicar dime favor necesito informacion tiene tienen debo debe deben revisar saber quiero podria seria sera cuanto cuanta donde esta estan hola gracias'.split())

@dataclass(frozen=True)
class Passage:
    source: str
    location: str
    text: str
    course: str

    def citation(self) -> str:
        return f'{self.source} · {self.location}'


def normalized_terms(text: str) -> list[str]:
    text = unicodedata.normalize('NFKD', text.lower())
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return [stem(t) for t in re.findall(r'[a-z0-9]+', text) if len(t) >= 3 and t not in STOP]


def stem(t: str) -> str:
    """Plural simple en español: unidades→unidad, protocolos→protocolo, clases→clase."""
    if len(t) > 5 and t.endswith('es') and t[-3] in 'dlnrz':
        return t[:-2]
    if len(t) > 4 and t.endswith('s'):
        return t[:-1]
    return t


def document_parts(path: Path) -> Iterable[tuple[str, str]]:
    """Extrae texto y referencia básica (página / diapositiva / sección)."""
    suffix = path.suffix.lower()
    if suffix == '.pdf':
        from pypdf import PdfReader
        for i, page in enumerate(PdfReader(str(path)).pages, 1):
            text = page.extract_text() or ''
            if text.strip():
                yield f'página {i}', text
    elif suffix == '.pptx':
        from pptx import Presentation
        for i, slide in enumerate(Presentation(str(path)).slides, 1):
            contents = []
            for shape in slide.shapes:
                if shape.has_text_frame:
                    contents.append(shape.text)
                if shape.has_table:
                    contents.extend(' | '.join(c.text for c in row.cells) for row in shape.table.rows)
            text = '\n'.join(contents)
            if text.strip():
                yield f'diapositiva {i}', text
    elif suffix == '.docx':
        from docx import Document
        doc = Document(str(path))
        contents = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            contents += [' | '.join(cell.text for cell in row.cells) for row in table.rows]
        if contents:
            yield 'documento', '\n'.join(contents)
    elif suffix in ('.md', '.txt'):
        yield 'documento', path.read_text(encoding='utf-8')


def split_text(text: str, size: int = 1050, overlap: int = 150) -> list[str]:
    clean = re.sub(r'[ \t]+', ' ', text).strip()
    if not clean:
        return []
    # Mantiene párrafos cerca de sus límites sin exceder excesivamente el tamaño.
    pieces = []
    start = 0
    while start < len(clean):
        end = min(start + size, len(clean))
        if end < len(clean):
            cut = clean.rfind('\n', start + size // 2, end)
            if cut == -1:
                cut = clean.rfind(' ', start + size // 2, end)
            if cut > start:
                end = cut
        piece = clean[start:end].strip()
        if piece:
            pieces.append(piece)
        if end >= len(clean):
            break
        start = max(start + 1, end - overlap)
    return pieces


def load_course(root: Path, course: str, max_files: int = 30, max_passages: int = 250) -> list[Passage]:
    folder = root / course
    if not folder.is_dir() or course.startswith('.') or '/' in course or '..' in course:
        return []
    items = []
    paths = [p for p in sorted(folder.iterdir()) if p.is_file() and p.suffix.lower() in SUPPORTED]
    for path in paths[:max_files]:
        # Evita cargar documentos desproporcionados por error al iniciar.
        if path.stat().st_size > 12 * 1024 * 1024:
            continue
        try:
            for location, contents in document_parts(path):
                for ix, chunk in enumerate(split_text(contents), 1):
                    items.append(Passage(path.name, f'{location} · fragmento {ix}', chunk, course))
                    if len(items) >= max_passages:
                        return items
        except (ValueError, OSError, KeyError):
            # Documentos dañados se omiten; revisar manualmente en la etapa de carga.
            continue
    return items


def retrieve(query: str, passages: list[Passage], limit: int = 3) -> list[Passage]:
    terms = set(normalized_terms(query))
    if not terms:
        return []
    scored = []
    for p in passages:
        t = set(normalized_terms(p.text))
        matched = terms & t
        if not matched:
            continue
        coverage = len(matched) / len(terms)
        # Evita devolver textos por coincidencias aisladas para preguntas múltiples.
        if coverage < (0.60 if len(terms) > 1 else 1.0):
            continue
        score = coverage * 3 + len(matched) * 0.3
        # Coincidencia con título o nombre del archivo ayuda a consultas específicas.
        score += len(terms & set(normalized_terms(p.source))) * .15
        scored.append((score, p))
    return [p for _, p in sorted(scored, key=lambda t: t[0], reverse=True)[:limit]]
