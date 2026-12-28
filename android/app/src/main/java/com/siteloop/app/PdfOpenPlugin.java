package com.siteloop.app;

import android.content.Intent;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Native PDF open: hands the generated PDF to the Android system via a
 * FileProvider URI + ACTION_VIEW so the user's PDF viewer opens it (and from
 * there Android's own print service). The file is the real generated PDF,
 * never a screenshot or a link.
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
        String authority = getContext().getPackageName() + ".fileprovider";
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(Uri.fromFile(file), "application/pdf");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("No PDF viewer available: " + e.getMessage());
        }
    }
}
