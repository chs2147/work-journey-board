import { Buffer } from "node:buffer";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { GatewayError, scopeValid } from "./io.mjs";

const maxBytes = 8 * 1024 * 1024;
const lifetime = 5 * 60 * 1000;
const ticketHeader = "x-wjb-upload";
const mimeTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

function allowedOrigin(origin) {
  if (typeof origin !== "string" || origin.length > 300) return false;
  try {
    const url = new URL(origin);
    return (
      url.origin === origin &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))
    );
  } catch {
    return false;
  }
}

function matchesImage(bytes, mime) {
  switch (mime) {
    case "image/png":
      return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    case "image/jpeg":
      return bytes.subarray(0, 3).toString("hex") === "ffd8ff";
    case "image/webp":
      return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    case "image/gif":
      return ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6));
    default:
      return false;
  }
}

export function createMemoImageUpload({ secret, handler, declare, now = Date.now }) {
  const key = createHmac("sha256", secret).update("wjb-memo-image-upload-v1").digest();

  return {
    async grant(
      { workspaceId, objectId, bytes, sha256, mime, origin },
      principal,
      deviceId,
      authorization,
      endpoint,
    ) {
      const scope = { workspaceId, assetId: objectId, deviceId, generation: "1" };
      if (
        !scopeValid(scope) ||
        !allowedOrigin(origin) ||
        !mimeTypes.has(mime) ||
        typeof sha256 !== "string" ||
        !/^[0-9a-f]{64}$/.test(sha256) ||
        !Number.isInteger(bytes) ||
        bytes < 1 ||
        bytes > maxBytes
      )
        throw new GatewayError("INVALID_REQUEST");
      const declared = await declare({ workspaceId, objectId, sha256, bytes }, principal, deviceId);
      if (declared.declared !== true || declared.objectId !== objectId)
        throw new GatewayError("UPLOAD_UNAVAILABLE", 503);
      const assetPath = "/v2/workspaces/" + workspaceId + "/assets/" + objectId;
      const reserved = await handler(
        new Request(new URL(assetPath + "/reserve", endpoint), {
          method: "POST",
          headers: { authorization, "content-type": "application/json" },
          body: JSON.stringify({ deviceId, generation: scope.generation, sha256, bytes }),
        }),
      );
      const result = await reserved.json().catch(() => null);
      if (!reserved.ok || result?.assetId !== objectId || !["reserved", "ready"].includes(result.state))
        throw new GatewayError(
          result?.error?.code ?? "UPLOAD_UNAVAILABLE",
          reserved.ok ? 503 : reserved.status,
        );

      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const claims = Buffer.from(
        JSON.stringify({
          assetPath,
          deviceId,
          origin,
          mime,
          authorization,
          expires: now() + lifetime,
        }),
      );
      const data = Buffer.concat([cipher.update(claims), cipher.final()]);
      const upload = Buffer.concat([iv, data, cipher.getAuthTag()]).toString("base64url");
      return { upload, ready: result.state === "ready" };
    },

    async content(request) {
      const origin = request.headers.get("origin");
      if (!allowedOrigin(origin)) return new Response(null, { status: 403 });
      const cors = {
        "access-control-allow-origin": origin,
        "cache-control": "no-store",
        vary: "Origin",
      };
      if (request.method === "OPTIONS")
        return new Response(null, {
          status: 204,
          headers: {
            ...cors,
            "access-control-allow-methods": "PUT",
            "access-control-allow-headers": "content-type, " + ticketHeader,
          },
        });
      if (request.method !== "PUT") return new Response(null, { status: 405, headers: cors });
      if (request.headers.get("content-type") !== "application/octet-stream")
        return new Response(null, { status: 415, headers: cors });

      const ticket = request.headers.get(ticketHeader);
      let claims;
      try {
        if (!ticket || ticket.length > 9000 || !/^[A-Za-z0-9_-]+$/.test(ticket)) throw new Error("ticket");
        const packet = Buffer.from(ticket, "base64url");
        const decipher = createDecipheriv("aes-256-gcm", key, packet.subarray(0, 12));
        decipher.setAuthTag(packet.subarray(-16));
        claims = JSON.parse(
          Buffer.concat([decipher.update(packet.subarray(12, -16)), decipher.final()]).toString(),
        );
        if (claims.origin !== origin || claims.expires <= now()) throw new Error("ticket");
      } catch {
        return new Response(null, { status: 403, headers: cors });
      }
      const contentLength = request.headers.get("content-length");
      const result = await handler(
        new Request(new URL(claims.assetPath + "/content", request.url), {
          method: "PUT",
          duplex: "half",
          headers: {
            authorization: claims.authorization,
            "x-wjb-device-id": claims.deviceId,
            "x-wjb-generation": "1",
            "content-type": "application/octet-stream",
            ...(contentLength === null ? {} : { "content-length": contentLength }),
          },
          body: request.body,
        }),
        (bytes) => {
          if (!matchesImage(bytes, claims.mime)) throw new GatewayError("INVALID_IMAGE", 415);
        },
      );
      return new Response(result.body, {
        status: result.status,
        headers: { ...cors, "content-type": "application/json" },
      });
    },
  };
}
