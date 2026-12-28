// Photo storage.
//  • Online (AletCloud): an S3-compatible bucket. Connecting a bucket to the app injects its settings.
//  • On your computer: files in DATA_DIR/uploads.
// Either way photos are served at /uploads/<name>, so the database never stores the bucket address.
const fs = require('fs');
const path = require('path');
const { UPLOAD_DIR } = require('./config');

const env = process.env;
const pick = (...keys) => keys.map((k) => env[k]).find(Boolean) || '';
const S3 = {
  bucket: pick('S3_BUCKET', 'AWS_BUCKET', 'AWS_S3_BUCKET', 'AWS_BUCKET_NAME', 'S3_BUCKET_NAME', 'BUCKET_NAME', 'BUCKET'),
  endpoint: pick('S3_ENDPOINT', 'AWS_ENDPOINT_URL_S3', 'AWS_ENDPOINT_URL', 'AWS_S3_ENDPOINT', 'S3_ENDPOINT_URL', 'BUCKET_ENDPOINT'),
  region: pick('S3_REGION', 'AWS_REGION', 'AWS_DEFAULT_REGION') || 'us-east-1',
  key: pick('S3_ACCESS_KEY_ID', 'AWS_ACCESS_KEY_ID', 'S3_ACCESS_KEY'),
  secret: pick('S3_SECRET_ACCESS_KEY', 'AWS_SECRET_ACCESS_KEY', 'S3_SECRET_KEY'),
};
const useS3 = Boolean(S3.bucket && S3.key && S3.secret);

let s3;
let cmd;
if (useS3) {
  cmd = require('@aws-sdk/client-s3');
  s3 = new cmd.S3Client({
    region: S3.region,
    endpoint: S3.endpoint || undefined,
    forcePathStyle: true,
    credentials: { accessKeyId: S3.key, secretAccessKey: S3.secret },
    // Many S3-compatible stores reject the newer default checksum headers
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
} else {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

async function save(name, buffer, contentType) {
  if (useS3) {
    await s3.send(new cmd.PutObjectCommand({
      Bucket: S3.bucket, Key: `uploads/${name}`, Body: buffer, ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }));
  } else {
    await fs.promises.writeFile(path.join(UPLOAD_DIR, name), buffer);
  }
}

/** Returns a readable stream for the file, or null if it does not exist. */
async function read(name) {
  if (useS3) {
    try {
      const r = await s3.send(new cmd.GetObjectCommand({ Bucket: S3.bucket, Key: `uploads/${name}` }));
      return r.Body;
    } catch (err) {
      if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }
  const file = path.join(UPLOAD_DIR, name);
  return fs.existsSync(file) ? fs.createReadStream(file) : null;
}

// Photos never change once saved (each upload gets a new name), so the server keeps recently
// used ones in memory: phones get them straight away instead of waiting for the bucket.
const MEMORY_LIMIT = 64 * 1024 * 1024; // total bytes kept (safe on small hosting plans)
const MAX_FILE = 3 * 1024 * 1024; // bigger files are not kept
const memory = new Map(); // name -> Buffer, oldest first
let memoryBytes = 0;
function remember(name, buffer) {
  if (buffer.length > MAX_FILE || memory.has(name)) return;
  memory.set(name, buffer);
  memoryBytes += buffer.length;
  for (const [old, buf] of memory) {
    if (memoryBytes <= MEMORY_LIMIT) break;
    memory.delete(old);
    memoryBytes -= buf.length;
  }
}

/** Returns the whole file as a Buffer (from memory when possible), or null if it does not exist. */
async function readFile(name) {
  const hit = memory.get(name);
  if (hit) {
    memory.delete(name); // mark as recently used
    memory.set(name, hit);
    return hit;
  }
  const stream = await read(name);
  if (!stream) return null;
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const buffer = Buffer.concat(chunks);
  remember(name, buffer);
  return buffer;
}

async function saveAndRemember(name, buffer, contentType) {
  await save(name, buffer, contentType);
  remember(name, buffer);
}

module.exports = { save: saveAndRemember, read, readFile, mode: useS3 ? `bucket "${S3.bucket}"` : 'local folder' };
