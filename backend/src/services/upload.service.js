import crypto from 'crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { ApiError, HttpStatus } from '../utils/apiError.js';

const FILE_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

let s3Client = null;

function getS3Client() {
  if (!s3Client && env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY) {
    s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

export function extractKeyFromPublicUrl(url) {
  if (!url || !env.R2_PUBLIC_URL) return null;
  const prefix = env.R2_PUBLIC_URL.replace(/\/$/, '');
  if (url.startsWith(`${prefix}/`)) {
    return url.slice(prefix.length + 1);
  }
  return null;
}

export async function uploadFile(file, folder = 'uploads') {
  const client = getS3Client();

  if (!client) {
    throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'File storage is not configured');
  }

  // Tên ngẫu nhiên: không đoán được và không phụ thuộc tên file do client gửi
  const key = `${folder}/${crypto.randomUUID()}.${FILE_EXTENSIONS[file.mimetype] || 'bin'}`;

  await client.send(
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    })
  );

  const url = env.R2_PUBLIC_URL ? `${env.R2_PUBLIC_URL}/${key}` : key;

  return {
    key,
    url,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
  };
}

export async function deleteFile(key) {
  const client = getS3Client();
  if (!client) return;

  await client.send(
    new DeleteObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
    })
  );
}
