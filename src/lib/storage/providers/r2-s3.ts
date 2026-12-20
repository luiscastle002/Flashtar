import { signS3Request } from "@/lib/storage/s3-sigv4";
import type { R2S3Credentials, R2S3PublicConfig } from "@/lib/storage/types";

/**
 * Server-side provider for Cloudflare R2 / S3-Compatible object storage.
 * Uses pure-Node AWS Signature V4 signing so secret keys never leave the server.
 */

function buildObjectUrl(config: R2S3PublicConfig, key?: string): string {
  const endpoint = config.endpointUrl.trim().replace(/\/+$/, "");
  const bucket = config.bucketName.trim().replace(/^\/+|\/+$/g, "");
  const cleanKey = key ? key.replace(/^\/+/, "") : "";
  return cleanKey ? `${endpoint}/${bucket}/${cleanKey}` : `${endpoint}/${bucket}`;
}

export function buildPublicMediaUrl(config: R2S3PublicConfig, key: string): string {
  const cleanKey = key.replace(/^\/+/, "");
  const base = (config.publicUrl || "").trim().replace(/\/+$/, "");
  if (base) {
    return `${base}/${cleanKey}`;
  }
  return buildObjectUrl(config, cleanKey);
}

export async function testR2S3Connection(
  config: R2S3PublicConfig,
  credentials: R2S3Credentials
): Promise<{ ok: boolean; error?: string }> {
  try {
    const url = buildObjectUrl(config);
    const headers = signS3Request({
      method: "HEAD",
      url,
      accessKeyId: credentials.accessKeyId.trim(),
      secretAccessKey: credentials.secretAccessKey.trim(),
      region: "auto",
    });

    const res = await fetch(url, {
      method: "HEAD",
      headers,
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });

    if (res.ok) {
      return { ok: true };
    }

    if (res.status === 403) {
      return {
        ok: false,
        error: "Access denied (HTTP 403) — verify Access Key ID, Secret Access Key, and bucket permissions.",
      };
    }

    if (res.status === 404) {
      return {
        ok: false,
        error: `Bucket "${config.bucketName}" not found (HTTP 404).`,
      };
    }

    return {
      ok: false,
      error: `Storage endpoint returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not reach R2/S3 endpoint.",
    };
  }
}

export async function uploadR2S3Media(
  config: R2S3PublicConfig,
  credentials: R2S3Credentials,
  key: string,
  buffer: Buffer,
  contentType: string
): Promise<{ url?: string; error?: string }> {
  try {
    const objectUrl = buildObjectUrl(config, key);
    const headers = signS3Request({
      method: "PUT",
      url: objectUrl,
      accessKeyId: credentials.accessKeyId.trim(),
      secretAccessKey: credentials.secretAccessKey.trim(),
      region: "auto",
      body: buffer,
      contentType,
    });

    const res = await fetch(objectUrl, {
      method: "PUT",
      headers,
      body: new Uint8Array(buffer),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        error: `R2/S3 upload failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 140)}` : ""}`,
      };
    }

    return { url: buildPublicMediaUrl(config, key) };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to upload media to R2/S3.",
    };
  }
}
