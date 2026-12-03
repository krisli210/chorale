// Before/after slider over one side-by-side video (left half: Windowed context, right half: Chorale). Both halves come
// from the same decoded frame, so they can never drift apart. Mouse: the handle follows the pointer; touch: drag it.
document.querySelectorAll(".compare").forEach((box) => {
  const video = box.querySelector("video"), canvas = box.querySelector("canvas"), ctx = canvas.getContext("2d");
  let split = 0.5, dragging = false;

  function size() {
    if (!video.videoWidth) return false;
    const w = video.videoWidth / 2, h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return true;
  }

  function draw() {
    if (!size()) return;
    const w = canvas.width, h = canvas.height, x = Math.round(split * w);
    if (x > 0) ctx.drawImage(video, 0, 0, x, h, 0, 0, x, h);                    // left of the handle: left half
    if (x < w) ctx.drawImage(video, w + x, 0, w - x, h, x, 0, w - x, h);        // right of the handle: right half
    const s = 0.6 * w / (canvas.getBoundingClientRect().width || w);           // the handle: about the same size on screen at any width
    ctx.fillStyle = "#fff"; ctx.fillRect(x - 1.5 * s, 0, 3 * s, h);
    ctx.beginPath(); ctx.arc(x, h / 2, 22 * s, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = "#333";
    for (const d of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(x + d * 15 * s, h / 2); ctx.lineTo(x + d * 6 * s, h / 2 - 8 * s); ctx.lineTo(x + d * 6 * s, h / 2 + 8 * s); ctx.fill();
    }
  }

  const loop = "requestVideoFrameCallback" in video
    ? () => { draw(); video.requestVideoFrameCallback(loop); }
    : () => { draw(); requestAnimationFrame(loop); };
  video.addEventListener("loadeddata", () => { draw(); loop(); }, { once: true });
  if (video.readyState >= 2) { draw(); loop(); }

  function move(e) {
    const r = canvas.getBoundingClientRect();
    split = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    box.classList.add("used");
    if (video.paused) draw();
  }
  box.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || dragging) move(e); });
  box.addEventListener("pointerdown", (e) => { dragging = true; box.setPointerCapture(e.pointerId); move(e); });
  box.addEventListener("pointerup", () => { dragging = false; });
  box.addEventListener("pointercancel", () => { dragging = false; });
  box.addEventListener("dblclick", () => { video.paused ? video.play() : video.pause(); });   // double-click pauses
  video.play().catch(() => {});
});
