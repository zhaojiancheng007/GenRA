(() => {
  "use strict";
  const DATA = window.GENRA_DATA;
  if (!DATA) return;

  /* =========================================================================
     1. ANY-VS-ANY VIDEO COMPARATOR (6 Methods on Both Left & Right)
     ========================================================================= */
  const ALL_METHODS = ["GT", "VVC", "DCVC-RT", "GLC-Video", "GVC1D", "GenRA"];
  const LABEL = { GT: "GT", VVC: "VVC", "DCVC-RT": "DCVC-RT", "GLC-Video": "GLC-Video", GVC1D: "GVC1D", GenRA: "GenRA" };

  const heroState = {
    seqIdx: 0,
    leftMethod: "GLC-Video",
    rightMethod: "GenRA",
    splitPct: 50,
    playing: true,
    speed: 1,
    roi: { x: 0.25, y: 0.25, w: 0.34, h: 0.34 },
  };

  const vidLeft = document.getElementById("vid-left");
  const vidRight = document.getElementById("vid-right");
  const stage = document.getElementById("video-stage");
  const curtainLine = document.getElementById("curtain-line");
  const splitHandle = document.getElementById("split-handle");
  const loupeLeft = document.getElementById("loupe-left");
  const loupeRight = document.getElementById("loupe-right");
  const lCtx = loupeLeft.getContext("2d");
  const rCtx = loupeRight.getContext("2d");
  const scrubber = document.getElementById("vid-scrubber");
  const frameReadout = document.getElementById("frame-readout");
  const btnPlay = document.getElementById("btn-play");

  function renderHeroControls() {
    const seqTabs = document.getElementById("seq-tabs");
    seqTabs.innerHTML = DATA.hero
      .map((s, i) => `<button class="sbtn ${i === heroState.seqIdx ? "active" : ""}" data-seq="${i}">${s.label}</button>`)
      .join("");
    seqTabs.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        heroState.seqIdx = Number(b.dataset.seq);
        resetRoi();
        loadHeroVideos(true);
      });
    });

    const leftTabs = document.getElementById("left-method-tabs");
    leftTabs.innerHTML = ALL_METHODS.map((m) => {
      const cls = m === heroState.leftMethod ? (m === "GenRA" ? "active-ours" : "active") : "";
      return `<button class="sbtn ${cls}" data-m="${m}">${LABEL[m]}</button>`;
    }).join("");
    leftTabs.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => { heroState.leftMethod = b.dataset.m; loadHeroVideos(false); });
    });

    const rightTabs = document.getElementById("right-method-tabs");
    rightTabs.innerHTML = ALL_METHODS.map((m) => {
      const cls = m === heroState.rightMethod ? (m === "GenRA" ? "active-ours" : "active") : "";
      return `<button class="sbtn ${cls}" data-m="${m}">${LABEL[m]}</button>`;
    }).join("");
    rightTabs.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => { heroState.rightMethod = b.dataset.m; loadHeroVideos(false); });
    });
  }

  document.getElementById("btn-swap").addEventListener("click", () => {
    const t = heroState.leftMethod;
    heroState.leftMethod = heroState.rightMethod;
    heroState.rightMethod = t;
    loadHeroVideos(false);
  });

  document.getElementById("btn-random").addEventListener("click", () => {
    const a = ALL_METHODS[Math.floor(Math.random() * ALL_METHODS.length)];
    const rest = ALL_METHODS.filter((x) => x !== a);
    const b = rest[Math.floor(Math.random() * rest.length)];
    heroState.leftMethod = a;
    heroState.rightMethod = b;
    loadHeroVideos(false);
  });

  function resetRoi() {
    const [rx, ry, rw, rh] = DATA.hero[heroState.seqIdx].roi;
    const w = Math.min(0.42, Math.max(0.28, rw * 0.85));
    const cx = rx + rw / 2, cy = ry + rh / 2;
    heroState.roi = {
      x: Math.max(0, Math.min(1 - w, cx - w / 2)),
      y: Math.max(0, Math.min(1 - w, cy - w / 2)),
      w, h: w,
    };
  }

  // Subtle drag-to-pan directly inside either zoomed crop below (zero overlay on main video)
  [loupeLeft, loupeRight].forEach((cv) => {
    let panning = false, lastX = 0, lastY = 0;
    cv.addEventListener("pointerdown", (e) => { panning = true; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", (e) => {
      if (!panning) return;
      const r = cv.getBoundingClientRect();
      const dx = ((e.clientX - lastX) / r.width) * heroState.roi.w;
      const dy = ((e.clientY - lastY) / r.height) * heroState.roi.h;
      lastX = e.clientX; lastY = e.clientY;
      heroState.roi.x = Math.max(0, Math.min(1 - heroState.roi.w, heroState.roi.x - dx));
      heroState.roi.y = Math.max(0, Math.min(1 - heroState.roi.h, heroState.roi.y - dy));
    });
    cv.addEventListener("pointerup", () => { panning = false; });
    cv.addEventListener("dblclick", resetRoi);
  });

  function updateSplit(pct) {
    heroState.splitPct = Math.max(2, Math.min(98, pct));
    vidLeft.style.clipPath = `inset(0 ${100 - heroState.splitPct}% 0 0)`;
    curtainLine.style.left = `${heroState.splitPct}%`;
    splitHandle.style.left = `${heroState.splitPct}%`;
  }

  function fmtBadge(mKey, m) {
    if (mKey === "GT") return `<b>Ground Truth</b><code>1080p Reference</code>`;
    const tag = mKey === "GenRA" ? "GenRA (Ours)" : m.label;
    return `<b>${tag}</b><code>${m.bpp.toFixed(4)} bpp · LPIPS ${m.lpips.toFixed(3)}</code>`;
  }

  function updateBadges() {
    const seq = DATA.hero[heroState.seqIdx];
    const lm = seq.methods[heroState.leftMethod];
    const rm = seq.methods[heroState.rightMethod];

    const bl = document.getElementById("badge-left");
    const br = document.getElementById("badge-right");
    bl.innerHTML = fmtBadge(heroState.leftMethod, lm);
    br.innerHTML = fmtBadge(heroState.rightMethod, rm);
    bl.classList.toggle("is-ours", heroState.leftMethod === "GenRA");
    br.classList.toggle("is-ours", heroState.rightMethod === "GenRA");
  }

  let loadedLeftKey = "";
  let loadedRightKey = "";

  function loadHeroVideos(resetTime) {
    renderHeroControls();
    updateBadges();
    const seq = DATA.hero[heroState.seqIdx];
    const lm = seq.methods[heroState.leftMethod];
    const rm = seq.methods[heroState.rightMethod];
    const t = resetTime ? 0 : (vidRight.currentTime || vidLeft.currentTime || 0);

    const keyL = `${seq.id}::${heroState.leftMethod}`;
    const keyR = `${seq.id}::${heroState.rightMethod}`;
    const needL = loadedLeftKey !== keyL;
    const needR = loadedRightKey !== keyR;
    if (!needL && !needR) return;

    vidLeft.pause();
    vidRight.pause();

    let ready = (needL ? 0 : 1) + (needR ? 0 : 1);
    const onReady = () => {
      if (++ready >= 2) {
        vidLeft.currentTime = t;
        vidRight.currentTime = t;
        vidLeft.playbackRate = heroState.speed;
        vidRight.playbackRate = heroState.speed;
        if (heroState.playing) {
          vidLeft.play().catch(() => {});
          vidRight.play().catch(() => {});
        }
      }
    };

    if (needL) {
      loadedLeftKey = keyL;
      vidLeft.src = lm.video;
      vidLeft.addEventListener("loadeddata", onReady, { once: true });
      vidLeft.load();
    }
    if (needR) {
      loadedRightKey = keyR;
      vidRight.src = rm.video;
      vidRight.addEventListener("loadeddata", onReady, { once: true });
      vidRight.load();
    }
  }

  let dragCurtain = false;
  const moveSplit = (e) => { const r = stage.getBoundingClientRect(); updateSplit(((e.clientX - r.left) / r.width) * 100); };
  splitHandle.addEventListener("pointerdown", (e) => { e.stopPropagation(); dragCurtain = true; splitHandle.setPointerCapture(e.pointerId); });
  splitHandle.addEventListener("pointermove", (e) => { if (dragCurtain) moveSplit(e); });
  splitHandle.addEventListener("pointerup", () => { dragCurtain = false; });
  stage.addEventListener("pointerdown", (e) => { if (e.target === splitHandle) return; dragCurtain = true; moveSplit(e); stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", (e) => { if (dragCurtain) moveSplit(e); });
  stage.addEventListener("pointerup", () => { dragCurtain = false; });

  function setPlaying(p) {
    heroState.playing = p;
    if (p) {
      vidLeft.currentTime = vidRight.currentTime;
      vidLeft.play().catch(() => {});
      vidRight.play().catch(() => {});
      btnPlay.textContent = "❚❚"; btnPlay.classList.add("active");
    } else {
      vidLeft.pause(); vidRight.pause();
      btnPlay.textContent = "▶"; btnPlay.classList.remove("active");
    }
  }
  btnPlay.addEventListener("click", () => setPlaying(!heroState.playing));

  function seekFrame(f) {
    const maxF = Number(scrubber.max) || 95;
    const c = Math.max(0, Math.min(maxF, f));
    const t = (c + 0.15) / 24;
    vidLeft.currentTime = t; vidRight.currentTime = t;
    scrubber.value = c;
    frameReadout.textContent = `${String(c + 1).padStart(2, "0")}/${maxF + 1}`;
  }
  document.getElementById("btn-step-back").addEventListener("click", () => {
    setPlaying(false); const m = Number(scrubber.max) + 1;
    seekFrame((Math.floor((vidRight.currentTime || 0) * 24) - 1 + m) % m);
  });
  document.getElementById("btn-step-fwd").addEventListener("click", () => {
    setPlaying(false); const m = Number(scrubber.max) + 1;
    seekFrame((Math.floor((vidRight.currentTime || 0) * 24) + 1) % m);
  });
  scrubber.addEventListener("input", () => { setPlaying(false); seekFrame(Number(scrubber.value)); });
  document.querySelectorAll(".speed-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".speed-btn").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    heroState.speed = Number(b.dataset.speed);
    vidLeft.playbackRate = heroState.speed; vidRight.playbackRate = heroState.speed;
  }));

  function heroLoop() {
    if (vidRight.readyState >= 2 && vidLeft.readyState >= 2) {
      if (heroState.playing && Math.abs(vidLeft.currentTime - vidRight.currentTime) > 0.04) {
        vidLeft.currentTime = vidRight.currentTime;
      }
      const maxF = Math.max(1, Math.round((vidRight.duration || 4) * 24) - 1);
      if (Number(scrubber.max) !== maxF) scrubber.max = maxF;
      if (heroState.playing) {
        const cf = Math.min(maxF, Math.floor((vidRight.currentTime || 0) * 24));
        scrubber.value = cf;
        frameReadout.textContent = `${String(cf + 1).padStart(2, "0")}/${maxF + 1}`;
      }
      const vw = vidRight.videoWidth || 640, vh = vidRight.videoHeight || 360;
      const { x, y, w, h } = heroState.roi;
      lCtx.drawImage(vidLeft, x * vw, y * vh, w * vw, h * vh, 0, 0, loupeLeft.width, loupeLeft.height);
      rCtx.drawImage(vidRight, x * vw, y * vh, w * vw, h * vh, 0, 0, loupeRight.width, loupeRight.height);
    }
    requestAnimationFrame(heroLoop);
  }
  resetRoi(); updateSplit(50); loadHeroVideos(true); requestAnimationFrame(heroLoop);

  /* =========================================================================
     2. LAB A: LAMBDA KNOB (Warm Gallery Print Aesthetic)
     ========================================================================= */
  const lamState = { idx: 2, scene: "Jockey", showGT: false, sweep: null };
  const beeCanvas = document.getElementById("beeswarm-canvas");
  const beeCtx = beeCanvas.getContext("2d");
  const jitters = Array.from({ length: 360 }, (_, i) => {
    const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return (s - Math.floor(s)) - 0.5;
  });
  let curBits = DATA.lambdaLab.levels[lamState.idx].samples.slice().sort((a, b) => a - b);
  let tgtBits = curBits.slice();

  function updateLambda() {
    const lv = DATA.lambdaLab.levels[lamState.idx];
    const sc = lv.scenes[lamState.scene], gt = DATA.lambdaLab.gt[lamState.scene];
    document.getElementById("lambda-readout").textContent = `λ = ${lv.lambda}`;
    document.getElementById("lambda-ticks").innerHTML = DATA.lambdaLab.levels
      .map((x, i) => `<span class="${i === lamState.idx ? "on" : ""}">${x.lambda}</span>`)
      .join("");
    document.getElementById("stat-cond").innerHTML = `${lv.cond_cost.toFixed(2)} <span class="unit">bits/token</span>`;
    document.getElementById("bar-cond").style.width = `${(lv.cond_cost / 6.5) * 100}%`;
    document.getElementById("stat-top1").textContent = `${lv.top1_acc.toFixed(1)}%`;
    document.getElementById("bar-top1").style.width = `${lv.top1_acc}%`;
    document.getElementById("stat-perp").textContent = lv.perplexity >= 100 ? lv.perplexity.toFixed(0) : lv.perplexity.toFixed(1);
    document.getElementById("bar-perp").style.width = `${(Math.log2(lv.perplexity) / 12) * 100}%`;
    document.getElementById("stat-util").textContent = `${lv.utilization.toFixed(1)}%`;
    document.getElementById("bar-util").style.width = `${lv.utilization}%`;
    document.getElementById("beeswarm-summary").textContent = `mean ${lv.cond_cost.toFixed(2)} · med ${lv.median_bits.toFixed(2)}`;

    document.getElementById("lambda-main-img").src = lamState.showGT ? gt.img : sc.img;
    document.getElementById("lambda-gt-zoom").src = gt.zoom;
    document.getElementById("lambda-recon-zoom").src = sc.zoom;
    document.getElementById("lambda-zoom-stat").textContent = `LPIPS ${sc.lpips.toFixed(3)}`;
    document.getElementById("lambda-img-badge").textContent = lamState.showGT
      ? `Original · ${lamState.scene}`
      : `${sc.bpp.toFixed(4)} bpp · LPIPS ${sc.lpips.toFixed(3)}`;

    tgtBits = lv.samples.slice().sort((a, b) => a - b);
    if (curBits.length !== tgtBits.length) curBits = tgtBits.slice();
  }

  function drawBee() {
    for (let i = 0; i < tgtBits.length; i++) curBits[i] += (tgtBits[i] - curBits[i]) * 0.16;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = beeCanvas.getBoundingClientRect();
    if (rect.width > 0) {
      const w = Math.round(rect.width * dpr), h = Math.round(200 * dpr);
      if (beeCanvas.width !== w || beeCanvas.height !== h) { beeCanvas.width = w; beeCanvas.height = h; }
    }
    const W = beeCanvas.width, H = beeCanvas.height;
    const pL = 22 * dpr, pR = 14 * dpr, pT = 18 * dpr, pB = 26 * dpr, pw = W - pL - pR, ph = H - pT - pB;
    beeCtx.clearRect(0, 0, W, H);
    const maxB = 16, xOf = (b) => pL + (Math.sqrt(Math.max(0, Math.min(maxB, b))) / Math.sqrt(maxB)) * pw;

    beeCtx.font = `${10 * dpr}px monospace`; beeCtx.textAlign = "center";
    [0, 0.25, 1, 2, 4, 8, 12, 16].forEach((t) => {
      const x = xOf(t);
      beeCtx.strokeStyle = "#e5e1d8"; beeCtx.lineWidth = 1 * dpr;
      beeCtx.beginPath(); beeCtx.moveTo(x, pT); beeCtx.lineTo(x, pT + ph); beeCtx.stroke();
      beeCtx.fillStyle = "#8c867c"; beeCtx.fillText(t === 0.25 ? ".25" : String(t), x, H - 8 * dpr);
    });

    const bins = 26, cnt = new Array(bins).fill(0);
    curBits.forEach((b) => { cnt[Math.min(bins - 1, Math.floor((Math.sqrt(Math.max(0, Math.min(maxB, b))) / Math.sqrt(maxB)) * bins))]++; });
    const maxC = Math.max(1, ...cnt), midY = pT + ph * 0.52;

    // Soft warm violin density backdrop
    beeCtx.beginPath();
    for (let b = 0; b < bins; b++) {
      const x = pL + ((b + 0.5) / bins) * pw;
      const half = (cnt[b] / maxC) * (ph * 0.44);
      if (b === 0) beeCtx.moveTo(x, midY - half); else beeCtx.lineTo(x, midY - half);
    }
    for (let b = bins - 1; b >= 0; b--) {
      const x = pL + ((b + 0.5) / bins) * pw;
      const half = (cnt[b] / maxC) * (ph * 0.44);
      beeCtx.lineTo(x, midY + half);
    }
    beeCtx.closePath();
    beeCtx.fillStyle = "rgba(184, 80, 53, 0.06)";
    beeCtx.fill();

    for (let i = 0; i < curBits.length; i++) {
      const b = curBits[i];
      const idx = Math.min(bins - 1, Math.floor((Math.sqrt(Math.max(0, Math.min(maxB, b))) / Math.sqrt(maxB)) * bins));
      const sp = (cnt[idx] / maxC) * (ph * 0.42);
      const x = xOf(b), y = midY + jitters[i] * 2 * Math.max(4.5 * dpr, sp);
      beeCtx.fillStyle = b < 0.5 ? "rgba(46, 111, 94, 0.84)" : b < 4 ? "rgba(76, 115, 128, 0.78)" : "rgba(184, 80, 53, 0.78)";
      beeCtx.beginPath(); beeCtx.arc(x, y, 2.35 * dpr, 0, Math.PI * 2); beeCtx.fill();
    }

    const lv = DATA.lambdaLab.levels[lamState.idx], mx = xOf(lv.cond_cost);
    beeCtx.strokeStyle = "#1c1b19"; beeCtx.lineWidth = 1.4 * dpr; beeCtx.setLineDash([4 * dpr, 3 * dpr]);
    beeCtx.beginPath(); beeCtx.moveTo(mx, pT); beeCtx.lineTo(mx, pT + ph); beeCtx.stroke(); beeCtx.setLineDash([]);
    beeCtx.fillStyle = "#1c1b19"; beeCtx.textAlign = "left";
    beeCtx.fillText(`Mean ${lv.cond_cost.toFixed(2)}`, Math.min(mx + 6 * dpr, W - 82 * dpr), pT + 10 * dpr);
    requestAnimationFrame(drawBee);
  }

  document.getElementById("lambda-slider").addEventListener("input", (e) => { lamState.idx = Number(e.target.value); updateLambda(); });
  document.querySelectorAll("#lambda-scene-tabs button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#lambda-scene-tabs button").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); lamState.scene = b.dataset.scene; updateLambda();
  }));
  const holdBtn = document.getElementById("btn-hold-gt");
  holdBtn.addEventListener("pointerdown", () => { lamState.showGT = true; updateLambda(); });
  window.addEventListener("pointerup", () => { if (lamState.showGT) { lamState.showGT = false; updateLambda(); } });
  document.getElementById("btn-lambda-sweep").addEventListener("click", (e) => {
    if (lamState.sweep) { clearInterval(lamState.sweep); lamState.sweep = null; e.currentTarget.textContent = "▶ Sweep"; e.currentTarget.classList.remove("active"); }
    else {
      e.currentTarget.textContent = "❚❚ Stop"; e.currentTarget.classList.add("active");
      lamState.sweep = setInterval(() => {
        lamState.idx = (lamState.idx + 1) % DATA.lambdaLab.levels.length;
        document.getElementById("lambda-slider").value = lamState.idx; updateLambda();
      }, 1300);
    }
  });
  updateLambda(); requestAnimationFrame(drawBee);

  /* =========================================================================
     3. LAB B: ENTROPY MODEL SIMULATOR (Warm Gallery Editorial Canvas)
     ========================================================================= */
  const entCanvas = document.getElementById("entropy-canvas");
  const entCtx = entCanvas.getContext("2d");
  const entState = { step: 0, playing: true, raster: false, hover: null, last: performance.now() };
  let entCells = [];
  const cellG = (r, c) => (r % 2) * 2 + (c % 2);
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function syncEntBtns() {
    document.querySelectorAll("#entropy-step-btns button").forEach((b) => {
      b.classList.toggle("active-ours", !entState.raster && Number(b.dataset.step) === entState.step);
    });
  }

  function drawEnt(now) {
    if (entState.playing && now - entState.last > (entState.raster ? 230 : 1150)) {
      entState.last = now; entState.step = (entState.step + 1) % (entState.raster ? 16 : 4); syncEntBtns();
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = entCanvas.getBoundingClientRect();
    if (rect.width > 0) {
      const w = Math.round(rect.width * dpr), h = Math.round(340 * dpr);
      if (entCanvas.width !== w || entCanvas.height !== h) { entCanvas.width = w; entCanvas.height = h; }
    }
    const W = entCanvas.width, H = entCanvas.height;
    entCtx.clearRect(0, 0, W, H);

    const memW = Math.min(138 * dpr, W * 0.16);
    const gap = Math.min(40 * dpr, W * 0.045);
    const fSize = Math.min((W - memW - gap * 2 - 40 * dpr) / 2, H - 72 * dpr);
    const totalW = memW + gap * 2 + fSize * 2;
    const startX = (W - totalW) / 2;

    const memX = startX, memY = 40 * dpr, memH = fSize;
    const f1X = memX + memW + gap, f2X = f1X + fSize + gap, fY = 40 * dpr;

    // 1) Global Memory Bank
    entCtx.fillStyle = "#ffffff"; entCtx.strokeStyle = "rgba(181, 128, 45, 0.55)"; entCtx.lineWidth = 1.4 * dpr;
    rr(entCtx, memX, memY, memW, memH, 10 * dpr); entCtx.fill(); entCtx.stroke();
    entCtx.fillStyle = "#9a6b20"; entCtx.font = `600 ${10.5 * dpr}px monospace`; entCtx.textAlign = "center";
    entCtx.fillText("GLOBAL MEMORY", memX + memW / 2, memY - 11 * dpr);

    const slots = 6, sGap = 6 * dpr, sH = (memH - 36 * dpr - sGap * (slots - 1)) / slots, anchors = [];
    for (let s = 0; s < slots; s++) {
      const sy = memY + 12 * dpr + s * (sH + sGap);
      entCtx.fillStyle = `rgba(181, 128, 45, ${0.10 + (s / slots) * 0.22})`;
      rr(entCtx, memX + 10 * dpr, sy, memW - 20 * dpr, sH, 5 * dpr); entCtx.fill();
      entCtx.fillStyle = "#6e4d17"; entCtx.font = `500 ${9.5 * dpr}px monospace`;
      entCtx.fillText(`Frame t−${slots - s}`, memX + memW / 2, sy + sH * 0.64);
      anchors.push({ x: memX + memW - 6 * dpr, y: sy + sH / 2 });
    }
    entCtx.fillStyle = "#8c867c"; entCtx.font = `${9 * dpr}px monospace`;
    entCtx.fillText("512-slot FIFO", memX + memW / 2, memY + memH - 8 * dpr);

    const wGap = 10 * dpr, wSize = (fSize - wGap) / 2, cGap = 3.5 * dpr, cSize = (wSize - 12 * dpr - cGap * 3) / 4;
    const focusWin = entState.hover ? { r: entState.hover.wr, c: entState.hover.wc } : { r: 0, c: 1 };

    // 2) Frame t-1
    entCtx.fillStyle = "#57534e"; entCtx.font = `600 ${10.5 * dpr}px monospace`;
    entCtx.fillText("FRAME t−1 (DECODED)", f1X + fSize / 2, fY - 11 * dpr);
    const f1C = {};
    for (let wr = 0; wr < 2; wr++) for (let wc = 0; wc < 2; wc++) {
      const wx = f1X + wc * (wSize + wGap), wy = fY + wr * (wSize + wGap), match = wr === focusWin.r && wc === focusWin.c;
      entCtx.fillStyle = "#ffffff";
      entCtx.strokeStyle = match ? "#2e6f5e" : "#e5e1d8"; entCtx.lineWidth = (match ? 1.8 : 1) * dpr;
      rr(entCtx, wx, wy, wSize, wSize, 8 * dpr); entCtx.fill(); entCtx.stroke();
      f1C[`${wr},${wc}`] = { x: wx + wSize / 2, y: wy + wSize / 2 };
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        entCtx.fillStyle = match ? "rgba(46, 111, 94, 0.42)" : "#eae6de";
        rr(entCtx, wx + 6 * dpr + c * (cSize + cGap), wy + 6 * dpr + r * (cSize + cGap), cSize, cSize, 3.5 * dpr); entCtx.fill();
      }
    }

    // 3) Frame t
    entCtx.fillStyle = "#b85035"; entCtx.font = `600 ${10.5 * dpr}px monospace`;
    entCtx.fillText(entState.raster ? `FRAME t · RASTER ${entState.step + 1}/16` : `FRAME t · STEP ${entState.step}/3 (G${entState.step})`, f2X + fSize / 2, fY - 11 * dpr);
    entCells = []; let focusPt = null;
    for (let wr = 0; wr < 2; wr++) for (let wc = 0; wc < 2; wc++) {
      const wx = f2X + wc * (wSize + wGap), wy = fY + wr * (wSize + wGap), isF = wr === focusWin.r && wc === focusWin.c;
      entCtx.fillStyle = "#ffffff"; entCtx.strokeStyle = isF ? "rgba(184, 80, 53, 0.55)" : "#e5e1d8"; entCtx.lineWidth = (isF ? 1.6 : 1) * dpr;
      rr(entCtx, wx, wy, wSize, wSize, 8 * dpr); entCtx.fill(); entCtx.stroke();
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const cx = wx + 6 * dpr + c * (cSize + cGap), cy = wy + 6 * dpr + r * (cSize + cGap);
        const g = cellG(r, c), idx16 = r * 4 + c;
        let st = "future";
        if (entState.raster) { if (idx16 < entState.step) st = "decoded"; else if (idx16 === entState.step) st = "active"; }
        else { if (g < entState.step) st = "decoded"; else if (g === entState.step) st = "active"; }
        entCtx.fillStyle = st === "active" ? "#b85035" : st === "decoded" ? (isF ? "#2e6f5e" : "rgba(46, 111, 94, 0.45)") : "#efece6";
        rr(entCtx, cx, cy, cSize, cSize, 3.5 * dpr); entCtx.fill();
        entCtx.fillStyle = st === "future" ? "#9c958a" : "#ffffff";
        entCtx.font = `600 ${9 * dpr}px monospace`;
        entCtx.fillText(entState.raster ? String(idx16) : `G${g}`, cx + cSize / 2, cy + cSize * 0.65);
        entCells.push({ wr, wc, r, c, x: cx, y: cy, s: cSize });
        if (entState.hover && entState.hover.wr === wr && entState.hover.wc === wc && entState.hover.r === r && entState.hover.c === c) focusPt = { x: cx + cSize / 2, y: cy + cSize / 2 };
        else if (!entState.hover && isF && st === "active" && !focusPt) focusPt = { x: cx + cSize / 2, y: cy + cSize / 2 };
      }
    }

    if (focusPt) {
      entCtx.strokeStyle = "#1c1b19"; entCtx.lineWidth = 1.8 * dpr;
      entCtx.beginPath(); entCtx.arc(focusPt.x, focusPt.y, cSize * 0.62, 0, Math.PI * 2); entCtx.stroke();
      const srcL = f1C[`${focusWin.r},${focusWin.c}`];
      entCtx.strokeStyle = "rgba(46, 111, 94, 0.85)"; entCtx.lineWidth = 1.8 * dpr; entCtx.setLineDash([5 * dpr, 4 * dpr]);
      entCtx.beginPath(); entCtx.moveTo(srcL.x, srcL.y); entCtx.quadraticCurveTo((srcL.x + focusPt.x) / 2, Math.min(srcL.y, focusPt.y) - 26 * dpr, focusPt.x, focusPt.y); entCtx.stroke();
      [1, 3, 5].forEach((si) => {
        const a = anchors[si];
        entCtx.strokeStyle = "rgba(181, 128, 45, 0.65)"; entCtx.lineWidth = 1.4 * dpr;
        entCtx.beginPath(); entCtx.moveTo(a.x, a.y); entCtx.bezierCurveTo(a.x + 90 * dpr, H - 8 * dpr, focusPt.x - 80 * dpr, H - 8 * dpr, focusPt.x, focusPt.y); entCtx.stroke();
      });
      entCtx.setLineDash([]);
    }
    requestAnimationFrame(drawEnt);
  }

  document.querySelectorAll("#entropy-step-btns button").forEach((b) => b.addEventListener("click", () => {
    entState.raster = false; entState.playing = false; entState.step = Number(b.dataset.step);
    document.getElementById("btn-ent-play").textContent = "▶"; document.getElementById("btn-ent-play").classList.remove("active");
    document.getElementById("btn-ent-raster").textContent = "4-Group Parallel"; syncEntBtns();
  }));
  document.getElementById("btn-ent-play").addEventListener("click", (e) => {
    entState.playing = !entState.playing; e.currentTarget.textContent = entState.playing ? "❚❚" : "▶"; e.currentTarget.classList.toggle("active", entState.playing);
  });
  document.getElementById("btn-ent-raster").addEventListener("click", (e) => {
    entState.raster = !entState.raster; entState.step = 0;
    e.currentTarget.textContent = entState.raster ? "Raster (64-step)" : "4-Group Parallel"; e.currentTarget.classList.toggle("active", entState.raster); syncEntBtns();
  });
  entCanvas.addEventListener("pointermove", (e) => {
    const r = entCanvas.getBoundingClientRect(), dpr = entCanvas.width / r.width;
    const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr;
    entState.hover = entCells.find((c) => mx >= c.x && mx <= c.x + c.s && my >= c.y && my <= c.y + c.s) || null;
  });
  entCanvas.addEventListener("pointerleave", () => { entState.hover = null; });
  requestAnimationFrame(drawEnt);

  /* =========================================================================
     4. BIBTEX COPY
     ========================================================================= */
  document.getElementById("btn-copy-bib").addEventListener("click", (e) => {
    navigator.clipboard?.writeText(document.getElementById("bibtex-text").textContent);
    e.currentTarget.textContent = "Copied";
    setTimeout(() => (e.currentTarget.textContent = "Copy"), 1500);
  });
})();
