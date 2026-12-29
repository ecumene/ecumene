/** How finely to draw: a guess from the name of the graphics chip. Slow machines step down by themselves, see Engine.adapt. */
export type Quality = "low" | "medium" | "high";
export const LEVELS: Quality[] = ["low", "medium", "high"];

/** The level to start with, and whether the address asked for it, as in ?q=low. */
export function startLevel(): { level: Quality; chosen: boolean } {
  const asked = LEVELS.find((q) => q === new URLSearchParams(location.search).get("q"));
  return asked
    ? { level: asked, chosen: true }
    : { level: guess(chip(), matchMedia("(pointer: coarse)").matches), chosen: false };
}

function chip() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "";
  const x = gl.getExtension("WEBGL_debug_renderer_info"),
    name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return name;
}

export function guess(name: string, touch: boolean): Quality {
  if (
    touch ||
    /SwiftShader|llvmpipe|Basic Render|Mali|Adreno|PowerVR|Intel(?!.*\bArc\b)|Vega \d\b|GT ?\d{3}\b/i.test(
      name,
    )
  )
    return "low";
  if (/Apple M\d+ (Pro|Max|Ultra)|RTX|RX ?(6[6-9]|[79])\d\d|\bArc\b/i.test(name)) return "high";
  return "medium";
}
