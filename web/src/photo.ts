/** Longest side of a picture kept on an item. Items show it at a few hundred pixels at most. */
const MAX_SIDE = 1000;
/** What the server accepts (pictures.ts, MAX_PICTURE_BYTES). */
const MAX_BYTES = 900_000;

/**
 * A photo from the person's device as a small JPEG. Drawing it onto a canvas also drops the location and
 * camera details stored inside the file, which the owner never meant to share with the list.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't read that picture. Try a JPEG or PNG.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't read that picture. Try a JPEG or PNG.");
  // JPEG has no see-through, so a transparent PNG would turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("That picture is too big. Try a smaller one.");
}
