import { randomInt } from "node:crypto";
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function toBase62(n: number): string {
  let out = "";
  do { out = ALPHABET[n % 62] + out; n = Math.floor(n / 62); } while (n > 0);
  return out;
}
export const randomCode = (length = 7) => Array.from({ length }, () => ALPHABET[randomInt(62)]).join("");

console.log("counter:", toBase62(1), toBase62(125), toBase62(1_000_000), toBase62(1_000_001), "<- neighbours are easy to guess");
console.log("random: ", /^[0-9A-Za-z]{7}$/.test(randomCode()));

// How likely is a collision when a billion links already exist?
console.log("chance per new link:", `${((1e9 / 62 ** 7) * 100).toFixed(3)}%`, "-> insert, and retry on conflict");
