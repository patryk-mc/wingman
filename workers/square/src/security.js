// Tokens, hashes and ids. Uses Web Crypto, which Workers and Node both have.

const ID_PATTERN = /^[a-z0-9]{1,16}(_[a-z0-9]{1,8})?$/;
const BEARER_PATTERN = /^Bearer ([0-9a-f]{64})$/i;

export class Security {
  /** Random bytes as lowercase hex. */
  static randomHex(bytes) {
    return Security.toHex(crypto.getRandomValues(new Uint8Array(bytes)));
  }

  /** The SHA-256 of a text, as lowercase hex. */
  static async sha256(text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Security.toHex(new Uint8Array(digest));
  }

  /**
   * The part of an IP address that stands for one connection. One home or phone gets a
   * whole IPv6 /64, so counting full IPv6 addresses would limit nobody.
   */
  static ipKey(ip) {
    if (!ip.includes(":") || ip.includes(".")) {
      return ip;
    }
    const [head, tail] = ip.split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const middle = tail === undefined ? [] : Array(Math.max(0, 8 - left.length - right.length)).fill("0");
    const groups = [...left, ...middle, ...right].slice(0, 4);
    return `${groups.map((group) => Number.parseInt(group, 16).toString(16)).join(":")}::/64`;
  }

  static toHex(bytes) {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  /** Compare two hashes without stopping at the first difference. */
  static sameHash(a, b) {
    if (a.length !== b.length) {
      return false;
    }
    let difference = 0;
    for (let i = 0; i < a.length; i += 1) {
      difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return difference === 0;
  }

  /** True when a value has the exact shape of a profile id. */
  static isId(value) {
    return typeof value === "string" && ID_PATTERN.test(value);
  }

  /** The owner token in a request's Authorization header, or "". */
  static bearer(request) {
    const match = (request.headers.get("Authorization") || "").match(BEARER_PATTERN);
    return match ? match[1].toLowerCase() : "";
  }
}
