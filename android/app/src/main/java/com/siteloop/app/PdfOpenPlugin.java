package com.siteloop.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.pdf.PdfDocument;
import android.graphics.pdf.PdfRenderer;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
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
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * Native PDF print: launches Android's system print dialog (PrintManager) with
 * the generated PDF as the print job. Pages are re-rendered at print resolution
 * into a print-ready PDF via PdfRenderer -> PdfDocument. No viewer app, no
 * screenshot, no links.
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
                boolean forcedPrintables,
                PrintAttributes oldAttributes,
                PrintAttributes newAttributes,
                LayoutResultCallback callback,
                Bundle extras) {
            try {
                int pages = countPages();
                if (pages <= 0) {
                    callback.onLayoutFailed("No pages");
                    return;
                }
                callback.onLayoutFinished(null, true);
            } catch (Exception e) {
                callback.onLayoutFailed(e.getMessage());
            }
        }

        @Override
        public void onWrite(
                PageRange[] pages,
                PrintAttributes attributes,
                WriteResultCallback callback,
                Bundle extras) {
            ParcelFileDescriptor input = null;
            ParcelFileDescriptor output = null;
            PdfRenderer renderer = null;
            PdfDocument document = null;
            try {
                input = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
                renderer = new PdfRenderer(input);
                File tmp = File.createTempFile("siteloop-print-", ".pdf", getContext().getCacheDir());
                output = ParcelFileDescriptor.open(
                        tmp, ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE);
                document = new PdfDocument();

                int total = renderer.getPageCount();
                float dpi = 200f;
                int[] wanted = resolvePages(pages, total);
                for (int index : wanted) {
                    if (index < 0 || index >= total) continue;
                    PdfRenderer.Page source = renderer.openPage(index);
                    PdfDocument.Page target =
                            document.newPage(new PageSize(source.getWidth(), source.getHeight()));
                    int width = Math.max(1, Math.round(source.getWidth() * dpi / 72f));
                    int height = Math.max(1, Math.round(source.getHeight() * dpi / 72f));
                    Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                    source.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT);
                    Canvas canvas = target.getCanvas();
                    canvas.drawBitmap(bitmap, 0, 0, null);
                    target.finish();
                    source.close();
                    bitmap.recycle();
                }
                document.writeTo(output.getFileDescriptor());
                document.close();
                document = null;
                callback.onWriteFinished(pages);
            } catch (Exception e) {
                if (document != null) {
                    try { document.close(); } catch (Exception ignored) {}
                }
                callback.onWriteFailed(e.getMessage());
            } finally {
                if (renderer != null) { try { renderer.close(); } catch (Exception ignored) {} }
                if (input != null) { try { input.close(); } catch (Exception ignored) {} }
                if (output != null) { try { output.close(); } catch (Exception ignored) {} }
            }
        }

        @Override
        public void onFinish() {}

        private int countPages() throws IOException {
            ParcelFileDescriptor pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
            try (PdfRenderer renderer = new PdfRenderer(pfd)) {
                return renderer.getPageCount();
            }
        }

        private int[] resolvePages(PageRange[] pages, int total) {
            List<Integer> selected = new ArrayList<>();
            if (pages == null || pages.length == 0) {
                for (int i = 0; i < total; i++) selected.add(i);
                return toArray(selected);
            }
            for (PageRange range : pages) {
                if (range.getStart() == PageRange.ALL_PAGES) {
                    for (int i = 0; i < total; i++) selected.add(i);
                    break;
                }
                for (int i = range.getStart(); i <= range.getEnd() && i < total; i++) selected.add(i);
            }
            return toArray(selected);
        }

        private int[] toArray(List<Integer> values) {
            int[] arr = new int[values.size()];
            for (int i = 0; i < arr.length; i++) arr[i] = values.get(i);
            return arr;
        }
    }
}
