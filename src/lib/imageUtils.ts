import { CAMPUS_BANNER_PREVIEW_KEY, MAX_MEDIA_BYTES } from './constants';

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png';
  sizeBytes: number;
}

export function compressImageFile(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; maxBytes?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const { maxWidth = 800, maxHeight = 800, maxBytes = MAX_MEDIA_BYTES, quality = 0.82 } = options;

  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    return Promise.reject(new Error('Please select a JPG, JPEG, or PNG image file.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The selected file is not a valid image.'));
      img.onload = () => {
        let targetW = img.width;
        let targetH = img.height;

        if (targetW > maxWidth || targetH > maxHeight) {
          const ratio = Math.min(maxWidth / targetW, maxHeight / targetH);
          targetW = Math.max(1, Math.round(targetW * ratio));
          targetH = Math.max(1, Math.round(targetH * ratio));
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context is not available in this browser.'));
          return;
        }

        let currentW = targetW;
        let currentH = targetH;
        let currentQuality = quality;
        const mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg';
        let dataUrl = '';

        for (let attempt = 0; attempt < 8; attempt++) {
          canvas.width = currentW;
          canvas.height = currentH;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, currentW, currentH);
          ctx.drawImage(img, 0, 0, currentW, currentH);
          dataUrl = canvas.toDataURL(mimeType, currentQuality);
          if (dataUrl.length <= maxBytes) {
            break;
          }
          if (currentQuality > 0.45) {
            currentQuality -= 0.1;
          } else {
            currentW = Math.max(120, Math.round(currentW * 0.8));
            currentH = Math.max(120, Math.round(currentH * 0.8));
          }
        }

        if (dataUrl.length > maxBytes) {
          reject(new Error('Image is still too large after compression. Please choose a smaller image.'));
          return;
        }

        resolve({
          dataUrl,
          mimeType,
          sizeBytes: dataUrl.length,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function saveCampusBannerPreview(dataUrl: string | null): void {
  try {
    if (!dataUrl) {
      localStorage.removeItem(CAMPUS_BANNER_PREVIEW_KEY);
    } else {
      localStorage.setItem(CAMPUS_BANNER_PREVIEW_KEY, dataUrl);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function loadCampusBannerPreview(): string | null {
  try {
    return localStorage.getItem(CAMPUS_BANNER_PREVIEW_KEY);
  } catch {
    return null;
  }
}
