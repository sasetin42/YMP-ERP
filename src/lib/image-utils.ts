
import { storage } from '@/lib/firebase/config';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';

interface ImageUploadOptions {
  file: File;
  path: string; // e.g., 'profile-pictures', 'asset-images'
  maxSizeKB?: number;
  maxWidth?: number;
  quality?: number;
}

export const processAndUploadImage = async ({
  file,
  path,
  maxSizeKB = 200,
  maxWidth = 1024,
  quality = 0.85,
}: ImageUploadOptions): Promise<string> => {
    
  if (file.size > 5 * 1024 * 1024) { // Initial 5MB check
    throw new Error('File is too large. Please upload an image smaller than 5MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height *= maxWidth / width;
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const webpDataUrl = canvas.toDataURL('image/webp', quality);
        const sizeInBytes = atob(webpDataUrl.split(',')[1]).length;

        if (sizeInBytes > maxSizeKB * 1024) {
          return reject(new Error(`Image is too large after optimization (${(sizeInBytes / 1024).toFixed(1)}KB). Please use a smaller file or lower quality.`));
        }

        try {
          const fileName = `${Date.now()}-${file.name.split('.')[0]}.webp`;
          const storageRef = ref(storage, `${path}/${fileName}`);
          const snapshot = await uploadString(storageRef, webpDataUrl, 'data_url');
          const downloadURL = await getDownloadURL(snapshot.ref);
          resolve(downloadURL);
        } catch (error) {
          console.error("Upload failed:", error);
          reject(new Error("Failed to upload image to storage."));
        }
      };
      img.src = event.target?.result as string;
      img.onerror = () => reject(new Error("Failed to load image."));
    };
    reader.readAsDataURL(file);
    reader.onerror = () => reject(new Error("Failed to read file."));
  });
};
