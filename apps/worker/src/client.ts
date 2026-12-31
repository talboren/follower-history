/**
 * An opaque key for one client and one day, so limits work without storing addresses.
 * Only Cloudflare's own header is used: visitors can forge `X-Forwarded-For`.
 */
export async function clientKey(request: Request, now: number): Promise<string> {
  const address = network(request.headers.get("cf-connecting-ip") ?? "local");
  const day = new Date(now).toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${day} ${address}`),
  );
  return [...new Uint8Array(digest).slice(0, 12)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** One IPv6 customer usually holds a whole /64, so count that as one client. */
export function network(address: string): string {
  if (!address.includes(":")) return address;
  const [head = "", tail] = address.split("::");
  const left = head.split(":").filter(Boolean);
  const right = (tail ?? "").split(":").filter(Boolean);
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array(zeros).fill("0"), ...right]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}

/**
 * True when the request comes from our own page. Browsers send these headers with every
 * POST, and a page cannot change them. Old ones send only `Origin`.
 */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  return request.headers.get("origin") === new URL(request.url).origin;
}

/** Compares secrets without revealing, through timing, how much of a guess was right. */
export async function sameSecret(given: string, expected: string): Promise<boolean> {
  const encode = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const [a, b] = (await Promise.all([encode(given), encode(expected)])).map(
    (digest) => new Uint8Array(digest),
  ) as [Uint8Array, Uint8Array];
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= (a[i] as number) ^ (b[i] as number);
  return difference === 0;
}
