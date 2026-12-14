@echo off
setlocal
cd /d "%~dp0"
rem Detecta Python 3.11+ con el lanzador py o python en PATH.
where py >nul 2>nul
if not errorlevel 1 (
  set "PYTHON_CMD=py -3"
) else (
  where python >nul 2>nul
  if errorlevel 1 (
    echo No se encontro Python. Instala Python 3.11 o posterior desde python.org.
    pause
    exit /b 1
  )
  set "PYTHON_CMD=python"
)
if not exist ".venv\Scripts\python.exe" (
  %PYTHON_CMD% -m venv .venv
  if errorlevel 1 (
    echo No se pudo crear el entorno virtual.
    pause
    exit /b 1
  )
)
call ".venv\Scripts\activate.bat"
if errorlevel 1 (
  echo No se pudo activar el entorno virtual.
  pause
  exit /b 1
)
python -m pip install -r requirements.txt
if errorlevel 1 (
  echo Fallo la instalacion de dependencias. Revisa la conexion a Internet.
  pause
  exit /b 1
)
echo.
echo BETO IA WEB - MODO DEMOSTRACION POR DEFECTO
echo Abre http://127.0.0.1:8000/enlaces
echo Para detener el servidor, pulsa Ctrl+C.
echo.
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
