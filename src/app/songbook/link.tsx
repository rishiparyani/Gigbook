// The bot's web link, https://gigspree.in/songbook/link?c=<code>, opens the app here (universal
// link on iOS, verified app link on Android). Hand the code to the link screen.
import { Redirect, useLocalSearchParams } from "expo-router";

export default function SongbookLink() {
  const { c, code } = useLocalSearchParams<{ c?: string; code?: string }>();
  const value = c ?? code;
  return <Redirect href={value ? { pathname: "/link", params: { code: value } } : "/link"} />;
}
