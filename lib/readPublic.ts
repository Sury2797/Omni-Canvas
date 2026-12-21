import { guest } from "./guest";
import { headers } from "./host";
import { destination, extract } from "./extract";
export async function readPublic(input: string, signal: AbortSignal) {
  const url = destination(input);
  const access =
    process.env.NEXT_PUBLIC_OMNI_HOSTED !== "yes"
      ? {}
      : guest.active
        ? { "X-Omni-Guest": "1" }
        : await headers();
  const response = await fetch("/api/browse", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...access } as HeadersInit,
    body: JSON.stringify({ url }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Couldn’t open the page.");
  return extract(data.html, destination(data.url));
}
