package com.siteloop.app;

import com.getcapacitor.BridgeActivity;
import com.siteloop.app.ContactPickerPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerPlugin(PdfOpenPlugin.class);
        registerPlugin(RecordPlugin.class);
        registerPlugin(ContactPickerPlugin.class);
    }
}
