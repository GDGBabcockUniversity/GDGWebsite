import "server-only";
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";

const bucket = "event-covers";
export const MAX_EVENT_COVER_BYTES = 3 * 1024 * 1024;

export function coverFormat(bytes: Uint8Array) {
  const header = Buffer.from(bytes.subarray(0, 12));
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return { extension: "jpg", contentType: "image/jpeg" };
  }
  if (header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { extension: "png", contentType: "image/png" };
  }
  if (header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP") {
    return { extension: "webp", contentType: "image/webp" };
  }
  return null;
}

export async function saveEventCover(bytes: Uint8Array, format: NonNullable<ReturnType<typeof coverFormat>>) {
  const endpoint = process.env.EVENT_COVER_S3_ENDPOINT;
  const region = process.env.EVENT_COVER_S3_REGION;
  const accessKeyId = process.env.EVENT_COVER_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.EVENT_COVER_S3_SECRET_ACCESS_KEY;
  if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
    throw Object.assign(new Error("Cover image storage is unavailable"), { statusCode: 503 });
  }

  const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region, retries: 0 });
  const key = `${randomUUID()}.${format.extension}`;
  const url = new URL(`/${bucket}/${key}`, endpoint);
  const response = await client.fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": format.contentType,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    // Storage returns S3 errors as XML. Keep the diagnostic bounded and avoid
    // logging request headers, credentials, or the uploaded image.
    const errorBody = (await response.text().catch(() => "")).slice(0, 2048);
    const code = errorBody.match(/<Code>([A-Za-z0-9]+)<\/Code>/)?.[1];
    const message = errorBody.match(/<Message>([^<]{1,300})<\/Message>/)?.[1];
    console.error("Event cover upload failed", { status: response.status, code, message });
    throw Object.assign(new Error("Could not store the cover image"), { statusCode: 502 });
  }
  return url.toString();
}
