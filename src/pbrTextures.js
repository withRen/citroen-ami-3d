import * as THREE from 'three';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Deterministic fast tileable 2D value noise
function hash2(ix, iy, seed = 1) {
  let n = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function periodicNoise(u, v, periodX, periodY, seed = 1) {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function periodicFBM(u, v, basePeriod, octaves = 4, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += periodicNoise(u, v, p, p, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

export function heightToNormalTexture(heightField, width, height, strength = 2.5, repeat = [1, 1], flipY = false) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const ym = (y - 1 + height) % height;
    const yp = (y + 1) % height;
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;

      const hL = heightField[y * width + xm];
      const hR = heightField[y * width + xp];
      const hU = heightField[ym * width + x];
      const hD = heightField[yp * width + x];

      const dx = (hR - hL) * strength;
      const dy = (hD - hU) * strength * (flipY ? -1 : 1);
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = flipY;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function scalarToGrayTexture(field, width, height, repeat = [1, 1], flipY = false) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, len = width * height; i < len; i++) {
    const v = clamp(Math.round(field[i] * 255), 0, 255);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = flipY;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function rgbaToColorTexture(rgba, width, height, repeat = [1, 1]) {
  const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Photorealistic Wet/Sunlit Urban Asphalt with aggregate normal map,
 * damp puddle roughness masks, tire ruts, tar cracks, and weathered road markings.
 */
export function createWetAsphaltPBR(hasCrosswalk = false, maxAnisotropy = 8) {
  const size = 512;
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const cIdx = idx * 4;

      // Coarse + fine mineral aggregate noise
      const fineGrain = hash2(x, y, 17);
      const medGrain = periodicNoise(u, v, 128, 128, 41);
      const macroVar = periodicFBM(u, v, 6, 4, 93);
      const puddleNoise = periodicFBM(u, v, 4, 4, 211);

      // Tire wear tracks centered in lanes (around u=0.38 and u=0.62)
      const tireTrack =
        Math.exp(-Math.pow((u - 0.39) / 0.075, 2)) +
        Math.exp(-Math.pow((u - 0.61) / 0.075, 2));

      // Puddles pool near road shoulders & subtle depressions
      const shoulderBias = smoothstep(0.22, 0.06, Math.abs(u - 0.19)) * 0.25 +
                           smoothstep(0.22, 0.06, Math.abs(u - 0.81)) * 0.25;
      const wetness = smoothstep(0.57, 0.70, puddleNoise + shoulderBias - tireTrack * 0.04);

      // Tar sealed crack meandering longitudinally
      const crackWave = 0.29 + (periodicFBM(0.2, v, 5, 3, 77) - 0.5) * 0.06;
      const tarSeam = smoothstep(0.008, 0.002, Math.abs(u - crackWave));

      let baseLum = 36 + fineGrain * 15 + medGrain * 10 + (macroVar - 0.5) * 14;
      baseLum -= tireTrack * 7;
      baseLum = baseLum * (1 - tarSeam * 0.45);

      let r = baseLum * 0.97;
      let g = baseLum * 0.99;
      let b = baseLum * 1.05;

      // Road paint markings (thermoplastic with aggregate wear)
      let paintMask = 0;
      let paintR = 232, paintG = 234, paintB = 236;

      // Crisp double yellow / warm amber edge-median or white lane dividers
      if (Math.abs(u - 0.13) < 0.007 || Math.abs(u - 0.87) < 0.007) {
        paintMask = 0.88;
      }
      // Center dashed divider (warm amber-yellow urban boulevard centerline)
      if (Math.abs(u - 0.5) < 0.0075 && (v * 6) % 1 < 0.46) {
        paintMask = 0.86;
        paintR = 238;
        paintG = 186;
        paintB = 56;
      }

      // Crosswalk bars with tire scuffing
      if (hasCrosswalk && v > 0.40 && v < 0.60) {
        const stripePhase = (u * 13) % 1;
        if (u > 0.16 && u < 0.84 && stripePhase < 0.52) {
          const wear = clamp(1.0 - tireTrack * 0.35 - (1 - medGrain) * 0.2, 0.35, 0.95);
          paintMask = Math.max(paintMask, wear);
          paintR = 232;
          paintG = 234;
          paintB = 236;
        }
      }

      if (paintMask > 0.01) {
        r = r + (paintR - r) * paintMask;
        g = g + (paintG - g) * paintMask;
        b = b + (paintB - b) * paintMask;
      }

      // Wet porous darkening (physically accurate internal reflection absorption)
      const wetDarken = 1.0 - wetness * 0.44;
      // Alpha controls live Planar Reflector visibility: puddles = 0.36 (strong mirror!), dry stone = 0.94
      const surfaceAlpha = clamp(0.94 - wetness * 0.58 - tireTrack * 0.09 + paintMask * 0.35, 0.34, 0.99);
      rgba[cIdx] = clamp(Math.round(r * wetDarken), 0, 255);
      rgba[cIdx + 1] = clamp(Math.round(g * wetDarken), 0, 255);
      rgba[cIdx + 2] = clamp(Math.round(b * wetDarken), 0, 255);
      rgba[cIdx + 3] = Math.round(surfaceAlpha * 255);

      // Surface height: flat mirror in puddles, gritty pebbles on dry asphalt, raised paint
      const dryHeight = fineGrain * 0.45 + medGrain * 0.55 - tarSeam * 0.4 + paintMask * 0.35;
      height[idx] = dryHeight * (1.0 - wetness * 0.92);

      // Roughness: ultra-low in puddles (0.05), medium in polished tire ruts (0.42), high on dry stone (0.86)
      const dryRough = clamp(0.86 - tireTrack * 0.30 - tarSeam * 0.45 - paintMask * 0.18 + (fineGrain - 0.5) * 0.08, 0.22, 0.95);
      rough[idx] = dryRough * (1.0 - wetness) + 0.05 * wetness;
    }
  }

  const map = rgbaToColorTexture(rgba, size, size);
  const normalMap = heightToNormalTexture(height, size, size, 2.4);
  const roughnessMap = scalarToGrayTexture(rough, size, size);

  map.anisotropy = maxAnisotropy;
  normalMap.anisotropy = maxAnisotropy;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

/**
 * Polished Industrial Epoxy Concrete Floor for the Garage with saw-cut joints,
 * glossy resin reflections, subtle oil/tire wear, and weathered floor markings.
 */
export function createEpoxyGarageConcretePBR(maxAnisotropy = 8) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Base troweled concrete gradient
  const grad = ctx.createRadialGradient(512, 512, 80, 512, 512, 720);
  grad.addColorStop(0, '#555D68');
  grad.addColorStop(0.55, '#434A54');
  grad.addColorStop(1, '#2D333B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const px = imgData.data;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const cIdx = idx * 4;

      const fbm = periodicFBM(u, v, 7, 4, 305);
      const micro = hash2(x, y, 59);
      const polishPool = periodicFBM(u, v, 4, 3, 612);

      // Saw-cut concrete expansion joints every 256px
      const jx = Math.min(x % 256, 256 - (x % 256));
      const jy = Math.min(y % 256, 256 - (y % 256));
      const joint = (jx < 2 || jy < 2) ? 1.0 : 0.0;

      const variation = (fbm - 0.5) * 28 + (micro - 0.5) * 8 - joint * 26;
      px[cIdx] = clamp(px[cIdx] + variation, 0, 255);
      px[cIdx + 1] = clamp(px[cIdx + 1] + variation, 0, 255);
      px[cIdx + 2] = clamp(px[cIdx + 2] + variation * 1.04, 0, 255);

      height[idx] = fbm * 0.35 + micro * 0.12 - joint * 1.2;
      // Glossy epoxy concrete: roughness 0.09..0.34, rougher in saw joints
      const rVal = joint > 0 ? 0.85 : clamp(0.11 + polishPool * 0.24 + micro * 0.04, 0.08, 0.42);
      rough[idx] = rVal;
      // Alpha lets real-time Planar Reflector shine through glossy epoxy resin!
      px[cIdx + 3] = Math.round(clamp(0.70 + rVal * 0.68, 0.70, 0.98) * 255);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle weathered industrial safety bay lines
  ctx.save();
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = '#EAB308';
  ctx.lineWidth = 6;
  const bx = 336, by = 276, bw = 352, bh = 472, cl = 48;
  const corners = [
    [[bx, by + cl], [bx, by], [bx + cl, by]],
    [[bx + bw - cl, by], [bx + bw, by], [bx + bw, by + cl]],
    [[bx, by + bh - cl], [bx, by + bh], [bx + cl, by + bh]],
    [[bx + bw - cl, by + bh], [bx + bw, by + bh], [bx + bw, by + bh - cl]]
  ];
  for (const pts of corners) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('EV BAY 01 // CITROËN', 512, 792);
  ctx.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(height, size, size, 1.8, [1, 1], true);
  const roughnessMap = scalarToGrayTexture(rough, size, size, [1, 1], true);
  normalMap.anisotropy = maxAnisotropy;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

/**
 * Aged Industrial Loft Brick PBR (staggered running bond + recessed mortar normal map).
 */
export function createIndustrialBrickPBR(repeat = [4, 2]) {
  const size = 512;
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const rows = 16;
  const cols = 8;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const fy = rowF - row;

    const uOffset = (row % 2) * 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const colF = (u * cols + uOffset) % cols;
      const col = Math.floor(colF);
      const fx = colF - col;

      const idx = y * size + x;
      const cIdx = idx * 4;

      const mortar = fx < 0.055 || fx > 0.945 || fy < 0.11 || fy > 0.89;
      const brickSeed = hash2(col, row, 911);
      const grain = periodicFBM(u, v, 24, 3, 401);
      const micro = hash2(x, y, 73);

      if (mortar) {
        const mVal = 92 + grain * 26 + micro * 10;
        rgba[cIdx] = mVal;
        rgba[cIdx + 1] = mVal * 0.98;
        rgba[cIdx + 2] = mVal * 0.94;
        rgba[cIdx + 3] = 255;
        height[idx] = 0.12 + micro * 0.05;
        rough[idx] = 0.94;
      } else {
        // Rich aged terracotta-umber-charcoal loft brick palette
        const edgeBevel = smoothstep(0.055, 0.11, fx) * smoothstep(0.945, 0.89, fx) *
                          smoothstep(0.11, 0.20, fy) * smoothstep(0.89, 0.80, fy);
        const darkBrick = brickSeed > 0.82 ? 0.62 : (brickSeed < 0.18 ? 1.16 : 0.92 + brickSeed * 0.2);
        const r = (128 + grain * 34 + micro * 12) * darkBrick;
        const g = (66 + grain * 22 + micro * 8) * darkBrick;
        const b = (52 + grain * 16 + micro * 7) * darkBrick;

        rgba[cIdx] = clamp(Math.round(r), 0, 255);
        rgba[cIdx + 1] = clamp(Math.round(g), 0, 255);
        rgba[cIdx + 2] = clamp(Math.round(b), 0, 255);
        rgba[cIdx + 3] = 255;

        height[idx] = 0.55 + edgeBevel * 0.35 + (grain - 0.5) * 0.18 + micro * 0.05;
        rough[idx] = clamp(0.74 + (1 - grain) * 0.18, 0.62, 0.92);
      }
    }
  }

  return {
    map: rgbaToColorTexture(rgba, size, size, repeat),
    normalMap: heightToNormalTexture(height, size, size, 3.2, repeat),
    roughnessMap: scalarToGrayTexture(rough, size, size, repeat)
  };
}

/**
 * Corrugated Galvanized Steel PBR for realistic motorized industrial garage doors.
 */
export function createCorrugatedSteelPBR(repeat = [2, 1]) {
  const size = 256;
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rib = Math.sin(v * Math.PI * 16);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const cIdx = idx * 4;

      const brush = hash2(x, Math.floor(y * 0.25), 55);
      const grime = periodicFBM(u, v, 6, 3, 188);

      const base = 112 + rib * 14 + brush * 10 - grime * 18;
      rgba[cIdx] = clamp(Math.round(base * 0.96), 0, 255);
      rgba[cIdx + 1] = clamp(Math.round(base * 1.0), 0, 255);
      rgba[cIdx + 2] = clamp(Math.round(base * 1.06), 0, 255);
      rgba[cIdx + 3] = 255;

      height[idx] = rib * 0.5 + 0.5 + brush * 0.03;
      rough[idx] = clamp(0.28 + grime * 0.22 + brush * 0.06, 0.22, 0.58);
    }
  }

  return {
    map: rgbaToColorTexture(rgba, size, size, repeat),
    normalMap: heightToNormalTexture(height, size, size, 3.6, repeat),
    roughnessMap: scalarToGrayTexture(rough, size, size, repeat)
  };
}

/**
 * Cut Granite / Concrete Sidewalk Slabs PBR.
 */
export function createSidewalkPavingPBR(repeat = [3, 8]) {
  const size = 256;
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const grid = 4;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const gy = (v * grid) % 1;
    const tileY = Math.floor(v * grid);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const gx = (u * grid) % 1;
      const tileX = Math.floor(u * grid);
      const idx = y * size + x;
      const cIdx = idx * 4;

      const seam = gx < 0.035 || gx > 0.965 || gy < 0.035 || gy > 0.965;
      const tileTone = (hash2(tileX, tileY, 333) - 0.5) * 14;
      const grain = periodicFBM(u, v, 16, 3, 712);
      const damp = smoothstep(0.60, 0.76, periodicFBM(u, v, 4, 3, 809));

      let lum = (seam ? 86 : 154 + tileTone + (grain - 0.5) * 18) * (1.0 - damp * 0.28);
      rgba[cIdx] = clamp(Math.round(lum * 1.01), 0, 255);
      rgba[cIdx + 1] = clamp(Math.round(lum * 0.99), 0, 255);
      rgba[cIdx + 2] = clamp(Math.round(lum * 0.96), 0, 255);
      rgba[cIdx + 3] = 255;

      height[idx] = seam ? 0.1 : 0.72 + grain * 0.18;
      rough[idx] = seam ? 0.92 : clamp(0.78 - damp * 0.55, 0.16, 0.88);
    }
  }

  return {
    map: rgbaToColorTexture(rgba, size, size, repeat),
    normalMap: heightToNormalTexture(height, size, size, 2.5, repeat),
    roughnessMap: scalarToGrayTexture(rough, size, size, repeat)
  };
}

/**
 * Photorealistic Architectural Building Facade PBR (Albedos + Deep Window Reveal NormalMap
 * + Mirror-Glass vs Matte-Stone RoughnessMap + Interior Depth Rooms + Night Emissive).
 */
export function createPhotorealBuildingPBR(style) {
  const w = 512;
  const h = 768;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const heightField = new Float32Array(w * h);
  const roughField = new Float32Array(w * h);

  // Fill stone/concrete cladding base with natural block joints & weathering
  ctx.fillStyle = style.wallHex;
  ctx.fillRect(0, 0, w, h);

  const baseData = ctx.getImageData(0, 0, w, h);
  const bpx = baseData.data;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const blockRow = (y % 32) < 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const blockCol = ((x + Math.floor(y / 32) * 32) % 64) < 2;
      const idx = y * w + x;
      const cIdx = idx * 4;

      const stoneNoise = periodicFBM(u, v, 14, 3, style.seed * 29);
      const grime = smoothstep(0.0, 0.22, v) * 0.92 + 0.08; // Subtle rooftop & street-base AO
      const seam = (blockRow || blockCol) ? 0.88 : 1.0;
      const shade = (0.88 + stoneNoise * 0.22) * seam * (0.84 + grime * 0.16);

      bpx[cIdx] = clamp(Math.round(bpx[cIdx] * shade), 0, 255);
      bpx[cIdx + 1] = clamp(Math.round(bpx[cIdx + 1] * shade), 0, 255);
      bpx[cIdx + 2] = clamp(Math.round(bpx[cIdx + 2] * shade), 0, 255);

      heightField[idx] = (blockRow || blockCol) ? 0.52 : 0.78 + stoneNoise * 0.12;
      roughField[idx] = clamp(0.76 + (1 - stoneNoise) * 0.14, 0.68, 0.92);
    }
  }
  ctx.putImageData(baseData, 0, 0);

  // Architectural roof cornice & floor ledges
  const ledgeYs = [28, 198, 378, 565];
  for (const ly of ledgeYs) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, ly, w, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, ly + 6, w, 10);
    for (let y = ly; y < Math.min(h, ly + 12); y++) {
      for (let x = 0; x < w; x++) {
        heightField[y * w + x] = 0.98;
      }
    }
  }

  // Deep Recessed Reflective Windows with Interior Room Parallax Shading
  const cols = [38, 158, 278, 398];
  const rows = [52, 224, 398];
  const winW = 76;
  const winH = 126;

  rows.forEach((wy, rIdx) => {
    cols.forEach((wx, cIdx) => {
      const roomHash = hash2(cIdx + style.seed * 7, rIdx, 503);
      const isWarmLit = roomHash > 0.36;
      const blindRatio = (roomHash * 1.7) % 1;

      // Dark stone shadow reveal around window
      ctx.fillStyle = '#141922';
      ctx.fillRect(wx - 5, wy - 5, winW + 10, winH + 10);

      // Simulated interior room depth gradient (ceiling brighter, back wall darker)
      const roomGrad = ctx.createLinearGradient(wx, wy, wx, wy + winH);
      if (isWarmLit) {
        roomGrad.addColorStop(0, '#5A4A38');
        roomGrad.addColorStop(0.45, '#332B24');
        roomGrad.addColorStop(1, '#1A1817');
      } else {
        roomGrad.addColorStop(0, '#1E293B');
        roomGrad.addColorStop(1, '#0B101B');
      }
      ctx.fillStyle = roomGrad;
      ctx.fillRect(wx, wy, winW, winH);

      // Venetian blinds / curtains on upper portion
      if (blindRatio > 0.35) {
        const bh = Math.round(winH * clamp(blindRatio * 0.55, 0.18, 0.55));
        ctx.fillStyle = isWarmLit ? 'rgba(226, 212, 190, 0.52)' : 'rgba(148, 163, 184, 0.25)';
        for (let by = wy + 2; by < wy + bh; by += 5) {
          ctx.fillRect(wx + 2, by, winW - 4, 3);
        }
      }

      // Dark anodized aluminum mullions
      ctx.fillStyle = '#181E27';
      ctx.fillRect(wx + Math.floor(winW / 2) - 2, wy, 4, winH);
      ctx.fillRect(wx, wy + Math.floor(winH * 0.62), winW, 4);

      // Night interior warm emission
      if (isWarmLit) {
        const eGrad = ectx.createLinearGradient(wx, wy, wx, wy + winH);
        eGrad.addColorStop(0, style.warmGlowTop || '#FFD9A0');
        eGrad.addColorStop(0.7, style.warmGlowBot || '#E09F5A');
        eGrad.addColorStop(1, '#4A3018');
        ectx.fillStyle = eGrad;
        ectx.fillRect(wx + 3, wy + 3, winW / 2 - 5, winH - 6);
        ectx.fillRect(wx + winW / 2 + 2, wy + 3, winW / 2 - 5, winH - 6);
      }

      // Set glass panes to mirror-smooth roughness (0.04) and recessed height (0.12)
      for (let py = Math.max(0, wy - 4); py < Math.min(h, wy + winH + 4); py++) {
        for (let px = Math.max(0, wx - 4); px < Math.min(w, wx + winW + 4); px++) {
          const idx = py * w + px;
          const onFrame = px < wx || px >= wx + winW || py < wy || py >= wy + winH ||
                          Math.abs(px - (wx + Math.floor(winW / 2))) <= 2 ||
                          Math.abs(py - (wy + Math.floor(winH * 0.62))) <= 2;
          heightField[idx] = onFrame ? 0.35 : 0.10;
          roughField[idx] = onFrame ? 0.45 : 0.04;
        }
      }
    });
  });

  // Ground-floor architectural dark steel & glass storefront
  ctx.fillStyle = '#151B24';
  ctx.fillRect(0, 575, w, h - 575);

  const shopWindows = [[26, 622, 214, 136], [272, 622, 214, 136]];
  for (const [sx, sy, sw, sh] of shopWindows) {
    const sg = ctx.createLinearGradient(sx, sy, sx, sy + sh);
    sg.addColorStop(0, '#6B533B');
    sg.addColorStop(0.5, '#3A2E25');
    sg.addColorStop(1, '#1B1715');
    ctx.fillStyle = sg;
    ctx.fillRect(sx, sy, sw, sh);

    // Subtle metallic signage lettering
    ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
    ctx.font = '600 18px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(style.brandText, w / 2, 604);

    const eg = ectx.createLinearGradient(sx, sy, sx, sy + sh);
    eg.addColorStop(0, '#FFE4B8');
    eg.addColorStop(1, '#B87B3E');
    ectx.fillStyle = eg;
    ectx.fillRect(sx + 4, sy + 4, sw - 8, sh - 8);

    for (let py = sy; py < sy + sh; py++) {
      for (let px = sx; px < sx + sw; px++) {
        heightField[py * w + px] = 0.08;
        roughField[py * w + px] = 0.04;
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const normalMap = heightToNormalTexture(heightField, w, h, 3.0, [1, 1], true);
  const roughnessMap = scalarToGrayTexture(roughField, w, h, [1, 1], true);

  return { map, normalMap, roughnessMap, emissiveMap };
}

/**
 * Botanical Alpha-Cutout Foliage Textures:
 *  - 'palm' : Pinnate subtropical palm frond with individual leaflets (GTA VI Vice/Riviera feel)
 *  - 'canopy': Dense leafy urban hardwood branch cluster
 */
export function createBotanicalFoliageTexture(kind = 'palm') {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  if (kind === 'palm') {
    // Central arched rachis stem from bottom-center (256, 500) to top (256, 18)
    ctx.strokeStyle = '#4B6B2C';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(256, 504);
    ctx.quadraticCurveTo(256, 250, 256, 18);
    ctx.stroke();

    // 38 pairs of tapered pinnate leaflets
    const numPairs = 38;
    for (let i = 0; i < numPairs; i++) {
      const t = i / (numPairs - 1);
      const y = 478 - t * 445;
      const profile = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const len = 28 + profile * 195;
      const droop = (t - 0.35) * 42;

      for (const side of [-1, 1]) {
        const hueVar = hash2(i, side + 3, 99);
        const grad = ctx.createLinearGradient(256, y, 256 + side * len, y + droop);
        grad.addColorStop(0, '#365822');
        grad.addColorStop(0.55, hueVar > 0.4 ? '#4F7B2E' : '#457029');
        grad.addColorStop(1, '#719A3B');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(256, y - 4.5);
        ctx.quadraticCurveTo(
          256 + side * len * 0.55,
          y + droop * 0.3 - 8,
          256 + side * len,
          y + droop + 10
        );
        ctx.quadraticCurveTo(
          256 + side * len * 0.5,
          y + droop * 0.3 + 5,
          256,
          y + 4.5
        );
        ctx.closePath();
        ctx.fill();
      }
    }
  } else {
    // Organic branching twigs + 140 botanical ovate leaves with depth shading
    ctx.strokeStyle = '#3E3328';
    ctx.lineWidth = 5;
    const branches = [
      [256, 490, 256, 70],
      [256, 390, 110, 210],
      [256, 360, 405, 195],
      [256, 250, 135, 105],
      [256, 235, 385, 100]
    ];
    for (const [x1, y1, x2, y2] of branches) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    for (let i = 0; i < 165; i++) {
      const r1 = hash2(i, 1, 701);
      const r2 = hash2(i, 2, 701);
      const r3 = hash2(i, 3, 701);
      const angle = r1 * Math.PI * 2;
      const dist = Math.pow(r2, 0.62) * 205;
      const lx = 256 + Math.cos(angle) * dist;
      const ly = 248 + Math.sin(angle) * dist * 0.95;

      const leafLen = 28 + r3 * 24;
      const leafW = leafLen * 0.52;
      const shade = 0.65 + (1 - ly / 512) * 0.5 + (r3 - 0.5) * 0.2;

      const r = clamp(Math.round(58 * shade), 24, 125);
      const g = clamp(Math.round(98 * shade), 46, 165);
      const b = clamp(Math.round(42 * shade), 18, 82);

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(angle + (r3 - 0.5) * 1.4);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, leafLen, leafW, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle central leaf vein
      ctx.strokeStyle = `rgba(${r + 25},${g + 30},${b + 15},0.45)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-leafLen * 0.8, 0);
      ctx.lineTo(leafLen * 0.8, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
