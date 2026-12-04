// Room codes and secrets (docs/architecture.md, "Safety and privacy").
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{6}$`);

// The alphabet has 32 characters, which divides 256, so the modulo is unbiased.
export const randomCode = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => CODE_ALPHABET.charAt(byte % 32)).join("");

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const randomToken = (): string => hex(crypto.getRandomValues(new Uint8Array(16)));

export const sha256Hex = async (text: string): Promise<string> =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
