package com.siteloop.app;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens the system Android contact picker (ACTION_PICK) and returns the chosen
 * contact's name, phones, emails and address. Uses the system picker — no
 * third-party plugin dependency — and reads the contact with READ_CONTACTS.
 */
@CapacitorPlugin(name = "ContactPicker")
public class ContactPickerPlugin extends Plugin {
    private static final int REQ_CONTACT = 2002;
    private PluginCall pending;
    private Activity activity;

    @Override
    public void load() {
        super.load();
        this.activity = getActivity();
    }

    @PluginMethod
    public void pick(PluginCall call) {
        this.pending = call;
        this.activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CONTENT_URI);
        try {
            activity.startActivityForResult(intent, REQ_CONTACT);
        } catch (Exception e) {
            this.pending = null;
            call.reject("Could not open contacts: " + e.getMessage());
        }
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_CONTACT) return;
        PluginCall call = pending;
        if (call == null) return;
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject()); // cancelled
            return;
        }
        Uri contactUri = data.getData();
        try {
            long id = Long.parseLong(contactUri.getLastPathSegment());
            JSObject contact = new JSObject();

            String name = "";
            try (Cursor c = getContext().getContentResolver().query(
                    ContactsContract.Contacts.CONTENT_URI,
                    new String[] { ContactsContract.Contacts.DISPLAY_NAME },
                    ContactsContract.Contacts._ID + "=?",
                    new String[] { String.valueOf(id) },
                    null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
            }
            contact.put("name", name);

            java.util.List<String> phones = new java.util.ArrayList<>();
            try (Cursor c = getContext().getContentResolver().query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[] { ContactsContract.CommonDataKinds.Phone.NUMBER },
                    ContactsContract.CommonDataKinds.Phone.CONTACT_ID + "=?",
                    new String[] { String.valueOf(id) },
                    null)) {
                if (c != null) while (c.moveToNext()) if (c.getString(0) != null) phones.add(c.getString(0));
            }
            contact.put("phones", phones.toArray(new String[0]));

            java.util.List<String> emails = new java.util.ArrayList<>();
            try (Cursor c = getContext().getContentResolver().query(
                    ContactsContract.CommonDataKinds.Email.CONTENT_URI,
                    new String[] { ContactsContract.CommonDataKinds.Email.ADDRESS },
                    ContactsContract.CommonDataKinds.Email.CONTACT_ID + "=?",
                    new String[] { String.valueOf(id) },
                    null)) {
                if (c != null) while (c.moveToNext()) if (c.getString(0) != null) emails.add(c.getString(0));
            }
            contact.put("emails", emails.toArray(new String[0]));

            String address = "";
            try (Cursor c = getContext().getContentResolver().query(
                    ContactsContract.CommonDataKinds.StructuredPostalAddress.CONTENT_URI,
                    new String[] {
                        ContactsContract.CommonDataKinds.StructuredPostalAddress.Street,
                        ContactsContract.CommonDataKinds.StructuredPostalAddress.City,
                        ContactsContract.CommonDataKinds.StructuredPostalAddress.Postcode,
                        ContactsContract.CommonDataKinds.StructuredPostalAddress.Country
                    },
                    ContactsContract.CommonDataKinds.StructuredPostalAddress.CONTACT_ID + "=?",
                    new String[] { String.valueOf(id) },
                    null)) {
                if (c != null && c.moveToFirst()) {
                    StringBuilder sb = new StringBuilder();
                    String[] cols = { c.getString(0), c.getString(1), c.getString(2), c.getString(3) };
                    for (String part : cols) if (part != null && !part.isEmpty()) {
                        if (sb.length() > 0) sb.append(", ");
                        sb.append(part);
                    }
                    address = sb.toString();
                }
            }
            contact.put("address", address);

            JSObject result = new JSObject();
            result.put("contact", contact);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read contact: " + e.getMessage());
        }
    }
}