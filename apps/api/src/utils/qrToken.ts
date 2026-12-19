import crypto from "node:crypto";

export interface QrTokenPayload {
  sid: string; // AttendanceSession.id
  nonce: string;
  exp: number; // Unix epoch ms
}

function signData(encoded: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
}

/**
 * Create a compact, HMAC-signed rotating QR payload.
 */
export function createQrToken(payload: QrTokenPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signData(encoded, secret);
  return `${encoded}.${sig}`;
}

/**
 * Verify signature and expiration of a rotating QR token.
 */
export function verifyQrToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): { valid: true; payload: QrTokenPayload } | { valid: false; reason: string } {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "Malformed QR token" };
  }
  const [encoded, sig] = parts;
  const expectedSig = signData(encoded, secret);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: "Invalid QR token signature" };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as QrTokenPayload;
    if (!parsed.sid || !parsed.nonce || typeof parsed.exp !== "number") {
      return { valid: false, reason: "Incomplete QR payload" };
    }
    if (nowMs > parsed.exp) {
      return { valid: false, reason: "QR code expired — scan the latest rotating code" };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: "Corrupted QR payload" };
  }
}
