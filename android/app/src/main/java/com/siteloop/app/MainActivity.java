package com.siteloop.app;

import com.getcapacitor.BridgeActivity;
import com.siteloop.app.PdfOpenPlugin;
import com.siteloop.app.RecordPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerPlugin(PdfOpenPlugin.class);
        registerPlugin(RecordPlugin.class);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().getSettings().setTextZoom(100);
            this.bridge.getWebView().getSettings().setSupportZoom(true);
            this.bridge.getWebView().getSettings().setBuiltInZoomControls(true);
            this.bridge.getWebView().getSettings().setDisplayZoomControls(false);
        }
    }
}
