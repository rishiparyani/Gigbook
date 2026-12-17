import * as SecureStore from "expo-secure-store";

const KEY = "gigbook.token";
export const getToken = () => SecureStore.getItemAsync(KEY);
export async function setToken(token: string | null) {
  if (token === null) await SecureStore.deleteItemAsync(KEY);
  else await SecureStore.setItemAsync(KEY, token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}
