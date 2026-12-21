import { resolve4 } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
import { destination } from "./publicAddress";

export class PageError extends Error {}
export function publicIPv4(address: string) {
  const ip = ipaddr.parse(address);
  return (
    ip.kind() === "ipv4" &&
    ip.range() === "unicast" &&
    address !== "168.63.129.16"
  );
}
type Result = { html: string; url: string } | { redirect: string };
async function read(url: URL, signal: AbortSignal): Promise<Result> {
  const addresses = await resolve4(url.hostname);
  if (!addresses.length || !addresses.every(publicIPv4))
    throw new PageError("Choose a public website.");
  signal.throwIfAborted();
  // Pin the validated address for this one TLS connection, including each redirect.
  return new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_host, _options, done) => done(null, addresses[0], 4),
        headers: {
          Accept: "text/html",
          "Accept-Encoding": "identity",
          "User-Agent": "OmniCanvas/1.0 (public page reader)",
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        res.on("error", reject);
        if (
          [301, 302, 303, 307, 308].includes(status) &&
          res.headers.location
        ) {
          resolve({ redirect: res.headers.location });
          res.destroy();
          return;
        }
        function fail(message: string) {
          reject(new PageError(message));
          res.destroy();
        }
        if (status !== 200)
          return fail(
            "Page returned HTTP " +
              status +
              ". Try the original site or import HTML.",
          );
        if (
          !/^text\/html(?:;|$)/i.test(res.headers["content-type"] || "") ||
          !["identity", undefined].includes(res.headers["content-encoding"])
        )
          return fail("Choose an HTML page or import a saved copy.");
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 1000000)
            return fail("Page exceeds 1 MB. Import a smaller section.");
          chunks.push(chunk);
        });
        res.on("end", () =>
          resolve({
            url: url.href,
            html: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("error", reject);
  });
}
export async function browsePage(raw: string, signal: AbortSignal) {
  let address = raw;
  for (let i = 0; i < 4; i++) {
    const url = new URL(destination(address));
    url.hash = "";
    const result = await read(url, signal);
    if ("html" in result) return result;
    address = new URL(result.redirect, url).href;
  }
  throw new PageError("Too many redirects. Enter the final address.");
}
