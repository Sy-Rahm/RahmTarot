// The Pages build supplies these constants. Local clients use their own server.
export const apiOrigin = "https://rahmtarot.syrahm.chatgpt.site";
export const siteRoot = "/RahmTarot/";

export function apiFetch(path, options = {}) {
  if (!path.startsWith("/api/")) throw new TypeError("Invalid API route");
  if (!apiOrigin) return fetch(path, options);
  return fetch(apiOrigin + path, {
    ...options, mode:"cors", credentials:"include", redirect:"error"
  });
}

// Keep references used for notes and card identity independent of the site path.
export function cardArt(image) {
  return image?.startsWith("/cards/") ? siteRoot + image.slice(1) : image;
}
