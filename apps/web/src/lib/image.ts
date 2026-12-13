/**
 * Downscale a user-picked image to a square WebP, in the browser, before it is
 * uploaded. Phone cameras hand us 4–8 MB JPEGs; the logo bucket caps objects at
 * 2 MB and the logo is never rendered larger than a few dozen pixels, so
 * shrinking here is the difference between "upload failed" and instant.
 *
 * The image is centre-cropped to a square rather than squashed, so a wide
 * signboard photo keeps its proportions.
 */
export async function toSquareWebp(file: File, size = 512): Promise<Blob> {
    const bitmap = await createImageBitmap(file);

    try {
        const edge = Math.min(bitmap.width, bitmap.height);
        const sx = (bitmap.width - edge) / 2;
        const sy = (bitmap.height - edge) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not process the image.');
        ctx.drawImage(bitmap, sx, sy, edge, edge, 0, 0, size, size);

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/webp', 0.9),
        );
        if (!blob || blob.type !== 'image/webp') {
            throw new Error('Could not process the image as WebP.');
        }
        return blob;
    } finally {
        bitmap.close();
    }
}
