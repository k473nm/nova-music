package com.nova.music;

import android.Manifest;
import android.net.Uri;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.ContentObserver;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "AudioLibrary",
    permissions = {
        @Permission(alias = "audio", strings = {
            Manifest.permission.READ_MEDIA_AUDIO
        }),
        @Permission(alias = "legacyAudio", strings = {
            Manifest.permission.READ_EXTERNAL_STORAGE
        })
    }
)
public class AudioLibraryPlugin extends Plugin {
    private ContentObserver audioObserver;
    private final ExecutorService scanExecutor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void startWatching(PluginCall call) {
        if (audioObserver == null) {
            audioObserver = new ContentObserver(new Handler(Looper.getMainLooper())) {
                @Override
                public void onChange(boolean selfChange, Uri uri) {
                    JSObject payload = new JSObject();
                    payload.put("changed", true);
                    notifyListeners("audioLibraryChanged", payload);
                }
            };
            getContext().getContentResolver().registerContentObserver(
                MediaStore.Files.getContentUri("external"), true, audioObserver
            );
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (audioObserver != null) {
            getContext().getContentResolver().unregisterContentObserver(audioObserver);
            audioObserver = null;
        }
        scanExecutor.shutdownNow();
        super.handleOnDestroy();
    }
    @PluginMethod
    public void listAudio(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            if (getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissionForAlias("audio", call, "audioPermissionCallback");
                return;
            }
        } else if (getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("legacyAudio", call, "audioPermissionCallback");
            return;
        }
        scan(call);
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("برای نمایش موسیقی‌ها باید اجازهٔ دسترسی به فایل‌های صوتی را بدهی.");
            return;
        }
        if (Build.VERSION.SDK_INT < 33 && getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            call.reject("اجازهٔ دسترسی به فایل‌های صوتی داده نشد.");
            return;
        }
        scan(call);
    }

    private void scan(PluginCall call) {
        try {
            scanExecutor.execute(() -> performScan(call));
        } catch (Exception error) {
            call.reject("شروع اسکن کتابخانهٔ صوتی ممکن نشد.", error);
        }
    }

    private void performScan(PluginCall call) {
        JSArray result = new JSArray();
        // Query the shared-files index rather than only the Audio collection.
        // This also finds audio stored in Downloads and app-created media folders
        // when Android has indexed those files in MediaStore.
        String[] projection = {
            MediaStore.Files.FileColumns._ID,
            MediaStore.Files.FileColumns.DISPLAY_NAME,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Files.FileColumns.MIME_TYPE,
            MediaStore.Files.FileColumns.SIZE,
            MediaStore.Files.FileColumns.DATE_MODIFIED
        };
        String selection = MediaStore.Files.FileColumns.MEDIA_TYPE + " = ?";
        String[] selectionArgs = {
            String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO)
        };
        String sort = MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC";
        Uri collection = MediaStore.Files.getContentUri("external");
        try (Cursor cursor = getContext().getContentResolver().query(
            collection, projection, selection, selectionArgs, sort
        )) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
                int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MIME_TYPE);
                int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.SIZE);
                int modifiedCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DATE_MODIFIED);
                while (cursor.moveToNext()) {
                    long id = cursor.getLong(idCol);
                    Uri contentUri = ContentUris.withAppendedId(collection, id);
                    String name = cursor.getString(nameCol);
                    String safeName = name == null ? ("audio-" + id) : name;
                    long fileSize = cursor.getLong(sizeCol);
                    long modified = cursor.getLong(modifiedCol);
                    File target = new File(getContext().getCacheDir(),
                        "nova-audio-" + id + "-" + fileSize + "-" + modified + "-" +
                        safeName.replaceAll("[/\\\\:*?\"<>|]", "_"));
                    if (!target.exists()) {
                        File temporary = new File(target.getAbsolutePath() + ".part");
                        try (InputStream input = getContext().getContentResolver().openInputStream(contentUri);
                             FileOutputStream output = new FileOutputStream(temporary)) {
                            if (input == null) continue;
                            byte[] buffer = new byte[64 * 1024];
                            int read;
                            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
                            output.flush();
                        } catch (Exception copyError) {
                            temporary.delete();
                            continue;
                        }
                        if (!temporary.renameTo(target)) {
                            temporary.delete();
                            continue;
                        }
                    }
                    JSObject item = new JSObject();
                    item.put("id", String.valueOf(id));
                    item.put("name", safeName);
                    item.put("title", cursor.getString(titleCol));
                    item.put("artist", cursor.getString(artistCol));
                    item.put("album", cursor.getString(albumCol));
                    item.put("duration", cursor.getLong(durationCol));
                    item.put("mimeType", cursor.getString(mimeCol));
                    item.put("path", target.getAbsolutePath());
                    result.put(item);
                }
            }
            JSObject response = new JSObject();
            response.put("tracks", result);
            getActivity().runOnUiThread(() -> call.resolve(response));
        } catch (Exception error) {
            getActivity().runOnUiThread(() -> call.reject("خواندن کتابخانهٔ صوتی گوشی ناموفق بود.", error));
        }
    }
}