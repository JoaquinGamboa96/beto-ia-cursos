import os
import tempfile

os.environ.setdefault('BETO_STATS_FILE', os.path.join(tempfile.mkdtemp(), 'estadisticas.json'))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.study import glossary, quiz, match_faq, Stats  # noqa: E402

client = TestClient(app)

TEXT = (
    'La transformación digital es el proceso de integrar tecnologías digitales en todas las áreas de una organización. '
    'Las TIC son las tecnologías de la información y la comunicación que apoyan la enseñanza. '
    'La innovación educativa consiste en aplicar cambios planificados para mejorar el aprendizaje de los estudiantes. '
    'El aprendizaje autónomo es la capacidad del estudiante para dirigir su propio proceso de formación. '
    'La evaluación formativa se define como el seguimiento continuo del progreso de los estudiantes durante el curso. '
    'La plataforma institucional permite organizar recursos, actividades y evaluaciones de cada asignatura. '
    'Los docentes utilizan la plataforma institucional para publicar recursos y revisar las actividades entregadas. '
    'La transformación digital exige que los docentes actualicen sus competencias tecnológicas de forma permanente. '
    'La innovación educativa requiere planificación, evaluación formativa y acompañamiento a los estudiantes del curso. '
)
SECTIONS = [('Unidad 1', TEXT)]


def test_glossary_finds_definitions():
    terms = {g['term'].lower(): g for g in glossary(SECTIONS)}
    assert 'transformación digital' in terms
    assert 'tic' in terms or 'las tic' not in terms  # el artículo no se pega al término
    assert not any(t.startswith('s ') for t in terms)
    assert 'integrar tecnologías' in terms['transformación digital']['definition']


def test_quiz_builds_questions_from_material():
    qs = quiz(SECTIONS, count=4, seed=1)
    assert qs
    for q in qs:
        assert q['answer'] in q['options']
        assert q['explanation'] in TEXT
        if q['type'] == 'completar':
            assert '_____' in q['text'] and len(q['options']) == 4


def test_faq_match():
    faq = [('¿Cuándo es el examen final?', 'El examen final es el 20 de diciembre.')]
    assert match_faq('cuando es el examen final', faq)[1].startswith('El examen')
    assert match_faq('qué es la innovación educativa', faq) is None


def test_stats_are_anonymous(tmp_path):
    s = Stats(tmp_path / 's.json')
    s.record('Curso A', 'Soy juan@unemi.edu.ec con cédula 0912345678, ¿qué es TIC?', True)
    s.record('Curso A', '¿Qué es la evaluación?', False)
    summary = s.summary()[0]
    assert summary['total'] == 2 and summary['unanswered'] == 1
    text = str(summary)
    assert 'juan@' not in text and '0912345678' not in text


def test_ask_uses_teacher_faq_first():
    r = client.post('/api/ask', json={'course': 'Prueba', 'question': '¿Cuándo es el examen final?',
                                      'sections': [{'title': 'U1', 'text': TEXT}],
                                      'faq': [{'q': '¿Cuándo es el examen final?', 'a': 'El 20 de diciembre.'}]})
    assert r.status_code == 200
    assert 'Respuesta del docente' in r.json()['answer']


def test_glossary_quiz_and_stats_endpoints():
    body = {'course': 'Prueba', 'sections': [{'title': 'U1', 'text': TEXT}]}
    g = client.post('/api/glossary', json=body)
    assert g.status_code == 200 and g.json()
    q = client.post('/api/quiz', json=body)
    assert q.status_code == 200 and q.json()['questions']
    st = client.get('/api/stats').json()
    assert any(c['course'] == 'Prueba' for c in st)
    assert client.get('/estadisticas').status_code == 200
