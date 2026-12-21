export function destination(raw: string) {
  const url = new URL(raw);
  if (
    url.href.length > 2048 ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !/^([a-z\d-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
    /\.(local|internal|localhost|home|lan|onion|arpa)$/i.test(url.hostname)
  )
    throw Error(
      "Use a public HTTPS address without credentials or custom ports.",
    );
  return url.href;
}
