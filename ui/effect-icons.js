/* Original Classpage pictograms. Artwork uses a 32-unit drawing grid; paired
   entrances/exits share a motif and have different directional corner marks. */
const MotionArt = (() => {
  const ns = "http://www.w3.org/2000/svg";
  const shape = (d, fill = "none", stroke = "currentColor") => {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill);
    path.setAttribute("stroke", stroke);
    return path;
  };

  // Each drawing has a solid silhouette and a line describing its motion.
  const marks = {
    Appear: ["M10 9h12v13H10z", "M7 5 5 3m12 3V2m7 6 3-3"],
    Fly: ["m9 14 17-8-6 17-3-7z", "m4 19 5-2m-3 6 6-3"],
    Blinds: ["M6 7h20l-2 4H6zm0 6h20l-2 4H6zm0 6h20l-2 4H6z", ""],
    Fade: ["M5 7h8v15H5zm10 0h4v15h-4zm7 0h2v15h-2z", "M27 9v11"],
    Peek: ["M10 10h14v10H10z", "M5 6v17h23M7 15h7m-3-3 3 3-3 3"],
    Wipe: ["M5 7h11v15H5zm14 0h2v15h-2z", "M21 14h7m-3-3 3 3-3 3"],
    Zoom: ["M15 10h9v9h-9z", "M5 21h6v-6H5zm7-8 10-9m-6 0h6v5"],
    RiseUp: ["M8 16h15v6H8z", "M16 16V4l-5 5m5-5 5 5"],
    ChangeFontColor: ["M4 22h24v3H4z", "M9 19 16 4l7 15m-11-5h8"],
    GrowShrink: ["M6 15h8v8H6z", "M15 13 26 3m-9 0h9v8M4 11V6h7"],
    Spin: ["m13 10 7 2-2 7-7-2z", "M5 14C5 1 27 1 27 15m-4-3 4 4 2-5"],
    Transparency: ["M5 7h11v12H5z", "M12 12h13v12H12z"],
    BoldReveal: [
      "M8 5h8c8 0 8 6 4 8 5 2 3 9-4 9H8z M12 8v4h4q4-2 0-4z M12 15v4h4q5-2 0-4z",
      "M4 6v16",
    ],
    Teeter: ["m4 12 23-4 1 3-23 4z M16 16l5 7H11z", ""],
    MediaPlay: ["m9 5 16 10-16 10z", ""],
    MediaPause: ["M8 6h5v17H8zm10 0h5v17h-5z", ""],
    MediaStop: ["M7 6h17v17H7z", ""],
    MediaPlayFromBookmark: ["m5 6 12 8-12 8z M19 5h7v16l-4-3-3 3z", ""],
    Action: ["", "m11 6-7 9 7 8m10-17 7 9-7 8m-3-20-5 23"],
    Custom: ["", "M4 21C11 2 17 27 23 8m-2 0 5-3-1 6"],
  };

  // Fit the actual catalog trajectory. Sampling also handles relative Bézier commands.
  function trajectory(d) {
    const original = shape(d.replace(/\s+E\s*$/i, ""));
    const length = original.getTotalLength();
    const pts = Array.from({ length: 65 }, (_, i) =>
      original.getPointAtLength((length * i) / 64),
    );
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    const w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    const scale = 23 / Math.max(w, h, 0.001);
    const mapped = pts.map((p) => [
      16 + (p.x - x - w / 2) * scale,
      15 + (p.y - y - h / 2) * scale,
    ]);
    const line = mapped
      .map(([a, b], i) => (i ? "L" : "M") + a.toFixed(2) + " " + b.toFixed(2))
      .join(" ");
    const start = mapped[0],
      end = mapped.at(-1);
    const svgPath = shape(line);
    const dot = (pos, solid) => {
      const el = document.createElementNS(ns, "circle");
      el.setAttribute("cx", pos[0]);
      el.setAttribute("cy", pos[1]);
      el.setAttribute("r", solid ? "1.5" : "2");
      el.setAttribute("fill", solid ? "currentColor" : "white");
      return el;
    };
    return [svgPath, dot(end, false), dot(start, true)];
  }
  const cache = new Map();
  function icon(key) {
    if (!cache.has(key)) {
      const meta = StudioMotion.describe(key);
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 32 32");
      svg.setAttribute("class", "motion-mark");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("data-family", meta.group);
      if (meta.path) svg.append(...trajectory(meta.path));
      else {
        // Imported decorative effects retain their names, timing and family marker.
        const [solid, line] = marks[meta.name] || ["M7 7h15v12H7z","M11 22h14V11"];
        if (solid) {
          const plate = shape(solid, "currentColor", "none");
          plate.setAttribute("fill-rule", "evenodd");
          svg.append(plate);
        }
        if (line) svg.append(shape(line));
        if (meta.group === "in") svg.append(shape("m4 26 3 3 5-5"));
        if (meta.group === "out") svg.append(shape("m5 29 6-6m-5 0h5v5"));
      }
      cache.set(key, svg);
    }
    return cache.get(key).cloneNode(true);
  }
  return { icon };
})();
