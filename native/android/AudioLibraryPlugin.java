package com.nova.music;

import android.Manifest;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.database.ContentObserver;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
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
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "legacyAudio", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class AudioLibraryPlugin extends Plugin {
    private ContentObserver audioObserver;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();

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
        ioExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void listAudio(PluginCall call) {
        if (!hasAudioPermission()) {
            requestPermissionForAlias(Build.VERSION.SDK_INT >= 33 ? "audio" : "legacyAudio",
                call, "audioPermissionCallback");
            return;
        }
        ioExecutor.execute(() -> queryAudio(call));
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        if (!hasAudioPermission()) {
            call.reject("برای نمایش موسیقی‌ها باید اجازهٔ دسترسی به فایل‌های صوتی را بدهی.");
            return;
        }
        ioExecutor.execute(() -> queryAudio(call));
    }

    @PluginMethod
    public void copyAudio(PluginCall call) {
        if (!hasAudioPermission()) {
            call.reject("اجازهٔ دسترسی به فایل‌های صوتی داده نشده است.");
            return;
        }
        String id = call.getString("id");
        if (id == null || id.trim().isEmpty()) {
            call.reject("شناسهٔ فایل صوتی معتبر نیست.");
            return;
        }
        ioExecutor.execute(() -> copyAudioFile(call, id));
    }

    private boolean hasAudioPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            return getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        }
        return getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
            == PackageManager.PERMISSION_GRANTED;
    }

    private void queryAudio(PluginCall call) {
        JSArray tracks = new JSArray();
        Uri collection = MediaStore.Files.getContentUri("external");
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
        String[] args = { String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO) };

        try (Cursor cursor = getContext().getContentResolver().query(
            collection, projection, selection, args,
            MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC"
        )) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID);
                int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DISPLAY_NAME);
                int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MIME_TYPE);
                int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.SIZE);
                int modifiedCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DATE_MODIFIED);

                while (cursor.moveToNext()) {
                    JSObject item = new JSObject();
                    item.put("id", cursor.getString(idCol));
                    item.put("name", cursor.getString(nameCol));
                    item.put("title", cursor.getString(titleCol));
                    item.put("artist", cursor.getString(artistCol));
                    item.put("album", cursor.getString(albumCol));
                    item.put("duration", cursor.getLong(durationCol));
                    item.put("mimeType", cursor.getString(mimeCol));
                    item.put("size", cursor.getLong(sizeCol));
                    item.put("modified", cursor.getLong(modifiedCol));
                    tracks.put(item);
                }
            }
            JSObject response = new JSObject();
            response.put("tracks", tracks);
            resolveOnMainThread(call, response);
        } catch (Exception error) {
            rejectOnMainThread(call, "خواندن فهرست موسیقی‌های گوشی ناموفق بود.", error);
        }
    }

    private void copyAudioFile(PluginCall call, String id) {
        Uri collection = MediaStore.Files.getContentUri("external");
        String[] projection = {
            MediaStore.Files.FileColumns._ID,
            MediaStore.Files.FileColumns.DISPLAY_NAME,
            MediaStore.Files.FileColumns.SIZE,
            MediaStore.Files.FileColumns.DATE_MODIFIED
        };
        String selection = MediaStore.Files.FileColumns._ID + " = ? AND "
            + MediaStore.Files.FileColumns.MEDIA_TYPE + " = ?";
        String[] args = { id, String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO) };

        try (Cursor cursor = getContext().getContentResolver().query(
            collection, projection, selection, args, null
        )) {
            if (cursor == null || !cursor.moveToFirst()) {
                rejectOnMainThread(call, "فایل صوتی دیگر در دسترس نیست.", null);
                return;
            }

            long mediaId = cursor.getLong(0);
            String name = cursor.getString(1);
            long size = cursor.getLong(2);
            long modified = cursor.getLong(3);
            String safeName = name == null ? "audio-" + mediaId : name;
            File target = new File(getContext().getCacheDir(),
                "nova-audio-" + mediaId + "-" + size + "-" + modified + "-"
                    + safeName.replaceAll("[/\\\\:*?\"<>|]", "_"));

            if (!target.exists()) {
                Uri contentUri = ContentUris.withAppendedId(collection, mediaId);
                File temporary = new File(target.getAbsolutePath() + ".part");
                try (InputStream input = getContext().getContentResolver().openInputStream(contentUri);
                     FileOutputStream output = new FileOutputStream(temporary)) {
                    if (input == null) throw new IllegalStateException("Audio stream unavailable");
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
                    output.flush();
                }
                if (!temporary.renameTo(target)) {
                    temporary.delete();
                    throw new IllegalStateException("Unable to finalize cached audio");
                }
            }

            JSObject result = new JSObject();
            result.put("id", id);
            result.put("name", safeName);
            result.put("path", target.getAbsolutePath());
            resolveOnMainThread(call, result);
        } catch (Exception error) {
            rejectOnMainThread(call, "کپی فایل صوتی ناموفق بود.", error);
        }
    }

    private void resolveOnMainThread(PluginCall call, JSObject value) {
        getActivity().runOnUiThread(() -> call.resolve(value));
    }

    private void rejectOnMainThread(PluginCall call, String message, Exception error) {
        getActivity().runOnUiThread(() -> {
            if (error == null) call.reject(message);
            else call.reject(message, error);
        });
    }
}
