package com.nova.music;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.database.ContentObserver;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.MediaMetadataRetriever;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "AudioLibrary",
    permissions = {
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "legacyAudio", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class AudioLibraryPlugin extends Plugin {
    // Songs are copied here only when played; the oldest are removed above this size
    private static final long CACHE_LIMIT = 700L * 1024 * 1024;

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

    // Cover picture of a song: the system thumbnail first, then the picture inside the file
    @PluginMethod
    public void thumbnail(PluginCall call) {
        if (!hasAudioPermission()) {
            call.reject("اجازهٔ دسترسی به فایل‌های صوتی داده نشده است.");
            return;
        }
        String id = call.getString("id");
        if (id == null || id.trim().isEmpty()) {
            call.reject("شناسهٔ فایل صوتی معتبر نیست.");
            return;
        }
        int size = call.getInt("size", 256);
        ioExecutor.execute(() -> loadThumbnail(call, id, size));
    }

    /* ---------- Notification and lock-screen controls ---------- */

    // Android 13 and newer ask before showing notifications
    @PluginMethod
    public void mediaPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsCallback");
    }

    @PermissionCallback
    private void notificationsCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(result);
    }

    @PluginMethod
    public void mediaUpdate(PluginCall call) {
        JSObject data = call.getData();
        Context app = getContext().getApplicationContext();
        NovaMedia.plugin = this;
        NovaMedia.init(app);

        NovaMedia.title = data.optString("title", "");
        NovaMedia.artist = data.optString("artist", "");
        NovaMedia.album = data.optString("album", "");
        NovaMedia.playing = data.optBoolean("playing", false);
        NovaMedia.position = data.optLong("position", 0);
        NovaMedia.duration = data.optLong("duration", 0);
        NovaMedia.speed = (float) data.optDouble("speed", 1.0);

        // The cover is only sent when the song changes; other updates keep the last one
        if (data.has("artwork")) {
            NovaMedia.artwork = decodePicture(data.optString("artwork", ""));
        }

        NovaMedia.publish(app);
        call.resolve();
    }

    @PluginMethod
    public void mediaStop(PluginCall call) {
        NovaMedia.clear(getContext().getApplicationContext());
        call.resolve();
    }

    void emitMedia(JSObject payload) {
        notifyListeners("mediaAction", payload);
    }

    private static Bitmap decodePicture(String dataUrl) {
        if (dataUrl == null || dataUrl.isEmpty()) return null;
        try {
            int comma = dataUrl.indexOf(',');
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception ignored) {
            return null;
        }
    }

    /* ---------- Library ---------- */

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
            MediaStore.Files.FileColumns.DATE_MODIFIED,
            MediaStore.Files.FileColumns.DATE_ADDED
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
                int addedCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.DATE_ADDED);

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
                    item.put("added", cursor.getLong(addedCol));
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

    private void loadThumbnail(PluginCall call, String id, int size) {
        JSObject result = new JSObject();
        result.put("id", id);
        result.put("data", "");
        Bitmap bitmap = null;

        try {
            Uri uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Long.parseLong(id));

            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    bitmap = getContext().getContentResolver().loadThumbnail(uri, new Size(size, size), null);
                } catch (Exception ignored) {
                    // no system thumbnail; try the picture inside the file
                }
            }

            if (bitmap == null) {
                MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                try {
                    retriever.setDataSource(getContext(), uri);
                    byte[] picture = retriever.getEmbeddedPicture();
                    if (picture != null) {
                        bitmap = BitmapFactory.decodeByteArray(picture, 0, picture.length);
                    }
                } finally {
                    retriever.release();
                }
            }

            if (bitmap != null) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out);
                result.put("data", "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            }
        } catch (Exception ignored) {
            // the song simply has no cover
        }
        resolveOnMainThread(call, result);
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

            // Mark as just used, then keep the cache under its size limit
            target.setLastModified(System.currentTimeMillis());
            trimCache(target);

            JSObject result = new JSObject();
            result.put("id", id);
            result.put("name", safeName);
            result.put("path", target.getAbsolutePath());
            resolveOnMainThread(call, result);
        } catch (Exception error) {
            rejectOnMainThread(call, "کپی فایل صوتی ناموفق بود.", error);
        }
    }

    private void trimCache(File keep) {
        File[] files = getContext().getCacheDir().listFiles((dir, fileName) ->
            fileName.startsWith("nova-audio-") && !fileName.endsWith(".part"));
        if (files == null) return;

        long total = 0;
        for (File file : files) total += file.length();
        if (total <= CACHE_LIMIT) return;

        Arrays.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        for (File file : files) {
            if (total <= CACHE_LIMIT) break;
            if (file.equals(keep)) continue;
            total -= file.length();
            file.delete();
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

    /* ---------- Foreground service: keeps playback alive with the screen off ---------- */

    public static class MediaService extends Service {
        private PowerManager.WakeLock wakeLock;

        @Override
        public IBinder onBind(Intent intent) {
            return null;
        }

        @Override
        public void onCreate() {
            super.onCreate();
            NovaMedia.serviceRunning = true;
        }

        @Override
        public int onStartCommand(Intent intent, int flags, int startId) {
            if (intent != null && intent.getBooleanExtra("stop", false)) {
                releaseWakeLock();
                stopForeground(true);
                stopSelf();
                return START_NOT_STICKY;
            }

            Notification notification = NovaMedia.buildNotification(this);
            if (NovaMedia.playing) {
                if (Build.VERSION.SDK_INT >= 29) {
                    startForeground(NovaMedia.NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NovaMedia.NOTIFICATION_ID, notification);
                }
                acquireWakeLock();
            } else {
                // Paused: the notification stays but can be swiped away
                stopForeground(false);
                releaseWakeLock();
            }
            return START_NOT_STICKY;
        }

        private void acquireWakeLock() {
            try {
                if (wakeLock == null) {
                    PowerManager manager = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    wakeLock = manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nova:playback");
                    wakeLock.setReferenceCounted(false);
                }
                if (!wakeLock.isHeld()) wakeLock.acquire(6L * 60 * 60 * 1000);
            } catch (Exception ignored) {
                // the permission is optional; playback still works
            }
        }

        private void releaseWakeLock() {
            try {
                if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            } catch (Exception ignored) {
                // already released
            }
        }

        @Override
        public void onDestroy() {
            releaseWakeLock();
            NovaMedia.serviceRunning = false;
            super.onDestroy();
        }
    }
}

/* The state of the current song, the media session and the notification */
final class NovaMedia {
    static final int NOTIFICATION_ID = 4107;
    static final String CHANNEL_ID = "nova_playback";
    static final String ACTION_PREVIOUS = "com.nova.music.action.PREVIOUS";
    static final String ACTION_PLAY = "com.nova.music.action.PLAY";
    static final String ACTION_PAUSE = "com.nova.music.action.PAUSE";
    static final String ACTION_NEXT = "com.nova.music.action.NEXT";

    static AudioLibraryPlugin plugin;
    static MediaSession session;
    static boolean serviceRunning;
    static String title = "";
    static String artist = "";
    static String album = "";
    static Bitmap artwork;
    static boolean playing;
    static long position;
    static long duration;
    static float speed = 1f;

    private static boolean receiverRegistered;

    private static final BroadcastReceiver RECEIVER = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();
            if (ACTION_PREVIOUS.equals(action)) dispatch("previous", 0);
            else if (ACTION_NEXT.equals(action)) dispatch("next", 0);
            else if (ACTION_PLAY.equals(action)) dispatch("play", 0);
            else if (ACTION_PAUSE.equals(action)) dispatch("pause", 0);
        }
    };

    static void dispatch(String action, long seekPosition) {
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action);
        payload.put("position", seekPosition);
        plugin.emitMedia(payload);
    }

    static synchronized void init(Context app) {
        if (session == null) {
            session = new MediaSession(app, "NOVA");
            session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
            session.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { dispatch("play", 0); }
                @Override public void onPause() { dispatch("pause", 0); }
                @Override public void onSkipToNext() { dispatch("next", 0); }
                @Override public void onSkipToPrevious() { dispatch("previous", 0); }
                @Override public void onSeekTo(long pos) { dispatch("seek", pos); }
                @Override public void onStop() { dispatch("stop", 0); }
            });
            session.setActive(true);
        }
        if (!receiverRegistered) {
            IntentFilter filter = new IntentFilter();
            filter.addAction(ACTION_PREVIOUS);
            filter.addAction(ACTION_PLAY);
            filter.addAction(ACTION_PAUSE);
            filter.addAction(ACTION_NEXT);
            if (Build.VERSION.SDK_INT >= 33) {
                app.registerReceiver(RECEIVER, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                app.registerReceiver(RECEIVER, filter);
            }
            receiverRegistered = true;
        }
    }

    private static PendingIntent button(Context ctx, String action, int code) {
        Intent intent = new Intent(action).setPackage(ctx.getPackageName());
        return PendingIntent.getBroadcast(ctx, code, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void applyState() {
        if (session == null) return;
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration);
        if (artwork != null) metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
        session.setMetadata(metadata.build());

        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, position, playing ? speed : 0f)
            .build());
    }

    static Notification buildNotification(Context ctx) {
        NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "پخش موسیقی", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(ctx, CHANNEL_ID)
            : new Notification.Builder(ctx);

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent openIntent = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        builder.setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(openIntent)
            .setOngoing(playing)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(Notification.VISIBILITY_PUBLIC);
        if (!album.isEmpty()) builder.setSubText(album);
        if (artwork != null) builder.setLargeIcon(artwork);

        builder.addAction(android.R.drawable.ic_media_previous, "قبلی", button(ctx, ACTION_PREVIOUS, 1));
        builder.addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
            playing ? "توقف" : "پخش", button(ctx, playing ? ACTION_PAUSE : ACTION_PLAY, 2));
        builder.addAction(android.R.drawable.ic_media_next, "بعدی", button(ctx, ACTION_NEXT, 3));

        builder.setStyle(new Notification.MediaStyle()
            .setMediaSession(session.getSessionToken())
            .setShowActionsInCompactView(0, 1, 2));
        return builder.build();
    }

    // Updates the session and the notification; starts the service the first time a song plays
    static void publish(Context app) {
        applyState();
        if (!serviceRunning && playing) {
            try {
                ContextCompat.startForegroundService(app, new Intent(app, AudioLibraryPlugin.MediaService.class));
                return;
            } catch (Exception ignored) {
                // not allowed right now; the plain notification below still works
            }
        }
        NotificationManager manager = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        manager.notify(NOTIFICATION_ID, buildNotification(app));
        if (serviceRunning) {
            try {
                app.startService(new Intent(app, AudioLibraryPlugin.MediaService.class));
            } catch (Exception ignored) {
                // the service reads the new state the next time it starts
            }
        }
    }

    static void clear(Context app) {
        playing = false;
        if (session != null) session.setActive(false);
        try {
            app.startService(new Intent(app, AudioLibraryPlugin.MediaService.class).putExtra("stop", true));
        } catch (Exception ignored) {
            // the service is not running
        }
        NotificationManager manager = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        manager.cancel(NOTIFICATION_ID);
    }
}
