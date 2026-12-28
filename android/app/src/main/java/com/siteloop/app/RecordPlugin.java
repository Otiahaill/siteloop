package com.siteloop.app;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.media.MediaRecorder;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.Base64;

/**
 * Native audio recorder (Android MediaRecorder -> AAC/M4A or AMR/3GP).
 * Returns the recording as base64 so the app can upload it like any other evidence.
 * start() resolves with "permission" when the microphone permission had to be requested;
 * call start() again after the system dialog.
 */
@CapacitorPlugin(name = "Record")
public class RecordPlugin extends Plugin {
    private MediaRecorder recorder;
    private File file;
    private long startedAt;

    @PluginMethod
    public void start(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, 1001);
            JSObject needsPermission = new JSObject();
            needsPermission.put("needsPermission", true);
            call.resolve(needsPermission);
            return;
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
            result.put("mimeType", Build.VERSION.SDK_INT >= 26 ? "audio/mp4" : "audio/3gp");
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
