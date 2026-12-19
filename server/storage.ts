import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const BUCKET = process.env.AWS_BUCKET_NAME || 'uploads';

const client = (() => {
  const accessKey = process.env.AWS_ACCESS_KEY_ID;
  const secretKey = process.env.AWS_SECRET_ACCESS_KEY;
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const region = process.env.AWS_REGION || 'us-east-1';
  if (!accessKey || !secretKey || !endpoint) return null;
  return new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
  });
})();

export function isObjectStorageConfigured(): boolean {
  return Boolean(client);
}

export interface UploadedObject {
  key: string;
  url: string;
  size: number;
  contentType: string;
}

export async function uploadObject(key: string, body: Buffer | Uint8Array | string, contentType = 'application/octet-stream'): Promise<UploadedObject | null> {
  if (!client) return null;
  await client.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType }));
  const url = `${process.env.AWS_ENDPOINT_URL_S3}/${BUCKET}/${key}`;
  return { key, url, size: typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength ?? 0, contentType };
}

export async function getObject(key: string): Promise<{ Body: Buffer; ContentType?: string } | null> {
  if (!client) return null;
  const res = await client.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  const chunks: Buffer[] = [];
  if (res.Body) {
    for await (const chunk of res.Body as any) chunks.push(Buffer.from(chunk));
  }
  return { Body: Buffer.concat(chunks), ContentType: res.ContentType ?? undefined };
}

export async function deleteObject(key: string): Promise<boolean> {
  if (!client) return false;
  await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  return true;
}

export async function listObjects(prefix = ''): Promise<Array<{ Key: string; Size: number; LastModified: string }>> {
  if (!client) return [];
  const res = await client.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix }));
  return (res.Contents ?? []).map((o) => ({ Key: o.Key ?? '', Size: o.Size ?? 0, LastModified: o.LastModified?.toISOString() ?? '' }));
}

export async function getUploadUrl(key: string, contentType: string): Promise<string | null> {
  if (!client) return null;
  const cmd = new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType });
  return getSignedUrl(client, cmd, { expiresIn: 900 });
}
