import { createHmac } from "node:crypto";

/**
 * Anonymous device identity on the server.
 *
 * The browser sends a random id (lib/device.ts, header X-Device-Id). The server
 * never stores it: it stores HMAC-SHA256(DEVICE_SALT, id), so a leaked database
 * cannot be matched back to a browser. The same id always gives the same hash,
 * which is what the one-support / one-confirmation-per-device rules need.
 */
export function deviceSalt(): string {
  const salt = process.env.DEVICE_SALT;
  if (!salt || salt.length < 32) {
    throw new Error("DEVICE_SALT is missing or shorter than 32 characters. See .env.example.");
  }
  return salt;
}

export function hashDeviceId(deviceId: string, salt: string = deviceSalt()): string {
  return createHmac("sha256", salt).update(deviceId).digest("hex");
}
