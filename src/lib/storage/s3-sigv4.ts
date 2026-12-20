import crypto from "crypto";

/**
 * Minimal pure-Node AWS Signature Version 4 request signer for
 * Cloudflare R2 and S3-compatible object storage (no external AWS SDK needed).
 */

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function getSigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string
): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function buildCanonicalUri(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => encodeRfc3986(decodeURIComponent(segment)))
    .join("/");
}

export interface SignedS3RequestOptions {
  method: "HEAD" | "GET" | "PUT" | "DELETE";
  url: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  body?: Buffer;
  contentType?: string;
}

export function signS3Request({
  method,
  url,
  accessKeyId,
  secretAccessKey,
  region = "auto",
  body = Buffer.alloc(0),
  contentType,
}: SignedS3RequestOptions): Record<string, string> {
  const parsed = new URL(url);
  const service = "s3";

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const payloadHash = sha256Hex(body);

  const headersToSign: Record<string, string> = {
    host: parsed.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };

  if (contentType) {
    headersToSign["content-type"] = contentType;
  }

  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys
    .map((k) => `${k}:${headersToSign[k].trim()}\n`)
    .join("");
  const signedHeaders = sortedKeys.join(";");

  const canonicalUri = buildCanonicalUri(parsed.pathname || "/");

  const queryEntries = Array.from(parsed.searchParams.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const canonicalQueryString = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join("&");

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = getSigningKey(secretAccessKey, dateStamp, region, service);
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outputHeaders: Record<string, string> = {
    Authorization: authorization,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
  };

  if (contentType) {
    outputHeaders["Content-Type"] = contentType;
  }

  return outputHeaders;
}
