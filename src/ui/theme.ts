// Two themes. "Stage" is the default: true black (no glow on OLED screens in a dark room), bright
// text, amber chords that stand apart from the words at a glance. "Light" for rehearsals in daylight.
import { useApp, type ThemeName } from "../state/store";

export interface Theme {
  name: ThemeName;
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  dim: string;
  faint: string;
  chord: string;
  section: string;
  accent: string;
  onAccent: string;
  danger: string;
  ok: string;
  warn: string;
}

export const THEMES: Record<ThemeName, Theme> = {
  stage: {
    name: "stage",
    dark: true,
    bg: "#000000",
    surface: "#111113",
    surface2: "#1C1C20",
    border: "#2A2A30",
    text: "#F4F4F5",
    dim: "#A1A1AA",
    faint: "#6B6B75",
    chord: "#FFB020",
    section: "#7DD3FC",
    accent: "#FFB020",
    onAccent: "#111111",
    danger: "#F87171",
    ok: "#4ADE80",
    warn: "#FBBF24",
  },
  light: {
    name: "light",
    dark: false,
    bg: "#FFFFFF",
    surface: "#F4F4F5",
    surface2: "#E7E7EA",
    border: "#D4D4D8",
    text: "#111113",
    dim: "#52525B",
    faint: "#8A8A93",
    chord: "#B45309",
    section: "#0369A1",
    accent: "#B45309",
    onAccent: "#FFFFFF",
    danger: "#DC2626",
    ok: "#15803D",
    warn: "#B45309",
  },
};

export const useTheme = (): Theme => THEMES[useApp((s) => s.settings.theme)];

/** Room to tap: at least 44 points (Apple) / 48 dp (Android). */
export const TOUCH = 48;
export const RADIUS = 12;
export const MONO = "Menlo";
