package com.siteloop.app;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.LayoutResultCallback;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.print.WriteResultCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Native PDF print: launches Android's system print dialog (PrintManager) and
 * hands the generated PDF to it as the print job. The file is copied to the
 * print document descriptor as-is, so the PDF keeps its vector text and
 * quality. No viewer app, no screenshot, no re-rendering.
 */
@CapacitorPlugin(name = "PdfOpen")
public class PdfOpenPlugin extends Plugin {

    @PluginMethod
    public void print(PluginCall call) {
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
        PrintManager printManager = (PrintManager) getContext().getSystemService(Context.PRINT_SERVICE);
        if (printManager == null) {
            call.reject("Printing is unavailable on this device.");
            return;
        }
        printManager.print("Site Loop PDF", new PdfPrintAdapter(file), null);
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    private class PdfPrintAdapter extends PrintDocumentAdapter {
        private final File file;

        PdfPrintAdapter(File file) {
            this.file = file;
        }

        @Override
        public void onStart() {}

        @Override
        public void onLayout(
                PrintAttributes oldAttributes,
                PrintAttributes newAttributes,
                CancellationSignal cancellation,
                LayoutResultCallback callback,
                Bundle extras) {
            callback.onLayoutFinished(null, true);
        }

        @Override
        public void onWrite(
                PageRange[] pages,
                ParcelFileDescriptor destination,
                CancellationSignal cancellation,
                WriteResultCallback callback) {
            try (InputStream in = new FileInputStream(file);
                 OutputStream out = new FileOutputStream(destination.getFileDescriptor())) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) > 0) {
                    out.write(buffer, 0, read);
                }
                callback.onWriteFinished(pages);
            } catch (Exception e) {
                callback.onWriteFailed(e.getMessage());
            }
        }

        @Override
        public void onFinish() {}
    }
}
