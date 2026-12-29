import { Logger } from '@nestjs/common';
import * as jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

export interface ImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const logger = new Logger('AiImage');

/**
 * JPEG quality for the copy sent to the AI server. 1-100, default 90.
 * Set AI_IMAGE_COMPRESSION=off to send the original image instead.
 */
function jpegQuality(): number {
  const value = Number(process.env.AI_IMAGE_JPEG_QUALITY);
  return Number.isInteger(value) && value >= 1 && value <= 100 ? value : 90;
}

function decode(
  image: ImageFile,
): { width: number; height: number; data: Buffer | Uint8Array } | null {
  const type = image.mimetype.toLowerCase();
  if (type === 'image/png') {
    // pngjs returns 8 bit RGBA for every PNG (16 bit and grey are converted).
    return PNG.sync.read(image.buffer);
  }
  if (type === 'image/jpeg' || type === 'image/jpg') {
    return jpeg.decode(image.buffer, {
      useTArray: true,
      formatAsRGBA: true,
      maxMemoryUsageInMB: 1024,
    });
  }
  return null;
}

/**
 * Re-encodes the image as JPEG for the AI request. The width and height are
 * kept exactly as captured because the colour models are sensitive to the
 * image dimensions; only the file size changes. Returns the original image
 * when it can't be decoded, when compression is turned off, or when the JPEG
 * would not be smaller.
 */
export function compressImageForAi(image: ImageFile): ImageFile {
  if (process.env.AI_IMAGE_COMPRESSION?.toLowerCase() === 'off') return image;

  try {
    const started = Date.now();
    const decoded = decode(image);
    if (!decoded) return image;

    const encoded = jpeg.encode(
      { width: decoded.width, height: decoded.height, data: decoded.data },
      jpegQuality(),
    );
    if (encoded.data.byteLength >= image.buffer.byteLength) return image;

    logger.log(
      `AI image ${decoded.width}x${decoded.height}: ` +
        `${Math.round(image.buffer.byteLength / 1024)} kB -> ` +
        `${Math.round(encoded.data.byteLength / 1024)} kB in ${Date.now() - started} ms`,
    );

    const buffer = Buffer.from(encoded.data);
    return {
      originalname: `${image.originalname.replace(/\.[^.]+$/, '') || 'capture'}.jpg`,
      mimetype: 'image/jpeg',
      size: buffer.byteLength,
      buffer,
    };
  } catch (error) {
    logger.warn(
      `Sending the original image to the AI server; compression failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return image;
  }
}
