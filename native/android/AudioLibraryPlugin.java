package com.nova.music;

import android.Manifest;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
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

@CapacitorPlugin(
    name = "AudioLibrary",
    permissions = {
        @Permission(alias = "audio", strings = {
            Manifest.permission.READ_MEDIA_AUDIO,
            Manifest.permission.READ_EXTERNAL_STORAGE
        })
    }
)
public class AudioLibraryPlugin extends Plugin {
    @PluginMethod
    public void listAudio(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            if (getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissionForAlias("audio", call, "audioPermissionCallback");
                return;
            }
        } else if (getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("audio", call, "audioPermissionCallback");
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
        JSArray result = new JSArray();
        String[] projection = {
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.MIME_TYPE
        };
        String selection = MediaStore.Audio.Media.IS_MUSIC + " != 0";
        String sort = MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC";
        try (Cursor cursor = getContext().getContentResolver().query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, projection, selection, null, sort
        )) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
                int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE);
                while (cursor.moveToNext()) {
                    long id = cursor.getLong(idCol);
                    Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
                    String name = cursor.getString(nameCol);
                    String safeName = name == null ? ("audio-" + id) : name;
                    File target = new File(getContext().getCacheDir(), "nova-audio-" + id + "-" + safeName.replaceAll("[^a-zA-Z0-9._-]", "_"));
                    if (!target.exists()) {
                        try (InputStream input = getContext().getContentResolver().openInputStream(contentUri);
                             FileOutputStream output = new FileOutputStream(target)) {
                            if (input != null) {
                                byte[] buffer = new byte[64 * 1024];
                                int read;
                                while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
                            }
                        } catch (Exception copyError) {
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
            call.resolve(response);
        } catch (Exception error) {
            call.reject("خواندن کتابخانهٔ صوتی گوشی ناموفق بود.", error);
        }
    }
}