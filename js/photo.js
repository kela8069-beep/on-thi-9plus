// Photos from the phone: opened, and made small enough to keep.
const MAX_SIDE = 1400;

function draw(source, width, height, side) {
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// An <img> opens everything the phone itself can show, HEIC on iPhone too, and turns the photo the right way up.
export async function openPhoto(file, side) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return draw(image, image.naturalWidth, image.naturalHeight, side);
  } finally { URL.revokeObjectURL(url); }
}

export const shrink = async (file, side = MAX_SIDE) => (await openPhoto(file, side)).toDataURL('image/jpeg', 0.82);

// Files are light to keep, canvases are not: a phone runs out of room after a few.
export async function toFile(canvas, name) {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.92); });
  canvas.width = 0;
  return new File([blob], name, { type: 'image/jpeg' });
}
