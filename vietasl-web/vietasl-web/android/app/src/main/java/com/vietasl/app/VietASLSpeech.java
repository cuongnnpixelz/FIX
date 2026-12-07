package com.vietasl.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;

@CapacitorPlugin(name = "VietASLSpeech", permissions = {
    @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
})
public class VietASLSpeech extends Plugin {
    private SpeechRecognizer recognizer;
    private int session;

    @PluginMethod
    public void start(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("Máy chưa bật dịch vụ nhận giọng nói Android.");
                return;
            }
            if (recognizer != null) finish(session, "error", "Đã chuyển sang lượt nghe mới.");
            int id = call.getInt("id", 0);
            session = id;
            try {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new Listener(id));
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                String lang = call.getString("lang", "vi-VN");
                if ("auto".equals(lang)) {
                    if (android.os.Build.VERSION.SDK_INT < 34) {
                        release();
                        call.reject("Để nghe tự động trên máy này, thêm Gemini API key trong Cài đặt hoặc chọn Việt / English cạnh micro.");
                        return;
                    }
                    ArrayList<String> languages = new ArrayList<>(java.util.Arrays.asList("vi-VN", "en-US"));
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "vi-VN");
                    intent.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED);
                    intent.putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, languages);
                } else {
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                }
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS,
                        (long) call.getInt("silenceMs", 1000));
                recognizer.startListening(intent);
                call.resolve();
            } catch (RuntimeException e) {
                release();
                call.reject("Không thể mở micro Android.", e);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (recognizer != null && session == call.getInt("id", 0)) recognizer.stopListening();
            call.resolve();
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (session == call.getInt("id", 0)) release();
            call.resolve();
        });
    }

    private void release() {
        session = 0;
        if (recognizer != null) {
            recognizer.cancel();
            recognizer.destroy();
            recognizer = null;
        }
    }

    private void emit(int id, String type, String text) {
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("type", type);
        data.put("text", text);
        notifyListeners("speech", data);
    }

    private void finish(int id, String type, String text) {
        if (session != id) return;
        release();
        emit(id, type, text);
    }

    @Override protected void handleOnStop() {
        if (recognizer != null) finish(session, "error", "Đã dừng nghe khi ứng dụng vào nền.");
    }

    @Override protected void handleOnDestroy() { release(); }

    private class Listener implements RecognitionListener {
        final int id;
        Listener(int id) { this.id = id; }
        String text(Bundle bundle) {
            ArrayList<String> words = bundle == null ? null : bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return words == null || words.isEmpty() ? "" : words.get(0);
        }
        public void onReadyForSpeech(Bundle b) { if (id == session) emit(id, "start", ""); }
        public void onPartialResults(Bundle b) { if (id == session && !text(b).isEmpty()) emit(id, "partial", text(b)); }
        public void onResults(Bundle b) { finish(id, "final", text(b)); }
        public void onError(int code) {
            String message;
            switch (code) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: message = "Chưa nghe rõ câu. Mời bạn nói lại."; break;
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: message = "Kiểm tra Internet rồi thử nói lại."; break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: message = "Hãy cho phép VietASL sử dụng micro."; break;
                case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
                case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: message = "Dịch vụ nhận giọng nói chưa có ngôn ngữ đã chọn."; break;
                default: message = "Nhận giọng nói Android gặp lỗi (" + code + "). Hãy thử lại.";
            }
            finish(id, "error", message);
        }
        public void onBeginningOfSpeech() {}
        public void onEndOfSpeech() {}
        public void onRmsChanged(float rms) {}
        public void onBufferReceived(byte[] buffer) {}
        public void onEvent(int type, Bundle b) {}
    }
}
