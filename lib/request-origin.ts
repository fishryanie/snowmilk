// Next can normalize the request URL to localhost even when the browser uses 127.0.0.1.
export function isSameOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol = request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  return (protocol === "https" || protocol === "http")
    && request.headers.get("origin") === `${protocol}://${host}`;
}
