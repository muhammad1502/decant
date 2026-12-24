package io.github.muhammad1502.decant;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** Lets the app picked in the share sheet read a converted file. Nobody else can: each address is handed out one at a time. */
public class SharedFiles extends ContentProvider {
    private static final long HOUR = 60 * 60 * 1000;

    private static File folder(Context app) { return new File(app.getCacheDir(), "shared"); }

    /** A new place for a file. Those shared more than an hour ago make room. */
    static File place(Context app, String name) throws IOException {
        remove(app, HOUR);
        File own = new File(folder(app), UUID.randomUUID().toString());
        if (!own.mkdirs()) throw new IOException();
        return new File(own, new File(name).getName());
    }

    static Uri address(Context app, File file) {
        return new Uri.Builder().scheme("content").authority(app.getPackageName() + ".shared")
                .appendPath(file.getParentFile().getName()).appendPath(file.getName()).build();
    }

    static void clear(Context app) { remove(app, 0); }

    private static void remove(Context app, long age) {
        File[] all = folder(app).listFiles();
        if (all == null) return;
        for (File one : all) {
            if (System.currentTimeMillis() - one.lastModified() < age) continue;
            File[] inside = one.listFiles();
            if (inside != null) for (File file : inside) file.delete();
            one.delete();
        }
    }

    private File find(Uri address) throws FileNotFoundException {
        try {
            List<String> path = address.getPathSegments();
            File root = folder(getContext()).getCanonicalFile();
            File file = new File(new File(root, path.get(0)), path.get(1)).getCanonicalFile();
            // An address made up by someone else must not lead out of the folder.
            if (file.toPath().startsWith(root.toPath()) && file.isFile()) return file;
        } catch (IOException | IndexOutOfBoundsException ignored) { }
        throw new FileNotFoundException();
    }

    @Override public ParcelFileDescriptor openFile(Uri address, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(find(address), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri address, String[] wanted, String where, String[] values, String order) {
        MatrixCursor row = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
        try {
            File file = find(address);
            row.addRow(new Object[] { file.getName(), file.length() });
        } catch (FileNotFoundException ignored) { }
        return row;
    }

    @Override public String getType(Uri address) {
        String name = String.valueOf(address.getLastPathSegment());
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1).toLowerCase());
        return type != null ? type : "application/octet-stream";
    }

    @Override public boolean onCreate() { return true; }
    @Override public Uri insert(Uri address, ContentValues values) { return null; }
    @Override public int update(Uri address, ContentValues values, String where, String[] args) { return 0; }
    @Override public int delete(Uri address, String where, String[] args) { return 0; }
}
