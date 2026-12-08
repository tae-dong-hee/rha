package com.rha.instructor;

import com.rha.common.error.ApiException;
import com.rha.common.error.ErrorCode;
import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.web.multipart.MultipartFile;

record ProfilePhoto(String extension, byte[] original, byte[] thumbnail) {
    static ProfilePhoto read(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > 8L * 1024 * 1024) throw invalid();
        try {
            byte[] bytes = file.getBytes();
            try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
                var readers = ImageIO.getImageReaders(input);
                if (!readers.hasNext()) throw invalid();
                var reader = readers.next();
                try {
                    String extension = switch (reader.getFormatName().toLowerCase(Locale.ROOT)) {
                        case "jpeg" -> "jpg";
                        case "png" -> "png";
                        default -> throw invalid();
                    };
                    reader.setInput(input, true, true);
                    int width = reader.getWidth(0), height = reader.getHeight(0);
                    if ((long) width * height > 24_000_000L || width <= 0 || height <= 0) throw invalid();
                    var params = reader.getDefaultReadParam();
                    int step = Math.max(1, Math.max(width, height) / 1000);
                    params.setSourceSubsampling(step, step, 0, 0);
                    BufferedImage source = reader.read(0, params);
                    double scale = Math.min(1.0, 900.0 / Math.max(width, height));
                    var thumb = new BufferedImage(Math.max(1, (int) Math.round(width * scale)),
                            Math.max(1, (int) Math.round(height * scale)), BufferedImage.TYPE_INT_RGB);
                    var graphics = thumb.createGraphics();
                    try {
                        graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                        graphics.setColor(Color.WHITE);
                        graphics.fillRect(0, 0, thumb.getWidth(), thumb.getHeight());
                        graphics.drawImage(source, 0, 0, thumb.getWidth(), thumb.getHeight(), null);
                    } finally {
                        graphics.dispose();
                    }
                    var output = new ByteArrayOutputStream();
                    ImageIO.write(thumb, "jpeg", output);
                    return new ProfilePhoto(extension, bytes, output.toByteArray());
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException | IllegalArgumentException e) {
            throw invalid();
        }
    }

    private static ApiException invalid() {
        return new ApiException(ErrorCode.INVALID_INPUT);
    }
}
