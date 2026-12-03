import {assertRuntimeWrite,runtime} from './runtime-mode.mjs';
export async function openStorage() {
  if (process.env.DAWAMAK_STATE_BACKEND === 'mysql') {
    const {openMysqlStorage} = await import('./mysql-storage.mjs');
    return openMysqlStorage({prepareAttendance:runtime.mode === 'live'});
  }
  if (process.env.DAWAMAK_STATE_BACKEND && process.env.DAWAMAK_STATE_BACKEND !== 's3') {
    throw new Error('Invalid Dawamkom state backend.');
  }
  const Bucket = process.env.DAWAMAK_STORAGE_BUCKET;
  if (!Bucket) return null;
  const { S3Client, GetObjectCommand, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({ region: process.env.DAWAMAK_STORAGE_REGION || 'us-east-1' });
  const location = { Bucket, Key: process.env.DAWAMAK_STORAGE_KEY || 'dawamkom/state.json' };
  let etag;

  return {
    async read({ bootstrap = false } = {}) {
      try {
        const response = await client.send(new GetObjectCommand({ ...location, IfNoneMatch: etag }), { abortSignal: AbortSignal.timeout(10000) });
        const saved = JSON.parse(await response.Body.transformToString());
        if (!response.ETag || saved.version !== 1 || !saved.state || !Array.isArray(saved.partners) || !saved.profile) {
          throw new Error('Invalid Dawamkom storage snapshot.');
        }
        etag = response.ETag;
        return saved;
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 304 && etag) return null;
        if (bootstrap && error.name === 'NoSuchKey') return null;
        throw error;
      }
    },
    async write(snapshot) {
      assertRuntimeWrite();
      const response = await client.send(new PutObjectCommand({
        ...location,
        ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }),
        Body: JSON.stringify({ version: 1, ...snapshot }),
        ContentType: 'application/json',
        ServerSideEncryption: 'AES256',
      }), { abortSignal: AbortSignal.timeout(15000) });
      etag = response.ETag;
    },
  };
}

export function storageConflict(error) {
  return [409, 412].includes(error.$metadata?.httpStatusCode);
}
