/** Turns the stamp on screen into a PNG, entirely in the browser. */
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });

/** An SVG drawn as an image cannot see the page's fonts, so the typeface travels inside it. */
async function embeddedFace(): Promise<{ css: string; family: string } | null> {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-mona").split(",")[0].trim();
  const bare = family.replace(/["']/g, "");
  if (!bare) return null;
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule) || r.style.getPropertyValue("font-family").replace(/["']/g, "") !== bare) continue;
      const range = r.style.getPropertyValue("unicode-range"), src = r.style.getPropertyValue("src").match(/url\(["']?([^"')]+)/)?.[1];
      if (!src || (range && !/U\+0+(-|\?|,|$)|U\+0-/i.test(range))) continue;
      const data = await base64(await (await fetch(new URL(src, sheet.href ?? location.href))).blob());
      const get = (k: string) => { const v = r.style.getPropertyValue(k); return v ? `${k}:${v};` : ""; };
      return { family: "Stamp face", css: `@font-face{font-family:"Stamp face";src:url(${data}) format("woff2");${get("font-weight")}${get("font-stretch")}}` };
    }
  }
  return null;
}

export async function stampPicture(svg: SVGSVGElement, width = 1200): Promise<Blob> {
  const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number), height = Math.round((width * h) / w);
  const copy = svg.cloneNode(true) as SVGSVGElement, face = await embeddedFace().catch(() => null);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(width)); copy.setAttribute("height", String(height));
  copy.style.setProperty("--mark", getComputedStyle(svg).getPropertyValue("--mark").trim());
  copy.style.setProperty("--font", face ? `"${face.family}", system-ui, sans-serif` : "system-ui, sans-serif");
  if (face) { const s = document.createElementNS("http://www.w3.org/2000/svg", "style"); s.textContent = face.css; copy.prepend(s); }
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const c = canvas.getContext("2d")!;
    // The first pass can run before the embedded typeface is ready; the second one has it.
    c.drawImage(img, 0, 0, width, height);
    await new Promise((r) => setTimeout(r, 120));
    c.clearRect(0, 0, width, height); c.drawImage(img, 0, 0, width, height);
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
