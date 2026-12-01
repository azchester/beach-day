package com.snapdly.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.UUID;

@CapacitorPlugin(name = "SnapdlyDrawingExport")
public class SnapdlyDrawingExport extends Plugin {
    private PluginCall pickerCall;
    private long deadline;
    private Uri destination;
    private String token;

    @Override
    public void load() {
        // Older releases staged plaintext here before opening the picker.
        new File(getContext().getCacheDir(), "crayon-export.png").delete();
    }

    @PluginMethod
    public synchronized void pick(PluginCall call) {
        String name = call.getString("name");
        int validFor = call.getInt("validFor", 0);
        if (pickerCall != null || validFor <= 0 || validFor > 900_000 || name == null ||
            !name.matches("snapdly-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.png")) {
            call.reject("The drawing picker is unavailable.");
            return;
        }
        destination = null;
        token = null;
        deadline = SystemClock.elapsedRealtime() + validFor;
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/png")
            .putExtra(Intent.EXTRA_TITLE, name);
        try {
            pickerCall = call;
            startActivityForResult(call, picker, "chooseDestination");
        } catch (RuntimeException error) {
            pickerCall = null;
            call.reject("The drawing picker is unavailable.");
        }
    }

    @ActivityCallback
    private synchronized void chooseDestination(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (call != pickerCall) {
            call.reject("Reopen the drawing to save it.");
            return;
        }
        pickerCall = null;
        Uri selected = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || selected == null) {
            call.resolve();
        } else if (SystemClock.elapsedRealtime() >= deadline) {
            call.reject("Unlock caregiver access to save this drawing.");
        } else {
            destination = selected;
            token = UUID.randomUUID().toString();
            call.resolve(new JSObject().put("token", token));
        }
    }

    @PluginMethod
    public synchronized void save(PluginCall call) {
        if (token == null || !token.equals(call.getString("token")) || SystemClock.elapsedRealtime() >= deadline) {
            call.reject("Unlock caregiver access to save this drawing.");
            return;
        }
        final long expires = deadline;
        final Uri selected = destination;
        destination = null;
        token = null;
        String png = call.getString("png");
        if (png == null || !png.startsWith("iVBORw0KGgo")) {
            call.reject("The drawing is not a valid PNG.");
            return;
        }
        execute(() -> {
            byte[] bytes = null;
            try {
                bytes = Base64.decode(png, Base64.NO_WRAP);
                if (SystemClock.elapsedRealtime() >= expires) throw new IOException("Authorization expired");
                try (OutputStream file = getContext().getContentResolver().openOutputStream(selected, "wt")) {
                    if (file == null || SystemClock.elapsedRealtime() >= expires) throw new IOException("Destination unavailable");
                    file.write(bytes);
                }
                call.resolve(new JSObject().put("saved", true));
            } catch (IOException | IllegalArgumentException | SecurityException error) {
                call.reject("The drawing could not be exported.");
            } finally {
                if (bytes != null) Arrays.fill(bytes, (byte) 0);
            }
        });
    }
}
