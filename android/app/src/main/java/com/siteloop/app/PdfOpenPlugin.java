package com.siteloop.app;

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Opens a generated PDF (written by @capacitor/filesystem into the app cache)
 * in the user's preferred PDF viewer via ACTION_VIEW. Every Android PDF viewer
 * (Drive, Adobe, Mi PDF, ...) exposes Android's system print service, so
 * "Open PDF" is also the print workflow — the user taps Print in the viewer.
 */
@CapacitorPlugin(name = "PdfOpen")
public class PdfOpenPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        String path = call.getString("path", "");
        if (path == null || path.isEmpty()) {
            call.reject("No file path provided.");
            return;
        }
        File file = new File(path.replaceFirst("^file://", ""));
        if (!file.exists()) {
            call.reject("File not found: " + path);
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/pdf");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("No PDF viewer is installed to open this file. Install any PDF viewer (e.g. Google Drive) or use Share instead.");
        }
    }
}
