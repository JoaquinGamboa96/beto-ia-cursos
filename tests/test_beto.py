from pathlib import Path
from fastapi.testclient import TestClient
from app.retrieval import load_course, retrieve
from app.main import app, discover_courses

root = Path(__file__).resolve().parent.parent
client = TestClient(app)


def test_course_opens_without_login():
    r = client.get('/api/course/python-demo')
    assert r.status_code == 200
    data = r.json()
    assert data['document_count'] == 1
    assert data['name'] == 'Fundamentos de Python (demostración)'
    assert data['suggestions']
    assert 'restricted' not in data


def test_chat_needs_no_code():
    r = client.post('/api/chat/python-demo', json={'question': '¿Qué es una variable en Python?'})
    assert r.status_code == 200
    assert 'guia-demostracion.md' in r.json()['sources'][0]['source']


def test_unknown_course_is_404():
    assert client.get('/c/no-existe').status_code == 404
    assert client.post('/api/chat/no-existe', json={'question': '¿Qué es Python?'}).status_code == 404


def test_courses_are_discovered_from_folders(tmp_path):
    (tmp_path / 'historia-1').mkdir()
    (tmp_path / 'historia-1' / 'guia.md').write_text('La independencia fue en 1822.', encoding='utf-8')
    (tmp_path / 'vacio').mkdir()
    (tmp_path / 'Mal Nombre').mkdir()
    (tmp_path / 'Mal Nombre' / 'x.md').write_text('texto de prueba', encoding='utf-8')
    courses, index = discover_courses(tmp_path)
    assert list(courses) == ['historia-1']
    assert courses['historia-1']['name'] == 'Historia 1'
    assert index['historia-1']


def test_links_page_lists_courses():
    assert client.get('/enlaces').status_code == 200
    slugs = [c['slug'] for c in client.get('/api/courses').json()]
    assert 'python-demo' in slugs


def test_retrieval_refuses_unrelated():
    p = load_course(root / 'knowledge', 'python-demo')
    assert retrieve('¿Qué es una variable en Python?', p)
    assert not retrieve('¿Quién ganó el campeonato de fútbol?', p)


def test_chat_refuses_out_of_scope():
    r = client.post('/api/chat/python-demo', json={'question': '¿Quién ganó el campeonato de fútbol?'})
    assert r.status_code == 200
    assert r.json()['sources'] == []
    assert 'No encontré información suficiente' in r.json()['answer']


def test_invalid_short_input():
    assert client.post('/api/chat/python-demo', json={'question': 'ok'}).status_code == 422


def test_can_be_embedded_in_moodle_iframe():
    r = client.get('/c/python-demo')
    assert 'x-frame-options' not in r.headers
    assert 'frame-ancestors https://*.unemi.edu.ec' in r.headers['content-security-policy']


def test_pptx_and_docx_extract_with_location(tmp_path):
    from pptx import Presentation
    from docx import Document
    folder = tmp_path / 'course-example'
    folder.mkdir()
    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[1])
    slide.shapes.title.text = 'Concepto de variable'
    slide.placeholders[1].text = 'Una variable guarda un valor en memoria.'
    deck.save(str(folder / 'clase.pptx'))
    word = Document()
    word.add_paragraph('Una condicional if ejecuta instrucciones cuando una condición se cumple.')
    word.save(str(folder / 'guia.docx'))
    docs = load_course(tmp_path, 'course-example')
    assert any(p.source == 'clase.pptx' and 'diapositiva 1' in p.location for p in docs)
    assert any(p.source == 'guia.docx' and 'condicional' in p.text for p in docs)


def test_ai_path_mocked(monkeypatch):
    from app import main
    monkeypatch.setattr(main, 'MODE', 'ai')
    monkeypatch.setattr(main, 'ai_usage', {'day': main.date.today().isoformat(), 'count': 0})
    monkeypatch.setattr(main, 'ai_answer', lambda q, pieces, name: 'Respuesta simulada [1]')
    r = client.post('/api/chat/python-demo', json={'question': '¿Qué tipos de datos se estudian?'},
                    headers={'x-forwarded-for': '10.0.0.9'})
    assert r.status_code == 200
    assert r.json()['mode'] == 'ai'
    assert r.json()['answer'].startswith('Respuesta simulada')


def test_ai_daily_cap_falls_back_to_material(monkeypatch):
    from app import main
    monkeypatch.setattr(main, 'MODE', 'ai')
    monkeypatch.setattr(main, 'MAX_AI_PER_DAY', 0)
    r = client.post('/api/chat/python-demo', json={'question': '¿Qué es una variable en Python?'},
                    headers={'x-forwarded-for': '10.0.0.10'})
    assert r.status_code == 200
    assert r.json()['mode'] == 'demo'


def test_activities_and_materials_from_config(tmp_path):
    import json
    folder = tmp_path / 'curso-x'
    folder.mkdir()
    (folder / 'guia.md').write_text('Contenido del curso de prueba.', encoding='utf-8')
    (folder / 'curso.json').write_text(json.dumps({
        'actividades': [
            {'nombre': 'Final', 'cierra': '2026-12-18T23:59:00-05:00', 'enlace': 'https://moodle.test/q'},
            {'nombre': 'Sin zona', 'cierra': '2026-12-18T23:59:00'},
            {'nombre': 'Mal enlace', 'cierra': '2026-12-10T10:00:00-05:00', 'enlace': 'javascript:alert(1)'},
        ],
        'materiales': [
            {'titulo': 'Guía', 'tipo': 'pdf', 'enlace': 'https://moodle.test/g.pdf'},
            {'titulo': 'Malo', 'enlace': 'http://inseguro.test/x.pdf'},
        ],
    }), encoding='utf-8')
    courses, _ = discover_courses(tmp_path)
    c = courses['curso-x']
    assert [a['name'] for a in c['activities']] == ['Mal enlace', 'Final']
    assert c['activities'][0]['link'] == ''
    assert c['materials'] == [{'title': 'Guía', 'group': 'Materiales', 'type': 'PDF', 'link': 'https://moodle.test/g.pdf'}]


def test_course_api_allows_widget_cors():
    r = client.get('/api/course/python-demo', headers={'Origin': 'https://capacitaciondocente.unemi.edu.ec'})
    assert r.headers.get('access-control-allow-origin') == '*'
    assert r.json()['activities'] == []


def test_auto_mode_answers_from_page_sections():
    body = {'question': '¿Cuándo es la tutoría?', 'course': 'Estrategias TIC',
            'sections': [{'title': 'Unidad 1', 'text': 'Recuerda: la tutoría es los jueves a las 18:00.'},
                         {'title': 'Archivo: rubrica.docx', 'text': 'La rúbrica asigna 40 puntos a la presentación oral.'}]}
    r = client.post('/api/ask', json=body, headers={'x-forwarded-for': '10.1.0.1'})
    assert r.status_code == 200
    assert 'jueves' in r.json()['answer']
    assert r.json()['sources'][0] == {'source': 'Unidad 1', 'location': 'página del curso'}
    body['question'] = '¿Cuántos puntos tiene la presentación oral?'
    r = client.post('/api/ask', json=body, headers={'x-forwarded-for': '10.1.0.1'})
    assert r.json()['sources'][0] == {'source': 'rubrica.docx', 'location': 'archivo del curso'}
    assert client.get('/auto').status_code == 200


def test_extract_docx_upload(tmp_path):
    from docx import Document
    word = Document()
    word.add_paragraph('El aula invertida traslada la teoría fuera de clase.')
    path = tmp_path / 'clase.docx'
    word.save(str(path))
    r = client.post('/api/extract', content=path.read_bytes(),
                    headers={'X-Filename': 'clase%20sin%20extension', 'x-forwarded-for': '10.1.0.2'})
    assert r.status_code == 200
    assert 'aula invertida' in r.json()['text']


def test_google_links_are_converted_only_for_google():
    from app.main import google_download_url
    assert google_download_url('https://docs.google.com/presentation/d/1eeoUSmHYd5Ldschut1C0DrYJZlM0xz-h/edit?usp=sharing') \
        == 'https://docs.google.com/presentation/d/1eeoUSmHYd5Ldschut1C0DrYJZlM0xz-h/export/pptx'
    assert google_download_url('https://drive.google.com/file/d/1E_-Laq2_2HhStZPArOAM0slTkwfYikwb/view') \
        == 'https://drive.google.com/uc?export=download&id=1E_-Laq2_2HhStZPArOAM0slTkwfYikwb'
    assert google_download_url('https://evil.test/file/d/1E_-Laq2_2HhStZPArOAM0slTkwfYikwb') == ''
    assert google_download_url('http://drive.google.com/file/d/1E_-Laq2_2HhStZPArOAM0slTkwfYikwb') == ''
