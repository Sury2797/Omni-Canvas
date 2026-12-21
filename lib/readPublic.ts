import { authHeaders } from "./guest";
import { destination, extract } from "./extract";
export async function readPublic(input: string, signal: AbortSignal) {
  const url = destination(input);
  const response = await fetch("/api/browse", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ url }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Couldn’t open the page.");
  return extract(data.html, destination(data.url));
}
