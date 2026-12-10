// Before/after slider over one side-by-side video (left half: without radar, right half: Chorale). Both halves come
// from the same decoded frame, so they can never drift apart. Mouse: the handle follows the pointer; touch: drag it.
//
// With data-strip="<rows>" on .compare, the bottom <rows> of the video's left half hold the cameras side by side (square
// tiles, node 0-3), baked into the same frames as the reconstruction so they stay in step. They are drawn below the
// slider, apart by GAP, each over a bar in its node's colour (data-colors, the frustum colours of the reconstruction).
//
// With data-single on .compare the video holds one reconstruction alone (no left and right halves): it is drawn whole, with
// no handle, over the same camera strip.
const GAP = 8, BAR = 5;                                                       // in video pixels
document.querySelectorAll(".compare").forEach((box) => {
  const video = box.querySelector("video"), canvas = box.querySelector("canvas"), ctx = canvas.getContext("2d");
  const single = "single" in box.dataset, strip = +(box.dataset.strip || 0), colors = (box.dataset.colors || "").split(",").filter(Boolean);
  let bg = "#fff";
  for (let e = box.parentElement; e; e = e.parentElement) {                   // the gaps take the colour of the page behind
    const c = getComputedStyle(e).backgroundColor;
    if (c && c !== "transparent" && !c.endsWith(", 0)")) { bg = c; break; }
  }
  let split = 0.5, dragging = false;
  const poster = new Image();                                                 // on the canvas until the video has a frame: videos load only when scrolled to
  poster.onload = draw; poster.src = video.poster;

  function layout() {                                                         // slider height; camera tile size and count
    const f = video.readyState >= 2 ? video : poster, fw = f.videoWidth || f.naturalWidth, fh = f.videoHeight || f.naturalHeight;
    if (!fw) return null;
    const w = fw / (single ? 1 : 2), top = fh - strip, n = strip ? Math.round(w / strip) : 0;
    const tile = n ? (w - (n - 1) * GAP) / n : 0;
    return { f, w, top, n, tile, h: n ? top + GAP + tile + BAR : top };
  }

  function size() {
    const L = layout();
    if (!L) return null;
    if (canvas.width !== L.w || canvas.height !== Math.round(L.h)) { canvas.width = L.w; canvas.height = Math.round(L.h); }
    return L;
  }

  function draw() {
    const L = size();
    if (!L) return;
    const { f, w, top: h } = L, x = single ? w : Math.round(split * w);
    if (x > 0) ctx.drawImage(f, 0, 0, x, h, 0, 0, x, h);                    // left of the handle: left half
    if (x < w) ctx.drawImage(f, w + x, 0, w - x, h, x, 0, w - x, h);        // right of the handle: right half
    const s = 0.6 * w / (canvas.getBoundingClientRect().width || w);           // the handle: about the same size on screen at any width
    ctx.fillStyle = "#fff"; if (!single) ctx.fillRect(x - 1.5 * s, 0, 3 * s, h);
    ctx.beginPath(); if (!single) ctx.arc(x, h / 2, 22 * s, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = "#333";
    for (const d of single ? [] : [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(x + d * 15 * s, h / 2); ctx.lineTo(x + d * 6 * s, h / 2 - 8 * s); ctx.lineTo(x + d * 6 * s, h / 2 + 8 * s); ctx.fill();
    }
    if (!L.n) return;
    ctx.fillStyle = bg; ctx.fillRect(0, h, w, canvas.height - h);
    for (let i = 0; i < L.n; i++) {                                           // the cameras, one tile each
      const x0 = i * (L.tile + GAP);
      ctx.drawImage(f, i * strip, h, strip, strip, x0, h + GAP, L.tile, L.tile);
      if (colors[i]) { ctx.fillStyle = colors[i]; ctx.fillRect(x0, h + GAP + L.tile, L.tile, BAR); }
    }
  }

  const loop = "requestVideoFrameCallback" in video
    ? () => { draw(); video.requestVideoFrameCallback(loop); }
    : () => { draw(); requestAnimationFrame(loop); };
  video.addEventListener("loadeddata", () => { draw(); loop(); }, { once: true });
  if (video.readyState >= 2) { draw(); loop(); }

  function move(e) {
    if (single) return;
    const r = canvas.getBoundingClientRect();
    split = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    box.classList.add("used");
    if (video.paused || video.readyState < 2) draw();
  }
  box.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || dragging) move(e); });
  box.addEventListener("pointerdown", (e) => { dragging = true; box.setPointerCapture(e.pointerId); move(e); });
  box.addEventListener("pointerup", () => { dragging = false; });
  box.addEventListener("pointercancel", () => { dragging = false; });
  box.addEventListener("dblclick", () => { video.paused ? video.play() : video.pause(); });   // double-click pauses
});

// Every video downloads and plays only while it is on screen (or within 300 px of it), so opening the page does not fetch them all.
const seen = new IntersectionObserver((es) => es.forEach((e) => {
  e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause();
}), { rootMargin: "300px" });
document.querySelectorAll("video:not([controls])").forEach((v) => seen.observe(v));   // a video with its own controls (the opening video) waits for its play button
