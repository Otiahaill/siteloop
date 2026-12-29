package com.siteloop.app;

import android.Manifest;
import android.media.MediaRecorder;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.util.Base64;

/**
 * Native audio recorder (Android MediaRecorder -> AAC/M4A or AMR/3GP).
 * Returns the recording as base64 so the app can upload it like any other evidence.
 *
 * The microphone permission is requested through Capacitor's permission callback,
 * so start() resolves only once recording has really begun (a first-run tap is enough).
 */
@CapacitorPlugin(
    name = "Record",
    permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) }
)
public class RecordPlugin extends Plugin {
    private MediaRecorder recorder;
    private File file;
    private long startedAt;

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphoneCallback");
            return;
        }
        beginRecording(call);
    }

    @PermissionCallback
    private void microphoneCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            beginRecording(call);
        } else {
            call.reject("Microphone permission is denied.");
        }
    }

    private void beginRecording(PluginCall call) {
        if (getActivity() == null) {
            call.reject("No activity");
            return;
        }
        // A previous take that was never stopped keeps the mic busy — release it.
        if (recorder != null) {
            try {
                recorder.stop();
            } catch (Exception ignored) {
                /* the take may have been too short to stop cleanly */
            }
            try {
                recorder.release();
            } catch (Exception ignored) {
                /* ignore */
            }
            recorder = null;
            if (file != null) {
                file.delete();
                file = null;
            }
        }
        try {
            File cache = getContext().getCacheDir();
            file = new File(cache, "site-loop-voice." + (Build.VERSION.SDK_INT >= 26 ? "m4a" : "3gp"));
            MediaRecorder mr = new MediaRecorder();
            mr.setAudioSource(MediaRecorder.AudioSource.MIC);
            if (Build.VERSION.SDK_INT >= 26) {
                mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            } else {
                mr.setOutputFormat(MediaRecorder.OutputFormat.THREE_GPP);
                mr.setAudioEncoder(MediaRecorder.AudioEncoder.AMR_NB);
            }
            mr.setOutputFile(file.getAbsolutePath());
            mr.prepare();
            mr.start();
            recorder = mr;
            startedAt = System.currentTimeMillis();
            call.resolve();
        } catch (Exception e) {
            file = null;
            call.reject("Could not start recording: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (recorder == null || file == null) {
            call.reject("Not recording");
            return;
        }
        try {
            recorder.stop();
        } catch (Exception e) {
            try {
                recorder.release();
            } catch (Exception ignored) {
                /* ignore */
            }
            recorder = null;
            file.delete();
            file = null;
            call.reject("Recording stopped with error: " + e.getMessage());
            return;
        }
        recorder.release();
        recorder = null;
        try {
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            try (java.io.FileInputStream in = new java.io.FileInputStream(file)) {
                while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            }
            byte[] bytes = bos.toByteArray();
            JSObject result = new JSObject();
            result.put("base64", Base64.getEncoder().encodeToString(bytes));
            result.put("mimeType", Build.VERSION.SDK_INT >= 26 ? "audio/mp4" : "audio/3gpp");
            result.put("durationMs", System.currentTimeMillis() - startedAt);
            result.put("bytes", bytes.length);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read recording: " + e.getMessage());
        } finally {
            if (file != null) file.delete();
            file = null;
        }
    }
}
