import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { MAX_ASPIRATION_BYTES, MAX_IMAGE_BYTES, MAX_UPLOAD_BYTES } from './domain/upload-rules';

/**
 * One optional `file` field, kept in memory so its magic bytes can be checked before anything touches
 * the disk. Over the limit Multer stops reading and Nest answers 413.
 */
export const SingleFileInterceptor = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

/** Same, with the 2 MB picture limit (413 above it): avatars, posters, logos. */
export const ImageFileInterceptor = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

/** US-16.1: same, with the 5 MB aspiration limit. */
export const AspirationFileInterceptor = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: MAX_ASPIRATION_BYTES, files: 1 },
});
