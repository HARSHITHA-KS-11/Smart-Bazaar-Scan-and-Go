package com.selfcheckout.controller;

import com.selfcheckout.service.VoiceTranscriptionService;
import com.selfcheckout.service.VoiceTranscriptionService.TranscriptionResult;
import com.selfcheckout.service.VoiceTranscriptionService.VoiceProcessingException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/voice")
public class VoiceController {

    private final VoiceTranscriptionService voiceTranscriptionService;

    public VoiceController(VoiceTranscriptionService voiceTranscriptionService) {
        this.voiceTranscriptionService = voiceTranscriptionService;
    }

    @PostMapping(value = "/transcribe", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> transcribeVoice(
            @RequestParam(value = "audio", required = false) MultipartFile audioFile,
            @RequestParam(value = "language", required = false) String language) {
        try {
            TranscriptionResult result = voiceTranscriptionService.transcribeAudio(audioFile, language);
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("text", result.text());
            body.put("rawText", result.rawText());
            body.put("engine", "whisper.cpp");
            return ResponseEntity.ok(body);
        } catch (VoiceProcessingException ex) {
            Map<String, Object> errorBody = new LinkedHashMap<>();
            errorBody.put("error", ex.getMessage());
            errorBody.put("code", ex.getCode());
            return ResponseEntity.status(ex.getStatus()).body(errorBody);
        }
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getVoiceServiceStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        boolean reachable = voiceTranscriptionService.isWhisperReachable();
        if (!reachable) {
            reachable = voiceTranscriptionService.ensureWhisperServerStarted(true);
        }
        status.put("whisperReachable", reachable);
        status.put("ffmpegAvailable", voiceTranscriptionService.isFfmpegAvailable());
        status.put("executableFound", voiceTranscriptionService.resolveWhisperExecutable() != null);
        status.put("modelFound", voiceTranscriptionService.resolveWhisperModel() != null);
        status.put("serverUrl", voiceTranscriptionService.getWhisperServerUrl());
        status.put("startupCommand", voiceTranscriptionService.getStartupCommandHint());
        return ResponseEntity.ok(status);
    }
}
