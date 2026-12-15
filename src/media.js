import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';

export function createMediaStore() {
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_SECRET, secure: true });
  return {
    async upload(buffer) {
      let image;
      try {
        const jpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
        const png = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        const webp = buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
        if (!jpeg && !png && !webp) throw new Error('Unsupported image signature');
        image = await sharp(buffer, { limitInputPixels: 25_000_000, animated: false }).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
      } catch {
        const error = new Error('Choose a valid JPEG, PNG, or WebP image, up to 25 megapixels.');
        error.status = 415;
        throw error;
      }
      return new Promise((resolve, reject) => {
        cloudinary.uploader.upload_stream({ folder: 'saman-srikantha', public_id: randomUUID(), resource_type: 'image', format: 'webp', overwrite: false }, (error, result) => {
          if (error || !result) return reject(Object.assign(new Error('Image storage is unavailable. Please try again.'), { status: 502 }));
          resolve({ image: result.secure_url, publicId: result.public_id });
        }).end(image);
      });
    },
    async destroy(publicId) {
      if (!publicId) return;
      try {
        const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
        if (!['ok', 'not found'].includes(result.result)) throw new Error();
      } catch { throw Object.assign(new Error('Unable to remove the stored image. Please try again.'), { status: 502 }); }
    }
  };
}
