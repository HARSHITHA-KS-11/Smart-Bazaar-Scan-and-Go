@echo off
echo Starting Smart Bazaar (Local Whisper Server + Spring Boot)...
start "Smart Bazaar Whisper Server (:8081)" /min cmd /c "%~dp0start-whisper-server.bat"
timeout /t 3 /nobreak >nul
cd /d "%~dp0"
call mvnw.cmd spring-boot:run
