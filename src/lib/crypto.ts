import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

const ALGO = "aes-256-gcm";
const HKDF_SALT = Buffer.from("tally-field-encryption-v1");
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getMasterKey(): Buffer {
  const key = process.env.ENCRYPTION_MASTER_KEY;
  if (!key) throw new Error("ENCRYPTION_MASTER_KEY is not set");
  return Buffer.from(key, "base64");
}

/** Per-group AES-256 key, deterministically re-derivable from (master key, groupId) -- never stored. */
function deriveGroupKey(groupId: string): Buffer {
  return Buffer.from(hkdfSync("sha256", getMasterKey(), HKDF_SALT, groupId, 32));
}

/** Random-IV AES-256-GCM. Use for all financial fields -- not queryable by equality, maximally secure. */
export function encryptField(plaintext: string, groupId: string): string {
  const key = deriveGroupKey(groupId);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}

export function decryptField(stored: string, groupId: string): string {
  const key = deriveGroupKey(groupId);
  const buf = Buffer.from(stored, "base64");
  const iv = buf.subarray(0, IV_LENGTH);
  const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
