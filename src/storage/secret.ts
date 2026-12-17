// The member token. Web: localStorage (previews only). Native: secret.native.ts (Keychain / Keystore).
const KEY = "gigbook.token";
export async function getToken(): Promise<string | null> {
  return typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
}
export async function setToken(token: string | null): Promise<void> {
  if (typeof localStorage === "undefined") return;
  if (token === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, token);
}
