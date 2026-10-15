package com.myoguard.integration.storage;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Minimal NumPy .npy (v1.0) reader/writer. */
public final class NpyFormat {
    private static final byte[] MAGIC = {(byte) 0x93, 'N', 'U', 'M', 'P', 'Y'};

    private NpyFormat() {
    }

    /** Header for a 1-D little-endian float32 array of {@code n} elements; total length multiple of 64. */
    public static byte[] float32Header(long n) {
        String dict = "{'descr': '<f4', 'fortran_order': False, 'shape': (" + n + ",), }";
        int base = MAGIC.length + 2 + 2;
        int total = base + dict.length() + 1;
        int pad = (64 - (total % 64)) % 64;
        String header = dict + " ".repeat(pad) + "\n";
        ByteBuffer buf = ByteBuffer.allocate(base + header.length()).order(ByteOrder.LITTLE_ENDIAN);
        buf.put(MAGIC).put((byte) 1).put((byte) 0).putShort((short) header.length());
        buf.put(header.getBytes(StandardCharsets.US_ASCII));
        return buf.array();
    }

    /** Returns the header length (offset of data) of an npy file given its first bytes. */
    public static int headerLength(byte[] head) {
        if (head.length < 10) {
            return -1;
        }
        for (int i = 0; i < MAGIC.length; i++) {
            if (head[i] != MAGIC[i]) {
                return -1;
            }
        }
        int major = head[6];
        ByteBuffer b = ByteBuffer.wrap(head).order(ByteOrder.LITTLE_ENDIAN);
        if (major == 1) {
            return 10 + (b.getShort(8) & 0xFFFF);
        }
        return 12 + b.getInt(8);
    }

    /**
     * Parses an uploaded npy file into channel columns. Supports dtypes f4/f8/i2/i4/i8 (little or big endian),
     * shapes (N,), (N,C) or (C,N) where the smaller dimension (≤ 8) is treated as channels.
     */
    public static float[][] readChannels(byte[] data) throws IOException {
        int hl = headerLength(data);
        if (hl < 0) {
            throw new IOException("not a .npy file");
        }
        int dictStart = data[6] == 1 ? 10 : 12;
        String header = new String(data, dictStart, hl - dictStart, StandardCharsets.US_ASCII);
        Matcher dm = Pattern.compile("'descr':\\s*'([<>|=])([a-z])(\\d+)'").matcher(header);
        if (!dm.find()) {
            throw new IOException("unsupported npy descr");
        }
        ByteOrder order = ">".equals(dm.group(1)) ? ByteOrder.BIG_ENDIAN : ByteOrder.LITTLE_ENDIAN;
        char kind = dm.group(2).charAt(0);
        int size = Integer.parseInt(dm.group(3));
        boolean fortran = header.contains("'fortran_order': True");
        Matcher sm = Pattern.compile("'shape':\\s*\\(([^)]*)\\)").matcher(header);
        if (!sm.find()) {
            throw new IOException("npy shape missing");
        }
        List<Integer> shape = new ArrayList<>();
        for (String p : sm.group(1).split(",")) {
            if (!p.isBlank()) {
                shape.add(Integer.parseInt(p.trim()));
            }
        }
        ByteBuffer buf = ByteBuffer.wrap(data, hl, data.length - hl).order(order);
        long total = 1;
        for (int s : shape) {
            total *= s;
        }
        double[] flat = new double[(int) total];
        for (int i = 0; i < total; i++) {
            flat[i] = switch (kind) {
                case 'f' -> size == 4 ? buf.getFloat() : buf.getDouble();
                case 'i', 'u' -> switch (size) {
                    case 1 -> buf.get();
                    case 2 -> buf.getShort();
                    case 4 -> buf.getInt();
                    default -> buf.getLong();
                };
                default -> throw new IOException("unsupported dtype kind " + kind);
            };
        }
        if (shape.size() == 1) {
            float[] ch = new float[flat.length];
            for (int i = 0; i < flat.length; i++) ch[i] = (float) flat[i];
            return new float[][]{ch};
        }
        if (shape.size() != 2) {
            throw new IOException("npy must be 1-D or 2-D");
        }
        int r = shape.get(0), c = shape.get(1);
        boolean channelsAreCols = c <= r;
        int nCh = channelsAreCols ? c : r;
        int n = channelsAreCols ? r : c;
        float[][] out = new float[nCh][n];
        for (int i = 0; i < r; i++) {
            for (int j = 0; j < c; j++) {
                int idx = fortran ? j * r + i : i * c + j;
                float v = (float) flat[idx];
                if (channelsAreCols) out[j][i] = v;
                else out[i][j] = v;
            }
        }
        return out;
    }

    static boolean isNpy(byte[] head) {
        return headerLength(head) > 0;
    }

    static int headerLengthOf(java.io.InputStream in) throws IOException {
        byte[] head = in.readNBytes(12);
        return headerLength(head);
    }
}
