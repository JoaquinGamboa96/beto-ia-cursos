# BETO IA — versión sin login, un enlace por curso

Beto es un asistente que responde **solo con el material del curso**. Esta versión:

- **No pide cédula, PIN ni código.** El estudiante abre el enlace y pregunta.
- **No es un plugin.** Es una página web; en el aula solo se pega un enlace.
- **Cada carpeta de `knowledge/` es un curso.** El enlace es `https://TU-DOMINIO/c/<carpeta>`.
- **Página `/enlaces`** para el docente: lista los cursos con su enlace y el código iframe listos para copiar.

## 1. Agregar un curso (sin tocar código)

```
knowledge/
  python-demo/            ← enlace: /c/python-demo
    guia-demostracion.md
    curso.json            ← opcional
  matematica-basica/      ← enlace: /c/matematica-basica
    unidad1.pdf
    clase2.pptx
```

- Nombre de carpeta: minúsculas, números y guiones (sin espacios ni tildes).
- Formatos: PDF con texto seleccionable, `.docx`, `.pptx`, `.md`, `.txt` (hasta 30 archivos de 12 MB por curso).
- Una carpeta sin documentos legibles no se publica.
- `curso.json` (opcional) define el nombre que ve el estudiante, hasta 4 preguntas sugeridas y un aviso:

```json
{
  "nombre": "Matemática básica — Paralelo A",
  "sugerencias": ["¿Qué es una fracción?", "¿Qué se evalúa en la unidad 1?"],
  "aviso": "Beto responde solo con el material de este curso."
}
```

Después de agregar o cambiar documentos hay que volver a publicar (en Render basta con subir el cambio a GitHub).

## 2. Probar en tu computadora (Windows)

1. Instala Python 3.11+ desde https://www.python.org/downloads/
2. Doble clic en `start-local.bat`.
3. Abre http://127.0.0.1:8000/enlaces y prueba el curso.

## 3. Publicar en internet (GitHub + Render)

1. Sube esta carpeta a un repositorio de GitHub (privado si contiene material real).
2. En https://dashboard.render.com elige **New → Blueprint** y selecciona el repositorio; Render lee `render.yaml`.
3. Al terminar te da una dirección tipo `https://beto-ia-cursos.onrender.com`.
4. Abre `https://beto-ia-cursos.onrender.com/enlaces` para copiar el enlace de cada curso.

El plan gratuito de Render se “duerme” por inactividad: la primera pregunta después de un rato puede tardar ~1 minuto.

## 4. Ponerlo en el curso de Moodle

**Opción A — enlace (recomendada, funciona siempre):**
Activar edición → Añadir actividad o recurso → **URL** → pega el enlace del curso → en *Apariencia* elige “Nueva ventana” o “En ventana emergente” → Guardar.

**Opción B — dentro de la página (iframe):**
En `/enlaces` copia el “Código para incrustar”. En una **Etiqueta** o **Página** de Moodle, pulsa el botón `</>` (código HTML) del editor y pégalo. Usa la vista compacta (`?vista=compacta`). Algunos Moodle bloquean iframes para docentes; si no aparece, usa la opción A.
Solo los dominios de `ALLOWED_FRAME_ANCESTORS` (por defecto `https://*.unemi.edu.ec`) pueden incrustar a Beto.

## 5. Activar la IA (opcional, tiene costo)

Por defecto (`BETO_MODE=demo`) Beto muestra los fragmentos del material que responden la pregunta, sin costo. Para que redacte respuestas:

- En Render → Environment: `BETO_MODE=ai` y `OPENAI_API_KEY=...` (la clave solo vive en el servidor, nunca en GitHub).
- `MAX_AI_REQUESTS_PER_DAY` (300 por defecto) limita el gasto diario; al llegar al tope Beto vuelve a mostrar fragmentos.
- La IA solo recibe la pregunta y los fragmentos del curso, y se le ordena no responder fuera del material.

## 6. Seguridad y privacidad

- Al no haber login, **cualquiera con el enlace puede preguntar** y ver extractos del material. Sube solo material que pueda ser visto por los estudiantes del curso. Nunca notas, listas, cédulas ni datos personales.
- Límite de preguntas por minuto por persona (`MAX_QUESTIONS_PER_MINUTE`, 8 por defecto).
- Las respuestas se muestran como texto (no HTML) y la página tiene encabezados de seguridad.

## 7. Pruebas

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

## 8. Burbuja flotante en la esquina ("Pregúntale a Beto")

En `/enlaces` copia el código "Burbuja flotante". Se ve así:

```html
<script src="https://beto-ia-cursos.onrender.com/static/widget.js" data-curso="induccion-institucional" defer></script>
```

En Moodle: Activar edición → Añadir actividad o recurso → **Área de texto y medios** (Etiqueta) → en el editor pulsa `</>` (código HTML) → pega el código → Guardar. Aparece un botón "Pregúntale a Beto" en la esquina inferior derecha de la página del curso que abre el chat sin login. Moodle solo conserva el `<script>` si quien lo pega tiene permiso de contenido confiable (por ejemplo, un administrador); si desaparece al guardar, usa el enlace URL.

## 9. Recordatorios de actividades y materiales para descargar

En `curso.json` puedes agregar:

```json
"actividades": [
  {"nombre": "Cuestionario Final", "abre": "2026-12-15T01:54:00-05:00",
   "cierra": "2026-12-18T23:59:00-05:00", "enlace": "https://.../mod/quiz/view.php?id=2209"}
],
"materiales": [
  {"grupo": "Reglamentos", "titulo": "Reglamento de Régimen Académico", "tipo": "PDF", "enlace": "https://..."}
]
```

- La burbuja muestra un número rojo con las actividades que aún no cierran y un aviso "⏰ Tienes N actividades pendientes" (una vez al día por sesión).
- En el chat aparecen los botones **⏰ Pendientes** y **📂 Materiales**, y Beto responde a "¿qué me falta?" o "quiero descargar los materiales".
- Sin login, Beto no sabe quién ya entregó: el recordatorio se basa en las fechas del curso.
- Las fechas deben llevar zona horaria (`-05:00` para Ecuador). Los enlaces deben empezar con `https://`.

## 10. Lector automático (un solo código para todos los cursos)

```html
<script src="https://beto-ia-cursos.onrender.com/static/widget.js" defer></script>
```

Sin `data-curso`, la burbuja lee la página de Moodle donde está pegada:

- Nombre del curso, secciones, textos de etiquetas y nombres de actividades.
- Actividades con fechas (Abre / Cierra / Vence) para los recordatorios. Si Moodle tiene finalización activada, no avisa de las ya completadas.
- Archivos del curso (PDF con texto, Word .docx, PowerPoint .pptx, carpetas) usando la sesión del estudiante en Moodle, y documentos públicos de Google Drive/Docs/Slides. El texto se extrae en el servidor de Beto y se guarda en el navegador del estudiante por 3 días.

No requiere carpetas en `knowledge/`. El modo con `data-curso` sigue funcionando para cursos con material cargado a mano.

## 11. Funciones de estudio (gratis, sin IA de pago)

- **📖 Glosario:** Beto arma un glosario con las frases del material del tipo «X es…», «X se define como…» o «X: …».
- **📝 Preguntas de repaso:** preguntas de completar y de verdadero/falso hechas con frases reales del material, con la respuesta correcta y su fuente.
- **🧭 Mapa del curso:** pregunta «¿Dónde está el taller?» y Beto te muestra la semana o sección y un enlace directo.
- **🔊 Leer en voz alta:** cada respuesta tiene un botón 🔊 que usa la voz del navegador (en español).
- **📌 Preguntas frecuentes del docente:** escribe en cualquier texto del curso (etiqueta, resumen de sección) líneas así:

  ```
  P: ¿Cuál es el horario de tutoría? R: Los martes de 18:00 a 19:00 por Zoom.
  ```

  Cuando un estudiante pregunte algo parecido, Beto responde primero con el texto del docente.
- **📊 Estadísticas anónimas:** `/estadisticas` muestra por curso las preguntas más repetidas y los temas más consultados. No guarda nombres, correos, cédulas ni IP. En el plan gratuito de Render se reinician cuando el servidor se apaga o se vuelve a publicar.
