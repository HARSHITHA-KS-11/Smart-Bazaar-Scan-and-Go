@echo off
echo Starting Local Whisper Server on http://127.0.0.1:8081 ...
set "WHISPER_EXE=C:\Users\Harshitha K S\whisper-cpp\Release\whisper-server.exe"
set "WHISPER_MODEL=C:\Users\Harshitha K S\whisper-cpp\models\ggml-base.bin"

if not exist "%WHISPER_EXE%" (
    echo ERROR: whisper-server.exe not found at "%WHISPER_EXE%"
    pause
    exit /b 1
)
if not exist "%WHISPER_MODEL%" (
    echo ERROR: Whisper model not found at "%WHISPER_MODEL%"
    pause
    exit /b 1
)

cd /d "C:\Users\Harshitha K S\whisper-cpp\Release"
"%WHISPER_EXE%" --host 127.0.0.1 --port 8081 -m "%WHISPER_MODEL%"
