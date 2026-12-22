export const siteRoot = '/RahmTarot/';
export const tableRoot = siteRoot + 'reader.html';
export const cardArt = path => path?.startsWith('/') && !path.startsWith(siteRoot) ? siteRoot + path.slice(1) : path;
