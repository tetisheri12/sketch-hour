(() => {
'use strict';

/* ============================================================================
 * Sketch Hour Studio Analyzer
 * Client-side Composition Style Detector, Palette + RYB Color Wheel Checker,
 * Procreate .swatches exporter, and Texture / Procreate Brush Asset Generator.
 * ============================================================================ */

const PHI = (1 + Math.sqrt(5)) / 2;
const RYB_STOPS = [[0, 0], [30, 60], [60, 120], [120, 180], [210, 240], [270, 300], [360, 360]];

function rybDeg(h) {
  h = ((h % 360) + 360) % 360;
  for (let i = 0; i < RYB_STOPS.length - 1; i++) {
    const [a0, b0] = RYB_STOPS[i], [a1, b1] = RYB_STOPS[i + 1];
    if (h <= a1) return b0 + (h - a0) / (a1 - a0) * (b1 - b0);
  }
  return 0;
}
function rgbDeg(ryb) {
  ryb = ((ryb % 360) + 360) % 360;
  for (let i = 0; i < RYB_STOPS.length - 1; i++) {
    const [a0, b0] = RYB_STOPS[i], [a1, b1] = RYB_STOPS[i + 1];
    if (ryb <= b1) return a0 + (ryb - b0) / (b1 - b0) * (a1 - a0);
  }
  return 0;
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function rgbToHsb(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, b: max, l: (max + min) / 2 };
}

function sampleImageData(img, maxSide) {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const k = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(16, Math.round(w0 * k)), h = Math.max(16, Math.round(h0 * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data, canvas: c };
}

/* ---------- 1. COMPOSITION STYLE DETECTOR ---------- */
function analyzeComposition(img) {
  const { w, h, data } = sampleImageData(img, 160);
  const n = w * h;
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat[i] = mx > 0 ? (mx - mn) / mx : 0;
  }

  // Sobel edges + orientation + saliency
  const mag = new Float32Array(n);
  const sal = new Float32Array(n);
  let eHoriz = 0, eVert = 0, eDiag1 = 0, eDiag2 = 0, eTotal = 0;
  let wSum = 0, fxSum = 0, fySum = 0;
  let leftW = 0, rightW = 0, topW = 0, botW = 0;
  let maxSal = 0, peakX = 0.5, peakY = 0.5;

  // Grid energy accumulators (3x3 + center)
  let centerE = 0, thirdsE = 0, phiE = 0, diagE = 0, triE = 0, triOutE = 0;
  const phi1 = 1 / PHI, phi0 = 1 - phi1; // ~0.382, ~0.618

  for (let y = 1; y < h - 1; y++) {
    const ny = y / h;
    for (let x = 1; x < w - 1; x++) {
      const nx = x / w;
      const i = y * w + x;
      const gx = -lum[i - w - 1] + lum[i - w + 1] - 2 * lum[i - 1] + 2 * lum[i + 1] - lum[i + w - 1] + lum[i + w + 1];
      const gy = -lum[i - w - 1] - 2 * lum[i - w] - lum[i - w + 1] + lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1];
      const m = Math.hypot(gx, gy);
      mag[i] = m;
      const s = m * (0.65 + 0.7 * sat[i]);
      sal[i] = s;

      if (m > 22) {
        const ang = ((Math.atan2(gy, gx) * 180 / Math.PI) + 180) % 180;
        // Edge tangent is perpendicular to gradient
        const tang = (ang + 90) % 180;
        if (tang < 22.5 || tang >= 157.5) eHoriz += m;
        else if (tang >= 67.5 && tang < 112.5) eVert += m;
        else if (tang >= 22.5 && tang < 67.5) eDiag1 += m;
        else eDiag2 += m;
        eTotal += m;
      }

      wSum += s;
      fxSum += nx * s;
      fySum += ny * s;
      if (nx < 0.5) leftW += s; else rightW += s;
      if (ny < 0.5) topW += s; else botW += s;

      // Center radial weight
      const dc = Math.hypot(nx - 0.5, ny - 0.5);
      if (dc < 0.24) centerE += s;

      // Rule of thirds lines & power points
      const d3x = Math.min(Math.abs(nx - 1 / 3), Math.abs(nx - 2 / 3));
      const d3y = Math.min(Math.abs(ny - 1 / 3), Math.abs(ny - 2 / 3));
      if (d3x < 0.06 || d3y < 0.06) thirdsE += s * (d3x < 0.08 && d3y < 0.08 ? 1.55 : 0.85);

      // Golden ratio / spiral intersections
      const dpx = Math.min(Math.abs(nx - phi0), Math.abs(nx - phi1));
      const dpy = Math.min(Math.abs(ny - phi0), Math.abs(ny - phi1));
      if (dpx < 0.07 && dpy < 0.07) phiE += s * 1.8;

      // Diagonal bands
      const dd1 = Math.abs(ny - nx), dd2 = Math.abs(ny - (1 - nx));
      if (Math.min(dd1, dd2) < 0.09) diagE += s;

      // Pyramid / triangular mass (apex top-center, base bottom)
      const halfBase = 0.08 + 0.44 * ny;
      if (Math.abs(nx - 0.5) <= halfBase && ny > 0.12) triE += s; else triOutE += s;
    }
  }

  // Smooth saliency to find strongest focal point
  const block = 8;
  for (let y = block; y < h - block; y += 3) {
    for (let x = block; x < w - block; x += 3) {
      let sum = 0;
      for (let dy = -block; dy <= block; dy += 2) {
        for (let dx = -block; dx <= block; dx += 2) sum += sal[(y + dy) * w + (x + dx)];
      }
      if (sum > maxSal) { maxSal = sum; peakX = x / w; peakY = y / h; }
    }
  }

  // Left-right mirror symmetry score (0..1)
  let symDiff = 0, symCount = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < Math.floor(w / 2); x += 2) {
      symDiff += Math.abs(lum[y * w + x] - lum[y * w + (w - 1 - x)]);
      symCount++;
    }
  }
  const symmetry = Math.max(0, 1 - (symDiff / Math.max(1, symCount)) / 85);

  const safeW = Math.max(1, wSum);
  const safeE = Math.max(1, eTotal);
  const cx = fxSum / safeW, cy = fySum / safeW;
  const focalX = 0.55 * peakX + 0.45 * cx;
  const focalY = 0.55 * peakY + 0.45 * cy;

  const diagShare = (eDiag1 + eDiag2) / safeE;
  const horizShare = eHoriz / safeE;
  const vertShare = eVert / safeE;

  const distCenter = Math.hypot(focalX - 0.5, focalY - 0.5);
  const distThirds = Math.min(
    Math.hypot(focalX - 1 / 3, focalY - 1 / 3), Math.hypot(focalX - 2 / 3, focalY - 1 / 3),
    Math.hypot(focalX - 1 / 3, focalY - 2 / 3), Math.hypot(focalX - 2 / 3, focalY - 2 / 3)
  );
  const distPhi = Math.min(
    Math.hypot(focalX - phi0, focalY - phi0), Math.hypot(focalX - phi1, focalY - phi0),
    Math.hypot(focalX - phi0, focalY - phi1), Math.hypot(focalX - phi1, focalY - phi1)
  );

  const botHeavy = botW / safeW;
  const styles = [
    {
      id: 'thirds',
      guide: 'thirds',
      name: 'Rule of Thirds',
      score: (thirdsE / safeW) * 1.15 + Math.max(0, 0.35 - distThirds) * 1.4 + (horizShare > 0.36 ? 0.16 : 0),
      note: 'Visual weight aligns along the 1/3 lines and off-center power points, creating natural movement.'
    },
    {
      id: 'center',
      guide: 'center',
      name: 'Centered / Symmetrical',
      score: (centerE / safeW) * 1.45 + symmetry * 0.65 + Math.max(0, 0.25 - distCenter) * 1.5,
      note: 'Subject weight anchors near the center with balanced left-to-right symmetry for an iconic feel.'
    },
    {
      id: 'diag',
      guide: 'diag',
      name: 'Diagonal / Dynamic',
      score: diagShare * 1.45 + (diagE / safeW) * 1.15 + (Math.abs(eDiag1 - eDiag2) / safeE) * 0.45,
      note: 'Strong diagonal lines and angled thrust lead the eye dynamically across the frame.'
    },
    {
      id: 'spiral',
      guide: 'spiral',
      name: 'Golden Ratio / Spiral',
      score: (phiE / safeW) * 1.9 + Math.max(0, 0.28 - distPhi) * 1.35 + (1 - symmetry) * 0.22,
      note: 'Focal mass clusters near a golden-section intersection (0.38 / 0.62) with asymmetric breathing room.'
    },
    {
      id: 'tri',
      guide: 'tri',
      name: 'Triangular / Pyramid',
      score: (triE / Math.max(1, triE + triOutE)) * 0.95 + Math.max(0, botHeavy - 0.5) * 1.2 + diagShare * 0.35,
      note: 'A grounded, wider base tapering upward gives the composition stability and a clear apex.'
    },
    {
      id: 'armature',
      guide: 'armature',
      name: 'Dynamic Symmetry',
      score: diagShare * 0.95 + (vertShare + horizShare) * 0.22 + (diagE / safeW) * 0.85,
      note: 'Intersecting diagonals and reciprocals create rhythmic structure across the full rectangle.'
    }
  ];

  styles.sort((a, b) => b.score - a.score);
  const topScore = Math.max(0.01, styles[0].score);
  const sumTop = styles.slice(0, 3).reduce((a, s) => a + s.score, 0);
  styles.forEach((s, idx) => {
    const rel = s.score / topScore;
    s.confidence = idx === 0 ? Math.min(96, Math.max(62, Math.round(55 + (s.score / Math.max(0.01, sumTop)) * 75))) : Math.max(25, Math.round(rel * 82));
  });

  const lrPct = Math.round((leftW / safeW) * 100);
  const tbPct = Math.round((topW / safeW) * 100);
  const balanceText = Math.abs(lrPct - 50) <= 8
    ? 'Balanced left / right'
    : lrPct > 50 ? `Heavier on left (${lrPct}% / ${100 - lrPct}%)` : `Heavier on right (${100 - lrPct}% / ${lrPct}%)`;
  const horizonHint = horizShare > 0.42 ? 'Strong horizontal lines' : vertShare > 0.42 ? 'Strong vertical structure' : diagShare > 0.38 ? 'Strong diagonal flow' : 'Mixed directional flow';

  return {
    primary: styles[0],
    runners: styles.slice(1, 4),
    all: styles,
    focal: { x: focalX, y: focalY },
    balance: balanceText,
    flow: horizonHint,
    symmetry: Math.round(symmetry * 100),
    lrPct, tbPct
  };
}

/* ---------- 2. PALETTE GENERATOR + RYB COLOR WHEEL ---------- */
function generatePalette(img, count = 8) {
  const { w, h, data } = sampleImageData(img, 100);
  const pixels = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    pixels.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (!pixels.length) return { swatches: [], harmony: { title: 'No color data', note: '' }, warmPct: 50 };

  // Deterministic k-means++ seeding so results are stable for the same image
  const k = Math.max(3, Math.min(12, count));
  const centroids = [];
  // Pick darkest-or-most-representative first seed deterministically
  let firstIdx = Math.floor(pixels.length / 2);
  centroids.push(pixels[firstIdx].slice());

  const dist2 = (a, b) => {
    const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
    return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
  };

  while (centroids.length < k) {
    let bestIdx = 0, bestD = -1;
    for (let i = 0; i < pixels.length; i += 2) {
      let minD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = dist2(pixels[i], centroids[c]);
        if (d < minD) minD = d;
      }
      if (minD > bestD) { bestD = minD; bestIdx = i; }
    }
    centroids.push(pixels[bestIdx].slice());
  }

  // 10 iterations of k-means
  const counts = new Int32Array(k);
  const sums = Array.from({ length: k }, () => [0, 0, 0]);
  for (let iter = 0; iter < 10; iter++) {
    counts.fill(0);
    for (let c = 0; c < k; c++) { sums[c][0] = 0; sums[c][1] = 0; sums[c][2] = 0; }
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i];
      let best = 0, bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist2(p, centroids[c]);
        if (d < bestD) { bestD = d; best = c; }
      }
      counts[best]++;
      sums[best][0] += p[0]; sums[best][1] += p[1]; sums[best][2] += p[2];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroids[c][0] = sums[c][0] / counts[c];
        centroids[c][1] = sums[c][1] / counts[c];
        centroids[c][2] = sums[c][2] / counts[c];
      }
    }
  }

  const total = pixels.length;
  let swatches = centroids.map((rgb, idx) => {
    const r = Math.round(rgb[0]), g = Math.round(rgb[1]), b = Math.round(rgb[2]);
    const hsb = rgbToHsb(r, g, b);
    const ryb = rybDeg(hsb.h);
    const hueSlot = hsb.s < 0.14 || hsb.b < 0.12 ? 'n' : Math.round(ryb / 30) % 12;
    const share = counts[idx] / total;
    const isWarm = hsb.s >= 0.14 && (ryb < 165 || ryb >= 315);
    return {
      r, g, b,
      hex: rgbToHex(r, g, b),
      h: hsb.h, s: hsb.s, v: hsb.b, l: hsb.l,
      ryb, hueSlot, share, isWarm,
      role: ''
    };
  }).filter(sw => sw.share > 0.002);

  // Assign human-friendly artist roles
  swatches.sort((a, b) => b.share - a.share);
  const byLum = [...swatches].sort((a, b) => a.l - b.l);
  const bySat = [...swatches].sort((a, b) => b.s - a.s);
  swatches.forEach(sw => {
    if (sw === byLum[0] && sw.l < 0.35) sw.role = 'Deep shadow';
    else if (sw === byLum[byLum.length - 1] && sw.l > 0.72) sw.role = 'Highlight';
    else if (sw === bySat[0] && sw.s > 0.42) sw.role = 'Key accent';
    else if (sw.s < 0.15) sw.role = sw.l < 0.4 ? 'Dark neutral' : sw.l > 0.7 ? 'Light neutral' : 'Neutral';
    else if (sw.l < 0.38) sw.role = 'Shadow';
    else if (sw.l > 0.7) sw.role = 'Tint';
    else sw.role = 'Midtone';
  });

  // Harmony detection on chromatic swatches using RYB angles
  const chrom = swatches.filter(sw => sw.s >= 0.16 && sw.v >= 0.14);
  const angDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  let harmony = { title: 'Neutral / Monochromatic', note: 'Value-driven palette with very restrained saturation.' };
  if (chrom.length === 1) {
    harmony = { title: 'Monochromatic', note: 'Built around one hue family with value and neutral variations.' };
  } else if (chrom.length >= 2) {
    let maxSpan = 0;
    let hasComp = false, hasTriad = false;
    for (let i = 0; i < chrom.length; i++) {
      for (let j = i + 1; j < chrom.length; j++) {
        const d = angDist(chrom[i].ryb, chrom[j].ryb);
        if (d > maxSpan) maxSpan = d;
        if (d >= 150) hasComp = true;
        if (d >= 105 && d <= 135) hasTriad = true;
      }
    }
    if (maxSpan <= 35) harmony = { title: 'Monochromatic', note: 'Tight hue cluster — relies on value contrast and temperature nuance.' };
    else if (maxSpan <= 85) harmony = { title: 'Analogous', note: 'Neighboring hues on the painter’s wheel create a cohesive, harmonious mood.' };
    else if (hasComp && chrom.length <= 3) harmony = { title: 'Complementary', note: 'Opposing warm and cool hues create strong focal contrast.' };
    else if (hasComp) harmony = { title: 'Split-Complementary', note: 'A dominant hue family balanced by contrasting opposites.' };
    else if (hasTriad && chrom.length >= 3) harmony = { title: 'Triadic', note: 'Three spaced hue families give vibrant yet balanced energy.' };
    else harmony = { title: 'Warm / Cool Contrast', note: 'Spans multiple hue families anchored by neutrals.' };
  }

  // Warm/cool is measured over the colored swatches only, weighted by how much of the image each one covers.
  // Gray swatches are left out. chromCount and chromPct say what that population was (SH-11).
  const warmShare = chrom.reduce((a, s) => a + (s.isWarm ? s.share : 0), 0);
  const chromShare = chrom.reduce((a, s) => a + s.share, 0);
  const warmPct = chromShare > 0 ? Math.round((warmShare / chromShare) * 100) : 50;

  return { swatches, harmony, warmPct, chromCount: chrom.length, chromPct: Math.round(chromShare * 100) };
}

function renderPaletteWheelSvg(palette, activeHex, onPick) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    n.append(...kids);
    return n;
  };
  const C = 110, R_OUT = 96, R_IN = 82, R_PLOT = 76;
  const svg = el('svg', { viewBox: '0 0 220 220', class: 'st-pwheel-svg', role: 'img', 'aria-label': 'Palette plotted on painter color wheel' });
  const ang = deg => (deg - 90) * Math.PI / 180;
  const petal = (r0, r1, a0, a1) => {
    const p = (r, a) => `${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`;
    return `M${p(r0, a0)} L${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
  };

  // Subtle concentric saturation rings
  for (const frac of [0.33, 0.66, 1]) {
    svg.append(el('circle', { cx: C, cy: C, r: (R_PLOT * frac).toFixed(1), fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.14', 'stroke-width': '1' }));
  }
  // Crosshair
  svg.append(el('line', { x1: C - R_PLOT, y1: C, x2: C + R_PLOT, y2: C, stroke: 'currentColor', 'stroke-opacity': '0.1', 'stroke-width': '1' }));
  svg.append(el('line', { x1: C, y1: C - R_PLOT, x2: C, y2: C + R_PLOT, stroke: 'currentColor', 'stroke-opacity': '0.1', 'stroke-width': '1' }));

  // 12-hue RYB reference ring
  for (let i = 0; i < 12; i++) {
    const hue = rgbDeg(i * 30) % 360;
    svg.append(el('path', {
      d: petal(R_IN, R_OUT, ang(i * 30 - 15), ang(i * 30 + 15)),
      fill: `hsl(${hue.toFixed(0)} 68% 55%)`,
      stroke: 'var(--surface)',
      'stroke-width': '1.2'
    }));
  }

  // Plot swatch coordinates
  const pts = palette.swatches.map(sw => {
    const a = ang(sw.ryb);
    const r = Math.min(R_PLOT - 4, sw.s * R_PLOT);
    return { sw, x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
  });

  // Harmony polygon connecting chromatic swatches sorted by RYB angle
  const chromPts = pts.filter(p => p.sw.s >= 0.14).sort((a, b) => a.sw.ryb - b.sw.ryb);
  if (chromPts.length >= 2) {
    const d = chromPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + (chromPts.length >= 3 ? ' Z' : '');
    svg.append(el('path', { d, fill: 'currentColor', 'fill-opacity': '0.06', stroke: 'currentColor', 'stroke-opacity': '0.35', 'stroke-width': '1.4', 'stroke-dasharray': '3 3' }));
  }

  // Swatch dots
  for (const p of pts) {
    const rad = Math.max(6, Math.min(13, 6 + Math.sqrt(p.sw.share) * 14));
    const isSel = activeHex === p.sw.hex;
    const g = el('g', { class: 'st-pdot' + (isSel ? ' sel' : ''), tabindex: '0', role: 'button', 'aria-label': `${p.sw.hex} (${p.sw.role})` },
      el('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: (rad + (isSel ? 3 : 0)).toFixed(1), fill: p.sw.hex, stroke: isSel ? 'var(--primary)' : '#ffffff', 'stroke-width': isSel ? '3' : '2' })
    );
    g.addEventListener('click', () => onPick(p.sw));
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p.sw); } });
    svg.append(g);
  }
  return svg;
}

/* ---------- 3. TEXTURE ANALYZER & PROCREATE BRUSH GENERATOR ---------- */
function analyzeTextureAndBrush(img, palette, patchNorm) {
  const { w, h, data, canvas: srcCanvas } = sampleImageData(img, 240);
  const n = w * h;
  const lum = new Float32Array(n);
  let meanL = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    meanL += lum[i];
  }
  meanL /= n;

  // High-frequency grain (Laplacian variance), gradient sharpness, directional anisotropy
  let lapSum = 0, gradSum = 0, sharpEdges = 0, edgeCount = 0;
  let gxAbs = 0, gyAbs = 0, varL = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const dl = lum[i] - meanL;
      varL += dl * dl;
      const lap = Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w]);
      lapSum += lap;
      const gx = Math.abs(lum[i + 1] - lum[i - 1]);
      const gy = Math.abs(lum[i + w] - lum[i - w]);
      const g = Math.hypot(gx, gy);
      gradSum += g;
      gxAbs += gx; gyAbs += gy;
      if (g > 18) { edgeCount++; if (g > 55) sharpEdges++; }
    }
  }
  const inner = Math.max(1, (w - 2) * (h - 2));
  const grainScore = Math.min(100, Math.round((lapSum / inner) * 3.2));
  const sharpness = Math.min(100, Math.round((sharpEdges / Math.max(1, edgeCount)) * 110));
  const contrast = Math.min(100, Math.round(Math.sqrt(varL / inner) * 1.45));
  const anisotropy = Math.round(Math.abs(gxAbs - gyAbs) / Math.max(1, gxAbs + gyAbs) * 100);

  let profile;
  if (grainScore >= 46 && sharpness < 45) {
    profile = {
      name: 'Charcoal / Soft Pastel',
      shapeKind: 'chalk',
      summary: 'High surface grain with soft, powdery transitions.',
      builtin: ['6B Pencil', 'Vine Charcoal', 'Soft Pastel'],
      settings: { Spacing: '12%', Jitter: '18%', 'Grain Scale': '38%', 'Grain Depth': '72%', 'Wet Mix / Dilution': '0%', Rendering: 'Intense Glaze', 'Pressure Taper': '35%' }
    };
  } else if (grainScore >= 32 && sharpness >= 45) {
    profile = {
      name: 'Painterly Impasto / Bristle',
      shapeKind: 'bristle',
      summary: 'Visible brushwork texture with crisp, confident edge accents.',
      builtin: ['Nikko Rull', 'Turpentine', 'Oil Paint'],
      settings: { Spacing: '9%', Jitter: '6%', 'Grain Scale': '26%', 'Grain Depth': '58%', 'Wet Mix / Dilution': '28%', Rendering: 'Intense Blending', 'Pressure Taper': '20%' }
    };
  } else if (sharpness >= 58 && grainScore < 32) {
    profile = {
      name: 'Crisp Ink & Wash',
      shapeKind: 'ink',
      summary: 'Clean, decisive edges with controlled tonal shapes.',
      builtin: ['Dry Ink', 'Studio Pen', 'Syrup'],
      settings: { Spacing: '4%', Jitter: '2%', 'Grain Scale': '20%', 'Grain Depth': '25%', 'Wet Mix / Dilution': '10%', Rendering: 'Light Glaze', 'Pressure Taper': '55%' }
    };
  } else if (grainScore >= 20) {
    profile = {
      name: 'Textured Gouache / Dry Brush',
      shapeKind: 'flat',
      summary: 'Balanced paper tooth with opaque, painterly edge control.',
      builtin: ['Gouache', 'Flat Brush', 'Oberon'],
      settings: { Spacing: '10%', Jitter: '8%', 'Grain Scale': '32%', 'Grain Depth': '48%', 'Wet Mix / Dilution': '18%', Rendering: 'Uniform Blending', 'Pressure Taper': '25%' }
    };
  } else {
    profile = {
      name: 'Soft Airbrush / Smooth Digital',
      shapeKind: 'soft',
      summary: 'Smooth tonal gradients with minimal surface tooth.',
      builtin: ['Soft Brush', 'Round Brush', 'Soft Airbrush'],
      settings: { Spacing: '8%', Jitter: '0%', 'Grain Scale': '18%', 'Grain Depth': '15%', 'Wet Mix / Dilution': '35%', Rendering: 'Uniform Blending', 'Pressure Taper': '40%' }
    };
  }

  const shapeCanvas = buildBrushShapeCanvas(profile.shapeKind, 512);
  const grainRes = buildSeamlessGrainCanvas(srcCanvas, 512, grainScore, patchNorm);
  const accent = (palette && palette.swatches && palette.swatches.find(s => s.l > 0.15 && s.l < 0.8)) || { hex: '#4B5563' };
  const previewCanvas = buildStrokePreviewCanvas(shapeCanvas, grainRes.canvas, accent.hex, profile.shapeKind);

  return {
    profile,
    metrics: { grain: grainScore, sharpness, contrast, anisotropy },
    srcCanvas,
    patchRect: grainRes.patchRect,
    shapeCanvas,
    grainCanvas: grainRes.canvas,
    previewCanvas
  };
}

function updateTexturePatch(tex, palette, patchNorm) {
  if (!tex || !tex.srcCanvas) return tex;
  const grainRes = buildSeamlessGrainCanvas(tex.srcCanvas, 512, tex.metrics.grain, patchNorm);
  const accent = (palette && palette.swatches && palette.swatches.find(s => s.l > 0.15 && s.l < 0.8)) || { hex: '#4B5563' };
  tex.patchRect = grainRes.patchRect;
  tex.grainCanvas = grainRes.canvas;
  tex.previewCanvas = buildStrokePreviewCanvas(tex.shapeCanvas, grainRes.canvas, accent.hex, tex.profile.shapeKind);
  return tex;
}

function buildBrushShapeCanvas(kind, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  // Procreate Shape Source: black background = transparent, white = opaque paint
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2, cy = size / 2;
  // Deterministic PRNG
  let seed = kind.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 17);
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  if (kind === 'soft') {
    const g = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.44);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'ink') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 0.38, size * 0.32, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // Tiny organic edge roughness
    ctx.fillStyle = '#000000';
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2;
      const rx = cx + Math.cos(a) * size * (0.34 + rnd() * 0.06);
      const ry = cy + Math.sin(a) * size * (0.29 + rnd() * 0.06);
      ctx.beginPath(); ctx.arc(rx, ry, size * (0.008 + rnd() * 0.014), 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'bristle' || kind === 'flat') {
    // Flat / painterly bristle dab
    const count = kind === 'bristle' ? 180 : 120;
    for (let i = 0; i < count; i++) {
      const x = cx + (rnd() - 0.5) * size * 0.68;
      const y = cy + (rnd() - 0.5) * size * 0.34;
      const dist = Math.hypot((x - cx) / (size * 0.38), (y - cy) / (size * 0.21));
      if (dist > 1) continue;
      const alpha = Math.max(0.15, (1 - dist * 0.7) * (0.5 + rnd() * 0.5));
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      const bw = size * (0.025 + rnd() * 0.055);
      const bh = size * (0.012 + rnd() * 0.028);
      ctx.save(); ctx.translate(x, y); ctx.rotate((rnd() - 0.5) * 0.25);
      ctx.beginPath(); ctx.ellipse(0, 0, bw, bh, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else {
    // Chalk / charcoal porous organic tip
    for (let i = 0; i < 420; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * size * 0.41;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const falloff = 1 - r / (size * 0.43);
      ctx.fillStyle = `rgba(255,255,255,${(falloff * (0.3 + rnd() * 0.7)).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(x, y, size * (0.006 + rnd() * 0.026), 0, Math.PI * 2); ctx.fill();
    }
  }
  return c;
}

function buildSeamlessGrainCanvas(srcCanvas, size, grainScore, patchNorm) {
  // Use user-selected patch if provided, otherwise find the most textured square in the reference
  const sw = srcCanvas.width, sh = srcCanvas.height;
  const minSide = Math.min(sw, sh);
  const sFrac = (patchNorm && patchNorm.s) ? Math.max(0.1, Math.min(0.6, patchNorm.s)) : 0.25;
  const patch = Math.max(24, Math.min(minSide, Math.round(minSide * sFrac)));
  let bestX = 0, bestY = 0;

  if (patchNorm && typeof patchNorm.cx === 'number' && typeof patchNorm.cy === 'number') {
    bestX = Math.max(0, Math.min(sw - patch, Math.round(patchNorm.cx * sw - patch / 2)));
    bestY = Math.max(0, Math.min(sh - patch, Math.round(patchNorm.cy * sh - patch / 2)));
  } else {
    const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    const sd = sctx.getImageData(0, 0, sw, sh).data;
    let bestVar = -1;
    const step = Math.max(8, Math.floor(patch / 3));
    for (let y = 0; y <= sh - patch; y += step) {
      for (let x = 0; x <= sw - patch; x += step) {
        let sum = 0, sum2 = 0, cnt = 0;
        for (let py = 0; py < patch; py += 3) {
          for (let px = 0; px < patch; px += 3) {
            const idx = ((y + py) * sw + (x + px)) * 4;
            const l = 0.299 * sd[idx] + 0.587 * sd[idx + 1] + 0.114 * sd[idx + 2];
            sum += l; sum2 += l * l; cnt++;
          }
        }
        const mean = sum / cnt, v = sum2 / cnt - mean * mean;
        if (v > bestVar) { bestVar = v; bestX = x; bestY = y; }
      }
    }
  }
  const patchRect = { cx: (bestX + patch / 2) / sw, cy: (bestY + patch / 2) / sh, s: patch / minSide };

  // Extract patch grayscale + high-pass normalize
  const pCan = document.createElement('canvas');
  pCan.width = patch; pCan.height = patch;
  const pCtx = pCan.getContext('2d', { willReadFrequently: true });
  pCtx.drawImage(srcCanvas, bestX, bestY, patch, patch, 0, 0, patch, patch);
  const pImg = pCtx.getImageData(0, 0, patch, patch);
  const pd = pImg.data;
  const lum = new Float32Array(patch * patch);
  for (let i = 0, j = 0; i < pd.length; i += 4, j++) lum[j] = 0.299 * pd[i] + 0.587 * pd[i + 1] + 0.114 * pd[i + 2];

  // Local mean subtraction (high-pass) to isolate pure texture tooth
  const hp = new Float32Array(patch * patch);
  let minHp = Infinity, maxHp = -Infinity;
  const rad = 3;
  for (let y = 0; y < patch; y++) {
    for (let x = 0; x < patch; x++) {
      let sum = 0, cnt = 0;
      for (let dy = -rad; dy <= rad; dy++) {
        const yy = Math.max(0, Math.min(patch - 1, y + dy));
        for (let dx = -rad; dx <= rad; dx++) {
          const xx = Math.max(0, Math.min(patch - 1, x + dx));
          sum += lum[yy * patch + xx]; cnt++;
        }
      }
      const val = lum[y * patch + x] - sum / cnt;
      hp[y * patch + x] = val;
      if (val < minHp) minHp = val;
      if (val > maxHp) maxHp = val;
    }
  }
  const span = Math.max(12, maxHp - minHp);
  const boost = 0.7 + (grainScore / 100) * 0.6;
  for (let i = 0, j = 0; i < pd.length; i += 4, j++) {
    const norm = ((hp[j] - minHp) / span - 0.5) * boost + 0.5;
    const v = Math.max(0, Math.min(255, Math.round(norm * 255)));
    pd[i] = pd[i + 1] = pd[i + 2] = v; pd[i + 3] = 255;
  }
  pCtx.putImageData(pImg, 0, 0);

  // Mirror-tile 2x2 into final 512x512 seamless texture
  const out = document.createElement('canvas');
  out.width = size; out.height = size;
  const ctx = out.getContext('2d');
  const half = size / 2;
  ctx.drawImage(pCan, 0, 0, half, half);
  ctx.save(); ctx.translate(size, 0); ctx.scale(-1, 1); ctx.drawImage(pCan, 0, 0, half, half); ctx.restore();
  ctx.save(); ctx.translate(0, size); ctx.scale(1, -1); ctx.drawImage(pCan, 0, 0, half, half); ctx.restore();
  ctx.save(); ctx.translate(size, size); ctx.scale(-1, -1); ctx.drawImage(pCan, 0, 0, half, half); ctx.restore();
  return { canvas: out, patchRect };
}

function buildStrokePreviewCanvas(shapeCanvas, grainCanvas, colorHex, kind) {
  const W = 280, H = 76;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // Create tinted brush stamp from shapeCanvas
  const stamp = document.createElement('canvas');
  stamp.width = 64; stamp.height = 64;
  const sctx = stamp.getContext('2d');
  sctx.drawImage(shapeCanvas, 0, 0, 64, 64);
  const sd = sctx.getImageData(0, 0, 64, 64);
  const r = parseInt(colorHex.slice(1, 3), 16), g = parseInt(colorHex.slice(3, 5), 16), b = parseInt(colorHex.slice(5, 7), 16);
  for (let i = 0; i < sd.data.length; i += 4) {
    const a = sd.data[i]; // white=opaque
    sd.data[i] = r; sd.data[i + 1] = g; sd.data[i + 2] = b; sd.data[i + 3] = a;
  }
  sctx.putImageData(sd, 0, 0);

  // Draw pressure-tapered S-curve stroke
  const steps = 110;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = 22 + t * (W - 44);
    const y = H / 2 + Math.sin(t * Math.PI * 1.8) * 14;
    const pressure = Math.sin(t * Math.PI);
    const sz = Math.max(8, (kind === 'ink' ? 24 : 38) * (0.25 + 0.75 * pressure));
    ctx.globalAlpha = kind === 'soft' ? 0.16 : kind === 'ink' ? 0.85 : 0.35;
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'bristle' || kind === 'flat') ctx.rotate(-0.35 + Math.cos(t * Math.PI * 1.8) * 0.2);
    ctx.drawImage(stamp, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
  }

  // Modulate stroke alpha slightly with the extracted grain texture
  ctx.globalAlpha = 1;
  const imgData = ctx.getImageData(0, 0, W, H);
  const gCan = document.createElement('canvas');
  gCan.width = W; gCan.height = H;
  const gctx = gCan.getContext('2d');
  gctx.drawImage(grainCanvas, 0, 0, W, H);
  const gd = gctx.getImageData(0, 0, W, H).data;
  const depth = kind === 'chalk' ? 0.72 : kind === 'bristle' ? 0.52 : kind === 'flat' ? 0.42 : 0.18;
  for (let i = 0; i < imgData.data.length; i += 4) {
    if (imgData.data[i + 3] > 0) {
      const gVal = gd[i] / 255;
      imgData.data[i + 3] = Math.round(imgData.data[i + 3] * (1 - depth + depth * gVal));
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

/* ---------- 4. PURE-JS ZIP & PROCREATE .SWATCHES EXPORTERS ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function makeZipBlob(files) {
  const enc = new TextEncoder();
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data instanceof Uint8Array ? f.data : enc.encode(f.data);
    const crc = crc32(data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    locals.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centrals.push(ch);
    offset += lh.length + data.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, eocd], { type: 'application/zip' });
}

function buildProcreateSwatchesBlob(name, swatches) {
  const arr = swatches.map(sw => ({
    alpha: 1,
    brightness: Number(sw.v.toFixed(4)),
    colorSpace: 0,
    hue: Number((sw.h / 360).toFixed(4)),
    saturation: Number(sw.s.toFixed(4))
  }));
  while (arr.length < 30) arr.push(null);
  const json = JSON.stringify([{ name: name || 'Sketch Hour Palette', swatches: arr }]);
  return makeZipBlob([{ name: 'Swatches.json', data: json }]);
}

function canvasToBytes(canvas) {
  return new Promise(resolve => canvas.toBlob(b => b.arrayBuffer().then(buf => resolve(new Uint8Array(buf))), 'image/png'));
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function exportPalettePng(name, palette) {
  const sw = palette.swatches;
  const W = Math.max(640, sw.length * 110), H = 260;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#18181b'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f4f4f5'; ctx.font = 'bold 20px sans-serif';
  ctx.fillText((name || 'Reference') + ' · ' + palette.harmony.title, 24, 38);
  const pad = 24, gap = 10, bw = (W - pad * 2 - gap * (sw.length - 1)) / sw.length;
  sw.forEach((s, i) => {
    const x = pad + i * (bw + gap);
    ctx.fillStyle = s.hex;
    ctx.fillRect(x, 60, bw, 130);
    ctx.fillStyle = '#f4f4f5'; ctx.font = 'bold 13px monospace';
    ctx.fillText(s.hex, x, 212);
    ctx.fillStyle = '#a1a1aa'; ctx.font = '12px sans-serif';
    ctx.fillText(s.role, x, 232);
  });
  c.toBlob(b => triggerDownload(b, (name || 'palette').replace(/[^a-z0-9-_]+/gi, '-') + '-palette.png'), 'image/png');
}

async function exportBrushPackZip(name, palette, texture) {
  const safe = (name || 'sketch-hour').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
  const [shapeBytes, grainBytes] = await Promise.all([
    canvasToBytes(texture.shapeCanvas),
    canvasToBytes(texture.grainCanvas)
  ]);
  const swatchBlob = buildProcreateSwatchesBlob(name || 'Sketch Hour', palette.swatches);
  const swatchBytes = new Uint8Array(await swatchBlob.arrayBuffer());
  const recipe = [
    `Sketch Hour brush kit`,
    `Reference: ${name || 'Reference'}`,
    `Texture (best guess from the pixels): ${texture.profile.name}`,
    `Summary: ${texture.profile.summary}`,
    ``,
    `Procreate brushes to try first: ${texture.profile.builtin.join(', ')}`,
    ``,
    `This is not a ready-made .brush file. Build the brush in Procreate in about a minute:`,
    `1. Open Brush Library → tap '+' to create a new brush.`,
    `2. Go to Shape → Shape Source → Edit → Import → Import a Photo → pick Shape.png`,
    `3. Go to Grain → Grain Source → Edit → Import → Import a Photo → pick Grain.png`,
    `4. Dial in these Brush Studio settings:`,
    ...Object.entries(texture.profile.settings).map(([k, v]) => `   - ${k}: ${v}`),
    ``,
    `Palette: Tap ${safe}.swatches on iPad to import directly into Procreate Palettes.`
  ].join('\n');

  const zip = makeZipBlob([
    { name: 'Shape.png', data: shapeBytes },
    { name: 'Grain.png', data: grainBytes },
    { name: `${safe}.swatches`, data: swatchBytes },
    { name: 'Procreate-Brush-Recipe.txt', data: recipe }
  ]);
  triggerDownload(zip, `${safe}-brush-kit.zip`);
}

window.SHStudioAnalyze = {
  analyzeComposition,
  generatePalette,
  renderPaletteWheelSvg,
  analyzeTextureAndBrush,
  updateTexturePatch,
  buildProcreateSwatchesBlob,
  exportPalettePng,
  exportBrushPackZip,
  triggerDownload
};
})();
