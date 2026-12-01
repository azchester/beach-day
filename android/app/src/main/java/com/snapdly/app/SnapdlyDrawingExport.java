package com.snapdly.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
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
import java.nio.file.Files;

@CapacitorPlugin(name = "SnapdlyDrawingExport")
public class SnapdlyDrawingExport extends Plugin {
    private boolean cleanOnFirstStart = true;

    private File exportCache() {
        return new File(getContext().getCacheDir(), "crayon-export.png");
    }

    @Override
    protected void restoreState(Bundle state) {
        // Capacitor restored a pending document picker. Its callback still needs the file.
        cleanOnFirstStart = false;
    }

    @Override
    protected void handleOnStart() {
        if (cleanOnFirstStart) {
            exportCache().delete();
            cleanOnFirstStart = false;
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String png = call.getString("png");
        if (name == null || !name.matches("snapdly-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.png") ||
            png == null || !png.startsWith("iVBORw0KGgo")) {
            call.reject("The drawing is not a valid PNG.");
            return;
        }
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/png")
            .putExtra(Intent.EXTRA_TITLE, name);
        File cache = exportCache();
        try {
            Files.write(cache.toPath(), Base64.decode(png, Base64.NO_WRAP));
            // Capacitor parcels active picker options during Android activity recreation.
            call.getData().remove("png");
            startActivityForResult(call, picker, "saveDrawing");
        } catch (IOException | RuntimeException error) {
            cache.delete();
            call.reject("The drawing could not be prepared for export.");
        }
    }

    @ActivityCallback
    private void saveDrawing(PluginCall call, ActivityResult result) {
        File cache = exportCache();
        if (call == null) {
            cache.delete();
            return;
        }
        Uri destination = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || destination == null) {
            cache.delete();
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        execute(() -> {
            ContentResolver files = getContext().getContentResolver();
            try {
                try (OutputStream file = files.openOutputStream(destination, "wt")) {
                    if (file == null) throw new IOException("No output stream was returned");
                    Files.copy(cache.toPath(), file);
                }
                call.resolve(new JSObject().put("saved", true));
            } catch (IOException | IllegalArgumentException | SecurityException error) {
                try {
                    DocumentsContract.deleteDocument(files, destination);
                } catch (Exception ignored) {}
                call.reject("The drawing could not be exported.");
            } finally {
                cache.delete();
            }
        });
    }
}
