export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  ext: 'webp' | 'jpg';
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image illisible'));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Réduit une photo avant l'envoi : 1280 px de côté au maximum, WebP
 * (ou JPEG si le téléphone ne sait pas produire de WebP). Une photo de
 * 4 Mo sort en général entre 150 et 350 Ko : c'est la différence entre
 * une publication qui part et une qui échoue sur une connexion 3G.
 */
export async function compressImage(file: File, maxSide = 1280): Promise<CompressedImage> {
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  for (const quality of [0.72, 0.6, 0.45]) {
    let blob = await toBlob(canvas, 'image/webp', quality);
    let ext: 'webp' | 'jpg' = 'webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await toBlob(canvas, 'image/jpeg', quality);
      ext = 'jpg';
    }
    if (blob && blob.size <= 1_400_000) return { blob, width, height, ext };
  }
  throw new Error('Photo trop lourde');
}
