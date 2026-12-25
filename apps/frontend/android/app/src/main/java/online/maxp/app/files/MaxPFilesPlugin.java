package online.maxp.app.files;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** حفظ الملفات والطباعة: الـ WebView لا يدعمهما من نفسه (انظر src/utils/nativeFiles.ts) */
@CapacitorPlugin(name = "MaxPFiles")
public class MaxPFilesPlugin extends Plugin {

    /** مرجع قوي حتى لا تُحذف الصفحة من الذاكرة قبل أن تنتهي الطباعة */
    private WebView printView;

    @PluginMethod
    public void saveFile(PluginCall call) {
        String base64 = call.getString("base64");
        if (base64 == null) {
            call.reject("base64 is required");
            return;
        }
        String name = call.getString("name", "MaxP").replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
        String mimeType = call.getString("mimeType", "application/octet-stream").split(";")[0].trim();

        try {
            boolean inDownloads = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            Uri uri = inDownloads ? writeToDownloads(name, mimeType, bytes) : writeToAppFolder(name, bytes);
            openFile(uri, mimeType);

            JSObject ret = new JSObject();
            ret.put("inDownloads", inDownloads);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("تعذر حفظ الملف: " + e.getMessage());
        }
    }

    @PluginMethod
    public void printPage(PluginCall call) {
        String name = call.getString("name", "MaxP");
        getActivity().runOnUiThread(() -> print(getBridge().getWebView(), name, call));
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        String name = call.getString("name", "MaxP");
        String html = call.getString("html", "");
        getActivity().runOnUiThread(() -> {
            printView = new WebView(getActivity());
            printView.setWebViewClient(new WebViewClient() {
                private boolean started = false;

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (started) return;
                    started = true;
                    print(view, name, call);
                }
            });
            printView.loadDataWithBaseURL("https://maxp.online/", html, "text/html", "utf-8", null);
        });
    }

    private void print(WebView view, String name, PluginCall call) {
        try {
            PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            manager.print(name, view.createPrintDocumentAdapter(name), null);
            call.resolve();
        } catch (Exception e) {
            call.reject("تعذرت الطباعة: " + e.getMessage());
        }
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
    private Uri writeToDownloads(String name, String mimeType, byte[] bytes) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Downloads is not available");
        try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) throw new IOException("Downloads is not writable");
            out.write(bytes);
        }
        return uri;
    }

    private Uri writeToAppFolder(String name, byte[] bytes) throws IOException {
        File file = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), name);
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }

    private void openFile(Uri uri, String mimeType) {
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, mimeType);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            // لا يوجد تطبيق يفتح هذا النوع: الملف محفوظ على أي حال
        }
    }
}
