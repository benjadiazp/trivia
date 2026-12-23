// How the map's names look (scene.ts, sceneLabels.ts): each kind of name read
// once from map.module.css and drawn into the label atlas (labels.ts) as the
// old DOM names were.
import { fillText, roundRect, shadowsOf, textWidth, type SpriteSpec } from "./labels";
import styles from "./map.module.css";

export function createLabelLooks(container: HTMLElement) {
  // How each kind of name looks: read once from map.module.css through
  // elements made like the old DOM names (out of sight), so the pictures in
  // the atlas match the CSS.
  const lookOf = (build: () => [HTMLElement, HTMLElement]) => {
    const [root, target] = build();
    root.style.position = "absolute";
    root.style.visibility = "hidden";
    container.appendChild(root);
    const cs = getComputedStyle(target);
    const look = {
      font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      size: parseFloat(cs.fontSize),
      line: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2,
      color: cs.color,
      background: cs.backgroundColor,
      spacing: parseFloat(cs.letterSpacing) || 0,
      upper: cs.textTransform === "uppercase",
      shadows: shadowsOf(cs.textShadow),
    };
    root.remove();
    return look;
  };
  type Look = ReturnType<typeof lookOf>;
  const looks = new Map<string, Look>();
  const look = (key: string, build: () => [HTMLElement, HTMLElement]) => {
    let l = looks.get(key);
    if (!l) looks.set(key, (l = lookOf(build)));
    return l;
  };
  const markerLook = (state: string) =>
    look(`marker|${state}`, () => {
      const b = document.createElement("button");
      b.className = styles.marker;
      b.dataset.state = state;
      b.dataset.label = "1";
      const l = document.createElement("span");
      l.className = styles.label;
      l.textContent = "x";
      b.append(l);
      return [b, l];
    });
  const spanLook = (cls: string, kind: string) =>
    look(`${cls}|${kind}`, () => {
      const s = document.createElement("span");
      s.className = cls;
      s.dataset.kind = kind;
      s.dataset.label = "1";
      s.textContent = "x";
      return [s, s];
    });
  const modernLook = (kind: string) =>
    look(`modern-text|${kind}`, () => {
      const s = document.createElement("span");
      s.className = styles.modern;
      s.dataset.kind = kind;
      const t = document.createElement("span");
      t.textContent = "x";
      s.append(t);
      return [s, t];
    });
  /** How large the names are drawn, against the 13 px everything here was first laid out for (map.module.css sizes them by the window). */
  const unit = () => markerLook("idle").size / 13;
  /** The dots grow with the names, but less. */
  const dotUnit = () => 1 + (unit() - 1) * 0.6;
  // Canvas shadows are in device pixels: scaled by the atlas's own scale.
  const withShadow = (ctx: CanvasRenderingContext2D, s: { color: string; x: number; y: number; blur: number } | null) => {
    const k = ctx.getTransform().a;
    ctx.shadowColor = s ? s.color : "transparent";
    ctx.shadowOffsetX = (s?.x ?? 0) * k;
    ctx.shadowOffsetY = (s?.y ?? 0) * k;
    ctx.shadowBlur = (s?.blur ?? 0) * k;
  };
  /** Text with its CSS shadows, the last listed drawn first (as CSS stacks them). */
  const shadowedText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, l: Look) => {
    ctx.font = l.font;
    ctx.textBaseline = "middle";
    ctx.fillStyle = l.color;
    for (const s of [...l.shadows].reverse()) {
      withShadow(ctx, s);
      fillText(ctx, text, x, y, l.spacing);
    }
    withShadow(ctx, null);
    fillText(ctx, text, x, y, l.spacing);
  };
  // A place's name in its pill, by state (map.module.css .label).
  const pillSpec = (name: string, state: string): SpriteSpec => {
    const l = markerLook(state);
    const tw = textWidth(name, l.font, l.spacing);
    const pad = Math.round(l.size * 0.46);
    const pw = Math.ceil(tw) + pad * 2;
    const ph = Math.round(l.line) + 2;
    return {
      w: pw + 4,
      h: ph + 4,
      draw(ctx) {
        withShadow(ctx, { color: "rgba(0,0,0,0.12)", x: 0, y: 1, blur: 2 });
        ctx.fillStyle = l.background;
        roundRect(ctx, 2, 1, pw, ph, l.size * 0.6);
        ctx.fill();
        withShadow(ctx, null);
        ctx.font = l.font;
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.color;
        ctx.fillText(name, 2 + pad, 1 + ph / 2 + 0.5);
      },
    };
  };
  // A journey's name on its line: a smaller pill with a stripe of the line's colour.
  const routeSpec = (name: string, color: string): SpriteSpec => {
    const l = markerLook("past");
    const stripe = Math.round(l.size * 0.5);
    const pad = Math.round(l.size * 0.46);
    const pw = Math.ceil(textWidth(name, l.font, l.spacing)) + pad * 2 + stripe;
    const ph = Math.round(l.line) + 2;
    return {
      w: pw + 4,
      h: ph + 4,
      draw(ctx) {
        withShadow(ctx, { color: "rgba(0,0,0,0.2)", x: 0, y: 1, blur: 2 });
        ctx.fillStyle = "#ffffff";
        roundRect(ctx, 2, 1, pw, ph, 3);
        ctx.fill();
        withShadow(ctx, null);
        ctx.fillStyle = color;
        roundRect(ctx, 2, 1, stripe, ph, 2);
        ctx.fill();
        ctx.font = l.font;
        ctx.textBaseline = "middle";
        // Dark like the places' names: orange or sky blue on white can't be read from a sofa.
        ctx.fillStyle = l.color;
        ctx.fillText(name, 2 + stripe + pad, 1 + ph / 2 + 0.5);
      },
    };
  };
  // The dot under a place's name, by state (.dot): 10 px, a white ring.
  const DOT_COLOR: Record<string, string> = { idle: "#a78bfa", past: "#7c3aed", active: "#f59e0b", selected: "#e11d48" };
  const DOT_SCALE: Record<string, number> = { active: 1.5, selected: 1.7 };
  const dotSpec = (state: string): SpriteSpec => ({
    w: 16 * dotUnit(),
    h: 16 * dotUnit(),
    draw(ctx) {
      ctx.scale(dotUnit(), dotUnit());
      withShadow(ctx, { color: "rgba(0,0,0,0.35)", x: 0, y: 1, blur: 3 });
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(8, 8, 5, 0, Math.PI * 2);
      ctx.fill();
      withShadow(ctx, null);
      ctx.fillStyle = DOT_COLOR[state] ?? DOT_COLOR.idle;
      ctx.beginPath();
      ctx.arc(8, 8, 3, 0, Math.PI * 2);
      ctx.fill();
    },
  });
  // Seas, rivers, lands and nations: text with shadows (.feature).
  const textSpec = (text: string, l: Look): SpriteSpec => {
    const t = l.upper ? text.toUpperCase() : text;
    const tw = Math.ceil(textWidth(t, l.font, l.spacing));
    const pad = 8;
    const h = Math.round(l.line) + pad * 2;
    return { w: tw + pad * 2, h, draw: (ctx) => shadowedText(ctx, t, pad, h / 2, l) };
  };
  // Today's names (.modern): a small mark and the name in its tag.
  const modernSpec = (name: string, kind: string): SpriteSpec => {
    const l = modernLook(kind);
    const plain = kind === "country" || kind === "territory" || kind === "sea" || kind === "lake";
    if (plain) return textSpec(name, l);
    const tw = Math.ceil(textWidth(name, l.font, l.spacing));
    const mark = Math.round((kind === "capital" ? 9 : 7) * dotUnit());
    const tagW = tw + 10;
    const tagH = Math.round(l.line) + 2;
    const w = mark + 4 + tagW + 4;
    const h = Math.max(tagH, mark) + 6;
    return {
      w,
      h,
      draw(ctx) {
        const cy = h / 2;
        withShadow(ctx, { color: "rgba(0,0,0,0.4)", x: 0, y: 1, blur: 2 });
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#ffffff";
        const mx = 2 + mark / 2;
        ctx.save();
        ctx.translate(mx, cy);
        if (kind === "landmark") ctx.rotate(Math.PI / 4);
        const r = mark / 2 + 1.5;
        if (kind === "capital") {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          roundRect(ctx, -r, -r, r * 2, r * 2, kind === "landmark" ? 0 : 2);
          ctx.fill();
        }
        withShadow(ctx, null);
        ctx.fillStyle = kind === "capital" ? "#b91c1c" : kind === "landmark" ? "#0f766e" : "#334155";
        if (kind === "capital") {
          ctx.beginPath();
          ctx.arc(0, 0, mark / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          roundRect(ctx, -mark / 2, -mark / 2, mark, mark, kind === "landmark" ? 0 : 1.5);
          ctx.fill();
        }
        ctx.restore();
        const tx = mark + 6;
        ctx.fillStyle = l.background;
        roundRect(ctx, tx, cy - tagH / 2, tagW, tagH, 4);
        ctx.fill();
        ctx.font = l.font;
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.color;
        fillText(ctx, name, tx + 5, cy + 0.5, l.spacing);
      },
    };
  };
  return {
    pillSpec,
    dotSpec,
    textSpec,
    modernSpec,
    routeSpec,
    spanLook,
    DOT_SCALE,
    unit,
    dotUnit,
    /** Forgets the looks read so far (the page's fonts came in). */
    clear: () => looks.clear(),
  };
}
