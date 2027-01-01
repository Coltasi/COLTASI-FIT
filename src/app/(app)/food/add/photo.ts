/** A photo read that takes longer than this is treated as no signal. */
const READ_TIMEOUT_MS = 30_000;
export const withTimeout = <T,>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), READ_TIMEOUT_MS))]);

/** Shrinks a phone photo to at most `max` px on the long side and returns a JPEG data URL. */
export async function shrinkToDataUrl(file: File, max = 1024): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}
