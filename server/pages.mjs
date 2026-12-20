// Only the published project and its HTTPS API participate in this integration.
// A different origin must never be able to read a legacy first-party session.
const pagesOrigin = "https://sy-rahm.github.io";
const apiOrigin = "https://rahmtarot.syrahm.chatgpt.site";
export function fromPages(request) {
  return request.headers.get("Origin") === pagesOrigin &&
    new URL(request.url).origin === apiOrigin;
}

export function pagesResponse(response) {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", pagesOrigin);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.append("Vary", "Origin");
  return new Response(response.body, { status:response.status, headers });
}

export function preflight(request) {
  const method = request.headers.get("Access-Control-Request-Method");
  const fields = (request.headers.get("Access-Control-Request-Headers") || "")
    .toLowerCase().split(",").map(s=>s.trim()).filter(Boolean);
  if (!fromPages(request) || !["POST","GET"].includes(method) ||
      fields.some(name => !["authorization","content-type"].includes(name))) {
    return new Response(null, {status:403});
  }
  return pagesResponse(new Response(null, { status:204, headers:{
    "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":"Content-Type, Authorization",
    "Access-Control-Max-Age":"600",
    "Vary":"Access-Control-Request-Method, Access-Control-Request-Headers"
  }}));
}
