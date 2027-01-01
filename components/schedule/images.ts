/** Turns any picture into the JPEG shape Instagram accepts, and stores it. */
export const SHAPES = [
  { id: "portrait", label: "Portrait 4:5", w: 1080, h: 1350 },
  { id: "square", label: "Square 1:1", w: 1080, h: 1080 },
  { id: "landscape", label: "Landscape 1.91:1", w: 1080, h: 566 },
  { id: "tall", label: "Tall 9:16", w: 1080, h: 1920 },
] as const;
export type ShapeId = (typeof SHAPES)[number]["id"];

// Centre-crops to the chosen shape so every platform accepts the image.
export async function toJpeg(file: File, shape: ShapeId): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const size = SHAPES.find((s) => s.id === shape) ?? SHAPES[0];
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the image");
  const target = size.w / size.h;
  const source = bitmap.width / bitmap.height;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (source > target) sw = Math.round(bitmap.height * target);
  else sh = Math.round(bitmap.width / target);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, Math.round((bitmap.width - sw) / 2), Math.round((bitmap.height - sh) / 2), sw, sh, 0, 0, size.w, size.h);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not convert image"))), "image/jpeg", 0.9));
}

export async function uploadImage(blob: Blob): Promise<string> {
  const res = await fetch("/api/media", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
  const p = await res.json();
  if (!p.success) throw new Error(p.error ?? "Upload failed");
  return p.data.id as string;
}

/** The closest accepted shape to the picture's own, so nothing important is cut. */
export async function nearestShape(file: File): Promise<ShapeId> {
  const b = await createImageBitmap(file), r = b.width / b.height;
  b.close();
  return r < 0.9 ? "portrait" : r <= 1.3 ? "square" : "landscape";
}
