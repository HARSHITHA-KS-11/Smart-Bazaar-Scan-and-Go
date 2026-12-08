package com.selfcheckout.service;

import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Transcribes short temporary voice-search audio clips via a local whisper.cpp HTTP server.
 * Audio is converted to 16 kHz mono PCM WAV via FFmpeg when needed and deleted immediately.
 */
@Service
public class VoiceTranscriptionService {

    private static final int MIN_AUDIO_BYTES = 128;
    private static final int MIN_WAV_BYTES = 46;
    private static final Pattern NON_SPEECH_MARKER_PATTERN =
            Pattern.compile("(?i)(\\[[^\\]]*]|\\([^)]*(silence|music|applause|blank|inaudible|noise)[^)]*\\))");

    private final String whisperServerUrl;
    private final String inferencePath;
    private final String defaultLanguage;
    private final String configuredFfmpegPath;
    private final int timeoutSeconds;
    private final boolean autoStartEnabled;
    private final String configuredExecutablePath;
    private final String configuredModelPath;
    private final RestClient restClient;
    private final Object lifecycleLock = new Object();
    private Process managedWhisperProcess;

    public VoiceTranscriptionService(
            String whisperServerUrl,
            String inferencePath,
            String defaultLanguage,
            String configuredFfmpegPath,
            int timeoutSeconds) {
        this(whisperServerUrl, inferencePath, defaultLanguage, configuredFfmpegPath, timeoutSeconds, false, "", "");
    }

    @Autowired
    public VoiceTranscriptionService(
            @Value("${whisper.server.url:http://127.0.0.1:8081}") String whisperServerUrl,
            @Value("${whisper.inference.path:/inference}") String inferencePath,
            @Value("${whisper.language:en}") String defaultLanguage,
            @Value("${whisper.ffmpeg.path:}") String configuredFfmpegPath,
            @Value("${whisper.timeout.seconds:30}") int timeoutSeconds,
            @Value("${whisper.server.autostart:false}") boolean autoStartEnabled,
            @Value("${whisper.server.executable:}") String configuredExecutablePath,
            @Value("${whisper.server.model:}") String configuredModelPath) {
        this.whisperServerUrl = stripTrailingSlash(whisperServerUrl);
        this.inferencePath = inferencePath.startsWith("/") ? inferencePath : "/" + inferencePath;
        this.defaultLanguage = (defaultLanguage == null || defaultLanguage.isBlank()) ? "en" : defaultLanguage.trim();
        this.configuredFfmpegPath = configuredFfmpegPath == null ? "" : configuredFfmpegPath.trim();
        this.timeoutSeconds = Math.max(5, timeoutSeconds);
        this.autoStartEnabled = autoStartEnabled;
        this.configuredExecutablePath = configuredExecutablePath == null ? "" : configuredExecutablePath.trim();
        this.configuredModelPath = configuredModelPath == null ? "" : configuredModelPath.trim();

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout((int) Duration.ofSeconds(3).toMillis());
        requestFactory.setReadTimeout((int) Duration.ofSeconds(this.timeoutSeconds).toMillis());

        this.restClient = RestClient.builder()
                .baseUrl(this.whisperServerUrl)
                .requestFactory(requestFactory)
                .build();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void startWhisperOnApplicationReady(ApplicationReadyEvent event) {
        if (!autoStartEnabled) {
            return;
        }
        String ctxClass = event.getApplicationContext().getClass().getName();
        if (!ctxClass.contains("WebServer")) {
            return;
        }
        Thread starter = new Thread(() -> ensureWhisperServerStarted(false), "whisper-autostart");
        starter.setDaemon(true);
        starter.start();
    }

    @PreDestroy
    public void stopManagedWhisperProcess() {
        synchronized (lifecycleLock) {
            if (managedWhisperProcess != null && managedWhisperProcess.isAlive()) {
                managedWhisperProcess.destroy();
            }
        }
    }

    public boolean ensureWhisperServerStarted(boolean waitUntilReady) {
        if (isWhisperReachable()) {
            return true;
        }
        if (!autoStartEnabled) {
            return false;
        }

        Path exePath = resolveWhisperExecutable();
        Path modelPath = resolveWhisperModel();
        if (exePath == null || modelPath == null) {
            return false;
        }

        synchronized (lifecycleLock) {
            if (isWhisperReachable()) {
                return true;
            }
            if (managedWhisperProcess == null || !managedWhisperProcess.isAlive()) {
                try {
                    URI uri = URI.create(whisperServerUrl);
                    String host = (uri.getHost() == null || uri.getHost().isBlank()) ? "127.0.0.1" : uri.getHost();
                    int port = uri.getPort() > 0 ? uri.getPort() : 8081;

                    ProcessBuilder pb = new ProcessBuilder(
                            exePath.toAbsolutePath().toString(),
                            "--host", host,
                            "--port", String.valueOf(port),
                            "-m", modelPath.toAbsolutePath().toString()
                    );
                    if (exePath.getParent() != null) {
                        pb.directory(exePath.getParent().toFile());
                    }
                    pb.redirectErrorStream(true);
                    pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
                    managedWhisperProcess = pb.start();
                } catch (IOException ex) {
                    return false;
                }
            }
        }

        if (!waitUntilReady) {
            return isWhisperReachable();
        }

        long deadline = System.currentTimeMillis() + 8000L;
        while (System.currentTimeMillis() < deadline) {
            if (isWhisperReachable()) {
                return true;
            }
            try {
                Thread.sleep(250);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return isWhisperReachable();
    }

    public Path resolveWhisperExecutable() {
        if (!configuredExecutablePath.isBlank()) {
            Path p = Path.of(configuredExecutablePath);
            if (Files.isRegularFile(p)) {
                return p;
            }
        }
        String userHome = System.getProperty("user.home", "");
        if (!userHome.isBlank()) {
            Path fallback = Path.of(userHome, "whisper-cpp", "Release", "whisper-server.exe");
            if (Files.isRegularFile(fallback)) {
                return fallback;
            }
        }
        return null;
    }

    public Path resolveWhisperModel() {
        if (!configuredModelPath.isBlank()) {
            Path p = Path.of(configuredModelPath);
            if (Files.isRegularFile(p)) {
                return p;
            }
        }
        String userHome = System.getProperty("user.home", "");
        if (!userHome.isBlank()) {
            Path fallback = Path.of(userHome, "whisper-cpp", "models", "ggml-base.bin");
            if (Files.isRegularFile(fallback)) {
                return fallback;
            }
        }
        return null;
    }

    public String getStartupCommandHint() {
        Path exe = resolveWhisperExecutable();
        Path model = resolveWhisperModel();
        String exeStr = exe != null ? exe.toAbsolutePath().toString()
                : (configuredExecutablePath.isBlank() ? "C:\\Users\\Harshitha K S\\whisper-cpp\\Release\\whisper-server.exe" : configuredExecutablePath);
        String modelStr = model != null ? model.toAbsolutePath().toString()
                : (configuredModelPath.isBlank() ? "C:\\Users\\Harshitha K S\\whisper-cpp\\models\\ggml-base.bin" : configuredModelPath);
        URI uri = URI.create(whisperServerUrl);
        String host = (uri.getHost() == null || uri.getHost().isBlank()) ? "127.0.0.1" : uri.getHost();
        int port = uri.getPort() > 0 ? uri.getPort() : 8081;
        return "\"" + exeStr + "\" --host " + host + " --port " + port + " -m \"" + modelStr + "\"";
    }

    public TranscriptionResult transcribeAudio(MultipartFile audioFile, String requestedLanguage) {
        if (audioFile == null || audioFile.isEmpty() || audioFile.getSize() < MIN_AUDIO_BYTES) {
            throw new VoiceProcessingException(
                    "EMPTY_AUDIO",
                    400,
                    "Recorded audio was empty. Click Voice, speak a product name clearly, and stop recording."
            );
        }

        String rawExtension = resolveInputExtension(audioFile);
        Path rawTempFile = null;
        Path wavTempFile = null;

        try {
            rawTempFile = Files.createTempFile("sb-voice-input-", rawExtension);
            audioFile.transferTo(rawTempFile);

            Path audioForWhisper = rawTempFile;
            if (!isWhisperReadyPcm16kWav(rawTempFile)) {
                wavTempFile = Files.createTempFile("sb-voice-pcm16k-", ".wav");
                convertToWhisperWav(rawTempFile, wavTempFile);
                audioForWhisper = wavTempFile;
            }

            if (Files.size(audioForWhisper) <= MIN_WAV_BYTES) {
                throw new VoiceProcessingException(
                        "EMPTY_AUDIO",
                        400,
                        "No usable audio frames were captured. Check your microphone and try again."
                );
            }

            String language = (requestedLanguage != null && !requestedLanguage.isBlank())
                    ? requestedLanguage.trim()
                    : defaultLanguage;

            if (!isWhisperReachable() && autoStartEnabled) {
                ensureWhisperServerStarted(true);
            }

            String rawTranscript = callLocalWhisperServer(audioForWhisper, language);
            String cleanedTranscript = cleanTranscript(rawTranscript);

            if (cleanedTranscript.isEmpty()) {
                throw new VoiceProcessingException(
                        "NO_SPEECH",
                        422,
                        "No speech detected in the recording. Speak a product name clearly (for example, Milk or Bread)."
                );
            }

            return new TranscriptionResult(cleanedTranscript, rawTranscript == null ? "" : rawTranscript.trim());
        } catch (VoiceProcessingException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new VoiceProcessingException(
                    "TRANSCRIPTION_FAILED",
                    500,
                    "Unable to process temporary voice audio on the local server."
            );
        } finally {
            // Never store customer voice recordings permanently.
            deleteQuietly(rawTempFile);
            deleteQuietly(wavTempFile);
        }
    }

    public boolean isWhisperReachable() {
        try {
            HttpURLConnection connection = (HttpURLConnection) URI.create(whisperServerUrl + "/").toURL().openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(1500);
            connection.setReadTimeout(1500);
            int code = connection.getResponseCode();
            connection.disconnect();
            return code > 0 && code < 500;
        } catch (IOException ex) {
            return false;
        }
    }

    public boolean isFfmpegAvailable() {
        return resolveFfmpegExecutable() != null;
    }

    public String getWhisperServerUrl() {
        return whisperServerUrl;
    }

    protected String callLocalWhisperServer(Path wavFile, String language) {
        MultiValueMap<String, Object> multipartBody = new LinkedMultiValueMap<>();
        multipartBody.add("file", new FileSystemResource(wavFile));
        multipartBody.add("response_format", "json");
        multipartBody.add("temperature", "0.0");
        multipartBody.add("language", language);

        try {
            Map<String, Object> responseBody = restClient.post()
                    .uri(inferencePath)
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(multipartBody)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {
                    });

            if (responseBody == null) {
                throw new VoiceProcessingException(
                        "TRANSCRIPTION_FAILED",
                        502,
                        "Local Whisper server returned an empty response."
                );
            }

            Object errorObj = responseBody.get("error");
            if (errorObj != null && !String.valueOf(errorObj).isBlank()) {
                throw new VoiceProcessingException(
                        "TRANSCRIPTION_FAILED",
                        502,
                        "Local Whisper error: " + errorObj
                );
            }

            Object textObj = responseBody.get("text");
            return textObj == null ? "" : String.valueOf(textObj);
        } catch (VoiceProcessingException ex) {
            throw ex;
        } catch (ResourceAccessException ex) {
            if (ex.getCause() instanceof SocketTimeoutException) {
                throw new VoiceProcessingException(
                        "WHISPER_TIMEOUT",
                        504,
                        "Local Whisper server at " + whisperServerUrl
                                + " timed out after " + timeoutSeconds + "s. Speak a shorter phrase and retry."
                );
            }
            throw new VoiceProcessingException(
                    "WHISPER_UNAVAILABLE",
                    503,
                    "Local Whisper server is not reachable at " + whisperServerUrl
                            + ". Start whisper-server.exe on port 8081 using start-whisper-server.bat ("
                            + getStartupCommandHint() + ") and try again."
            );
        } catch (RestClientException ex) {
            throw new VoiceProcessingException(
                    "TRANSCRIPTION_FAILED",
                    502,
                    "Local Whisper failed to transcribe the recorded audio."
            );
        }
    }

    protected void convertToWhisperWav(Path inputFile, Path outputWavFile) {
        String ffmpegExe = resolveFfmpegExecutable();
        if (ffmpegExe == null) {
            throw new VoiceProcessingException(
                    "FFMPEG_UNAVAILABLE",
                    503,
                    "FFmpeg was not found on this machine. Install FFmpeg (winget install Gyan.FFmpeg) or set whisper.ffmpeg.path."
            );
        }

        List<String> command = List.of(
                ffmpegExe,
                "-y",
                "-loglevel", "error",
                "-i", inputFile.toAbsolutePath().toString(),
                "-vn",
                "-ar", "16000",
                "-ac", "1",
                "-c:a", "pcm_s16le",
                outputWavFile.toAbsolutePath().toString()
        );

        ProcessBuilder pb = new ProcessBuilder(command);
        pb.redirectErrorStream(true);

        try {
            Process process = pb.start();
            String processOutput;
            try (InputStream stream = process.getInputStream()) {
                processOutput = new String(stream.readAllBytes(), StandardCharsets.UTF_8).trim();
            }

            boolean finished = process.waitFor(Math.min(15, timeoutSeconds), TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                throw new VoiceProcessingException(
                        "TRANSCRIPTION_FAILED",
                        504,
                        "Audio conversion with FFmpeg timed out."
                );
            }

            if (process.exitValue() != 0 || !Files.exists(outputWavFile) || Files.size(outputWavFile) <= MIN_WAV_BYTES) {
                String detail = processOutput.isBlank() ? "invalid or empty audio stream" : processOutput;
                throw new VoiceProcessingException(
                        "INVALID_AUDIO",
                        422,
                        "Could not decode recorded audio (" + detail + "). Please try recording again."
                );
            }
        } catch (VoiceProcessingException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new VoiceProcessingException(
                    "TRANSCRIPTION_FAILED",
                    500,
                    "Audio conversion was interrupted."
            );
        } catch (IOException ex) {
            throw new VoiceProcessingException(
                    "FFMPEG_UNAVAILABLE",
                    503,
                    "Failed to launch FFmpeg (" + ffmpegExe + "). Verify FFmpeg is installed."
            );
        }
    }

    protected String resolveFfmpegExecutable() {
        if (!configuredFfmpegPath.isBlank() && Files.isRegularFile(Path.of(configuredFfmpegPath))) {
            return configuredFfmpegPath;
        }

        String pathEnv = System.getenv("PATH");
        if (pathEnv != null) {
            String separator = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win") ? ";" : ":";
            for (String entry : pathEnv.split(Pattern.quote(separator))) {
                if (entry.isBlank()) {
                    continue;
                }
                for (String exeName : List.of("ffmpeg.exe", "ffmpeg")) {
                    Path candidate = Path.of(entry.trim(), exeName);
                    if (Files.isRegularFile(candidate)) {
                        return candidate.toAbsolutePath().toString();
                    }
                }
            }
        }

        // Check Windows WinGet default install/link directories in case PATH was updated after daemon startup.
        String localAppData = System.getenv("LOCALAPPDATA");
        if (localAppData != null && !localAppData.isBlank()) {
            Path wingetLink = Path.of(localAppData, "Microsoft", "WinGet", "Links", "ffmpeg.exe");
            if (Files.isRegularFile(wingetLink)) {
                return wingetLink.toAbsolutePath().toString();
            }

            Path wingetPackages = Path.of(localAppData, "Microsoft", "WinGet", "Packages");
            if (Files.isDirectory(wingetPackages)) {
                try (var stream = Files.walk(wingetPackages, 4)) {
                    Path found = stream
                            .filter(Files::isRegularFile)
                            .filter(p -> p.getFileName().toString().equalsIgnoreCase("ffmpeg.exe"))
                            .findFirst()
                            .orElse(null);
                    if (found != null) {
                        return found.toAbsolutePath().toString();
                    }
                } catch (IOException ignored) {
                }
            }
        }

        return null;
    }

    private static boolean isWhisperReadyPcm16kWav(Path file) {
        try {
            if (Files.size(file) < MIN_WAV_BYTES) {
                return false;
            }
            byte[] header = new byte[44];
            try (InputStream in = Files.newInputStream(file)) {
                if (in.readNBytes(header, 0, 44) < 44) {
                    return false;
                }
            }
            boolean isRiff = header[0] == 'R' && header[1] == 'I' && header[2] == 'F' && header[3] == 'F';
            boolean isWave = header[8] == 'W' && header[9] == 'A' && header[10] == 'V' && header[11] == 'E';
            boolean isFmt = header[12] == 'f' && header[13] == 'm' && header[14] == 't' && header[15] == ' ';
            if (!isRiff || !isWave || !isFmt) {
                return false;
            }
            int audioFormat = (header[20] & 0xFF) | ((header[21] & 0xFF) << 8);
            int channels = (header[22] & 0xFF) | ((header[23] & 0xFF) << 8);
            int sampleRate = (header[24] & 0xFF)
                    | ((header[25] & 0xFF) << 8)
                    | ((header[26] & 0xFF) << 16)
                    | ((header[27] & 0xFF) << 24);
            int bitsPerSample = (header[34] & 0xFF) | ((header[35] & 0xFF) << 8);
            return audioFormat == 1 && channels == 1 && sampleRate == 16000 && bitsPerSample == 16;
        } catch (IOException ex) {
            return false;
        }
    }

    private static String resolveInputExtension(MultipartFile audioFile) {
        String filename = audioFile.getOriginalFilename();
        if (filename != null && filename.contains(".")) {
            String ext = filename.substring(filename.lastIndexOf('.')).toLowerCase(Locale.ROOT);
            if (ext.matches("\\.[a-z0-9]{2,5}")) {
                return ext;
            }
        }
        String contentType = audioFile.getContentType();
        if (contentType != null) {
            String lower = contentType.toLowerCase(Locale.ROOT);
            if (lower.contains("webm")) return ".webm";
            if (lower.contains("ogg")) return ".ogg";
            if (lower.contains("mp4") || lower.contains("m4a")) return ".mp4";
            if (lower.contains("wav")) return ".wav";
        }
        return ".webm";
    }

    private static String cleanTranscript(String rawText) {
        if (rawText == null) {
            return "";
        }
        String cleaned = NON_SPEECH_MARKER_PATTERN.matcher(rawText).replaceAll(" ");
        return cleaned.replaceAll("\\s+", " ").trim();
    }

    private static String stripTrailingSlash(String url) {
        if (url == null || url.isBlank()) {
            return "http://127.0.0.1:8081";
        }
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    private static void deleteQuietly(Path path) {
        if (path != null) {
            try {
                Files.deleteIfExists(path);
            } catch (IOException ignored) {
            }
        }
    }

    public record TranscriptionResult(String text, String rawText) {
    }

    public static class VoiceProcessingException extends RuntimeException {
        private final String code;
        private final int status;

        public VoiceProcessingException(String code, int status, String message) {
            super(message);
            this.code = code;
            this.status = status;
        }

        public String getCode() {
            return code;
        }

        public int getStatus() {
            return status;
        }
    }
}
