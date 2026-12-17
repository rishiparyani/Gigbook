import { useWindowDimensions } from "react-native";

/** Wide enough for a list beside the song (iPad, Android tablets, a phone in landscape is not). */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const split = width >= 900;
  return { width, height, split, tablet: Math.min(width, height) >= 600, landscape: width > height };
}
