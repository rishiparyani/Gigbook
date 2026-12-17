// Which page-turner key does what.
export type PedalAction = "down" | "up" | "next" | "prev";

export function pedalAction(key: string): PedalAction | null {
  switch (key) {
    case "PageDown":
    case "ArrowDown":
    case "Space":
    case " ":
      return "down";
    case "PageUp":
    case "ArrowUp":
      return "up";
    case "ArrowRight":
    case "Enter":
      return "next";
    case "ArrowLeft":
      return "prev";
    default:
      return null;
  }
}
