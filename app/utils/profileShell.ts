const PUBLIC_PROFILE_PATH =
  /^\/profile\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89ab][0-9a-fA-F]{3}-[0-9a-fA-F]{12}\/(?:pvp|pve|seasonal)$(?![\s\S])/;
// Cloudflare decodes unreserved characters before routing. Apply the same rule to raw paths.
const normalizeUnreserved = (pathname: string): string =>
  pathname.replace(/%([0-9a-f]{2})/gi, (encoded, hex: string) => {
    const decoded = String.fromCharCode(Number.parseInt(hex, 16));
    return /^[a-z0-9._~-]$/i.test(decoded) ? decoded : encoded;
  });
export const isPublicProfileShellPath = (pathname: string): boolean => {
  return PUBLIC_PROFILE_PATH.test(normalizeUnreserved(pathname));
};
export const isHandleProfileShellPath = (pathname: string): boolean =>
  /^\/@(?=[a-z0-9_]*[a-z])[a-z0-9_]{3,24}(?:\/(?:pvp|pve|seasonal))?$(?![\s\S])/.test(pathname);
