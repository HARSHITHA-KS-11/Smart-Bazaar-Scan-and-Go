package com.selfcheckout;

import com.selfcheckout.controller.VoiceController;
import com.selfcheckout.service.VoiceTranscriptionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.file.Path;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class VoiceControllerTests {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void emptyAudioReturnsBadRequestWithClearMessage() throws Exception {
        MockMultipartFile emptyAudio = new MockMultipartFile(
                "audio", "voice-query.webm", "audio/webm", new byte[0]
        );

        mockMvc.perform(multipart("/api/voice/transcribe").file(emptyAudio))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("EMPTY_AUDIO"))
                .andExpect(jsonPath("$.error", containsString("empty")));
    }

    @Test
    void unreachableWhisperServerReturns503WhisperUnavailable() throws Exception {
        // Point to an unused local port so this test verifies failure handling without depending on port 8081 state.
        VoiceTranscriptionService offlineWhisperService =
                new VoiceTranscriptionService("http://127.0.0.1:59881", "/inference", "en", "", 5);
        MockMvc standaloneMvc = MockMvcBuilders
                .standaloneSetup(new VoiceController(offlineWhisperService))
                .build();

        byte[] minimalPcmWav = buildSilent16kMonoWav(320);
        MockMultipartFile wavFile = new MockMultipartFile(
                "audio", "test.wav", "audio/wav", minimalPcmWav
        );

        standaloneMvc.perform(multipart("/api/voice/transcribe").file(wavFile))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("WHISPER_UNAVAILABLE"))
                .andExpect(jsonPath("$.error", containsString("8081")));
    }

    @Test
    void validWhisperTranscriptForMilkAndBreadReturnsProductsFromMysql() throws Exception {
        VoiceTranscriptionService stubWhisperService =
                new VoiceTranscriptionService("http://127.0.0.1:8081", "/inference", "en", "", 10) {
                    @Override
                    protected String callLocalWhisperServer(Path wavFile, String language) {
                        return wavFile.toString().isEmpty() ? "" : " Milk.\n";
                    }
                };
        MockMvc standaloneMvc = MockMvcBuilders
                .standaloneSetup(new VoiceController(stubWhisperService))
                .build();

        byte[] minimalPcmWav = buildSilent16kMonoWav(320);
        MockMultipartFile wavFile = new MockMultipartFile(
                "audio", "milk.wav", "audio/wav", minimalPcmWav
        );

        standaloneMvc.perform(multipart("/api/voice/transcribe").file(wavFile))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value("Milk."))
                .andExpect(jsonPath("$.engine").value("whisper.cpp"));

        mockMvc.perform(get("/api/products/search").param("name", "Milk"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$[*].name", hasItem("Milk")))
                .andExpect(jsonPath("$[*].imagePath", hasItem("milk.jpg")));

        mockMvc.perform(get("/api/products/search").param("name", "Bread"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$[*].name", hasItem(containsString("Bread"))));
    }

    private static byte[] buildSilent16kMonoWav(int dataBytes) {
        int totalLength = 44 + dataBytes;
        byte[] wav = new byte[totalLength];
        // RIFF header
        wav[0] = 'R'; wav[1] = 'I'; wav[2] = 'F'; wav[3] = 'F';
        int riffSize = totalLength - 8;
        wav[4] = (byte) (riffSize & 0xff);
        wav[5] = (byte) ((riffSize >> 8) & 0xff);
        wav[6] = (byte) ((riffSize >> 16) & 0xff);
        wav[7] = (byte) ((riffSize >> 24) & 0xff);
        wav[8] = 'W'; wav[9] = 'A'; wav[10] = 'V'; wav[11] = 'E';
        // fmt chunk
        wav[12] = 'f'; wav[13] = 'm'; wav[14] = 't'; wav[15] = ' ';
        wav[16] = 16; // PCM fmt chunk size
        wav[20] = 1;  // PCM format
        wav[22] = 1;  // 1 channel (mono)
        int sampleRate = 16000;
        wav[24] = (byte) (sampleRate & 0xff);
        wav[25] = (byte) ((sampleRate >> 8) & 0xff);
        wav[26] = (byte) ((sampleRate >> 16) & 0xff);
        wav[27] = (byte) ((sampleRate >> 24) & 0xff);
        int byteRate = 32000;
        wav[28] = (byte) (byteRate & 0xff);
        wav[29] = (byte) ((byteRate >> 8) & 0xff);
        wav[30] = (byte) ((byteRate >> 16) & 0xff);
        wav[31] = (byte) ((byteRate >> 24) & 0xff);
        wav[32] = 2;  // block align
        wav[34] = 16; // bits per sample
        // data chunk
        wav[36] = 'd'; wav[37] = 'a'; wav[38] = 't'; wav[39] = 'a';
        wav[40] = (byte) (dataBytes & 0xff);
        wav[41] = (byte) ((dataBytes >> 8) & 0xff);
        wav[42] = (byte) ((dataBytes >> 16) & 0xff);
        wav[43] = (byte) ((dataBytes >> 24) & 0xff);
        return wav;
    }
}
