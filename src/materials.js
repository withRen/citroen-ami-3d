import * as THREE from 'three';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function extractImageSource(texture) {
  if (!texture || !texture.image) return null;
  const img = texture.image;
  const width = img.width || img.videoWidth || 1024;
  const height = img.height || img.videoHeight || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  return { width, height, pixels: new Uint8ClampedArray(imageData.data) };
}

function buildNormalFromHeight(height, width, h, strength = 2.0, flipY = false) {
  const data = new Uint8Array(width * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(width - 1, x + 1);

      const dx = (height[y * width + xp] - height[y * width + xm]) * strength;
      const dy = (height[yp * width + x] - height[ym * width + x]) * strength * (flipY ? -1 : 1);
      const dz = 1.0;
      const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = flipY;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildScalarMap(arr, width, h, flipY = false) {
  const data = new Uint8Array(width * h * 4);
  for (let i = 0, len = width * h; i < len; i++) {
    const v = clamp(Math.round(arr[i] * 255), 0, 255);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, width, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = flipY;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Photorealistic Automotive Material Pipeline for the Citroën Ami GLB:
 * Generates panel-seam & chevron 3D normal maps, selective clearcoat vs grained ABS
 * polymer roughness maps, vulcanized rubber vs metallic wheel maps, and HDR LED emission.
 */
export class AmiMaterialController {
  constructor(renderer) {
    this.renderer = renderer;
    this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    this.sources = {
      base: null,
      lights: null,
      interior: null,
      wheels: null
    };

    this.canvases = {
      base: null,
      lights: null,
      lightsEmissive: null,
      wheels: null
    };

    this.textures = {
      base: null,
      lights: null,
      lightsEmissive: null,
      interiorEmissive: null,
      wheels: null
    };

    this.materials = {
      base: null,
      lights: null,
      interior: null,
      glass: null,
      wheels: null
    };

    this.lightsOn = true;
    this.nightMode = false;
    this.inCockpit = false;
    this.lastClusterSpeed = -1;
    this.lastClusterGear = '';
  }

  setupFromModel(root) {
    root.traverse((child) => {
      if (!child.isMesh) return;

      if (child.name.includes('Box001')) {
        child.visible = false;
        return;
      }

      child.castShadow = true;
      child.receiveShadow = true;

      const meshName = child.name;
      const origMat = child.material;

      if (meshName.includes('Ami_Base')) {
        if (!this.materials.base) this.initBaseMaterial(origMat);
        child.material = this.materials.base;
      } else if (meshName.includes('Ami_Lights')) {
        if (!this.materials.lights) this.initLightsMaterial(origMat);
        child.material = this.materials.lights;
      } else if (meshName.includes('Ami_Interior')) {
        if (!this.materials.interior) this.initInteriorMaterial(origMat);
        child.material = this.materials.interior;
      } else if (meshName.includes('Ami_Glass')) {
        if (!this.materials.glass) this.initGlassMaterial(origMat);
        child.material = this.materials.glass;
        child.castShadow = false;
        child.renderOrder = 3;
      } else if (meshName.includes('Ami_Wheels')) {
        if (!this.materials.wheels) this.initWheelsMaterial(origMat);
        child.material = this.materials.wheels;
      }
    });

    this.updateLightsEmissive(this.lightsOn, this.nightMode);
    this.updateClusterReadout(0, 'N');
  }

  createDynamicCanvasTexture(src, flipY = false) {
    const canvas = document.createElement('canvas');
    canvas.width = src.width;
    canvas.height = src.height;
    const ctx = canvas.getContext('2d');
    const imgData = new ImageData(new Uint8ClampedArray(src.pixels), src.width, src.height);
    ctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = flipY;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    return { canvas, ctx, tex };
  }

  initBaseMaterial(origMat) {
    const origTex = origMat.map;
    const flipY = origTex ? origTex.flipY : false;
    this.sources.base = extractImageSource(origTex);

    let normalMap = null;
    let roughnessMap = null;
    let clearcoatMap = null;

    if (this.sources.base) {
      const { canvas, tex } = this.createDynamicCanvasTexture(this.sources.base, flipY);
      this.canvases.base = canvas;
      this.textures.base = tex;

      // Derive selective PBR Roughness, Clearcoat & 3D Panel-Seam Normal maps from tex_0
      const { width, height, pixels } = this.sources.base;
      const hField = new Float32Array(width * height);
      const rField = new Float32Array(width * height);
      const ccField = new Float32Array(width * height);

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          const pIdx = idx * 4;
          const r = pixels[pIdx];
          const g = pixels[pIdx + 1];
          const b = pixels[pIdx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          // Separate painted shell + glossy decals from dark matte grained polymer roof/chassis
          const isPolymerTrim = lum < 74 && (b - r) < 6;
          const grain = (((x * 73856093) ^ (y * 19349663)) >>> 0) / 4294967295;

          if (isPolymerTrim) {
            hField[idx] = (lum / 255) * 0.4 + grain * 0.08;
            rField[idx] = 0.74 + grain * 0.08; // Matte textured black ABS polymer
            ccField[idx] = 0.04;
          } else {
            // Panel gap lines & front chevron emboss sit at lower luminance -> recessed groove in normalMap!
            hField[idx] = clamp((lum - 60) / 140, 0, 1) * 0.85;
            rField[idx] = 0.17 + grain * 0.02; // Smooth automotive satin-gloss finish
            ccField[idx] = 0.92;
          }
        }
      }

      normalMap = buildNormalFromHeight(hField, width, height, 2.2, flipY);
      roughnessMap = buildScalarMap(rField, width, height, flipY);
      clearcoatMap = buildScalarMap(ccField, width, height, flipY);
      normalMap.anisotropy = this.maxAnisotropy;
      roughnessMap.anisotropy = this.maxAnisotropy;
    }

    this.materials.base = new THREE.MeshPhysicalMaterial({
      name: 'Ami_Body_Photoreal',
      map: this.textures.base || origTex,
      normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap,
      roughness: 1.0,
      metalness: 0.06,
      clearcoatMap,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      ior: 1.49,
      reflectivity: 0.85,
      envMapIntensity: 1.45
    });
  }

  initLightsMaterial(origMat) {
    const origTex = origMat.map;
    const flipY = origTex ? origTex.flipY : false;
    this.sources.lights = extractImageSource(origTex);

    let normalMap = null;

    if (this.sources.lights) {
      const { canvas, tex } = this.createDynamicCanvasTexture(this.sources.lights, flipY);
      this.canvases.lights = canvas;
      this.textures.lights = tex;

      const { width, height, pixels } = this.sources.lights;
      const hField = new Float32Array(width * height);
      for (let i = 0, len = width * height; i < len; i++) {
        const p = i * 4;
        hField[i] = (0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]) / 255;
      }
      normalMap = buildNormalFromHeight(hField, width, height, 2.6, flipY);

      const emCanvas = document.createElement('canvas');
      emCanvas.width = width;
      emCanvas.height = height;
      this.canvases.lightsEmissive = emCanvas;

      const emTex = new THREE.CanvasTexture(emCanvas);
      emTex.flipY = flipY;
      emTex.colorSpace = THREE.SRGBColorSpace;
      emTex.anisotropy = this.maxAnisotropy;
      this.textures.lightsEmissive = emTex;
    }

    this.materials.lights = new THREE.MeshPhysicalMaterial({
      name: 'Ami_Lights_Photoreal',
      map: this.textures.lights || origTex,
      normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.textures.lightsEmissive || null,
      emissiveIntensity: 2.6,
      roughness: 0.18,
      metalness: 0.28,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.55
    });
  }

  initInteriorMaterial(origMat) {
    const origTex = origMat.map;
    const flipY = origTex ? origTex.flipY : false;
    this.sources.interior = extractImageSource(origTex);

    let normalMap = null;

    if (this.sources.interior) {
      const { width, height, pixels } = this.sources.interior;
      const emCanvas = document.createElement('canvas');
      emCanvas.width = width;
      emCanvas.height = height;
      const ctx = emCanvas.getContext('2d');
      const emData = ctx.createImageData(width, height);
      const out = emData.data;

      const hField = new Float32Array(width * height);

      for (let y = 0; y < height; y++) {
        const v = y / height;
        const inV = v > 0.38 && v < 0.505;
        for (let x = 0; x < width; x++) {
          const idx = y * width + x;
          const pIdx = idx * 4;
          const u = x / width;
          const grain = (((x * 15485863) ^ (y * 32452843)) >>> 0) / 4294967295;
          hField[idx] = (pixels[pIdx] / 255) * 0.5 + grain * 0.14;

          if (inV && u > 0.835 && u < 0.905) {
            out[pIdx] = pixels[pIdx];
            out[pIdx + 1] = pixels[pIdx + 1];
            out[pIdx + 2] = pixels[pIdx + 2];
            out[pIdx + 3] = 255;
          } else {
            out[pIdx] = 0;
            out[pIdx + 1] = 0;
            out[pIdx + 2] = 0;
            out[pIdx + 3] = 255;
          }
        }
      }
      ctx.putImageData(emData, 0, 0);
      const emTex = new THREE.CanvasTexture(emCanvas);
      emTex.flipY = flipY;
      emTex.colorSpace = THREE.SRGBColorSpace;
      this.textures.interiorEmissive = emTex;

      normalMap = buildNormalFromHeight(hField, width, height, 1.4, flipY);
    }

    this.materials.interior = new THREE.MeshStandardMaterial({
      name: 'Ami_Interior_Photoreal',
      map: origTex,
      normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.textures.interiorEmissive || null,
      emissiveIntensity: 1.15,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.55
    });
  }

  initGlassMaterial(origMat) {
    const origTex = origMat.map;
    const glassSrc = extractImageSource(origTex);
    let glassTex = origTex;

    if (glassSrc) {
      const { width, height, pixels } = glassSrc;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const imgData = ctx.createImageData(width, height);
      const out = imgData.data;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const u = x / width;
          const v = y / height;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          const a = pixels[i + 3];

          if (u > 0.85 && v > 0.36) {
            out[i] = r;
            out[i + 1] = g;
            out[i + 2] = b;
            out[i + 3] = clamp(Math.round(a * 0.52), 45, 145);
          } else {
            const ceramicFritBorder = clamp((194 - (r + g + b) / 3) / 52, 0, 1);
            out[i] = Math.round(14 + r * 0.09);
            out[i + 1] = Math.round(20 + g * 0.11);
            out[i + 2] = Math.round(26 + b * 0.13);
            out[i + 3] = Math.round(74 + ceramicFritBorder * 155);
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
      glassTex = new THREE.CanvasTexture(canvas);
      glassTex.flipY = origTex ? origTex.flipY : false;
      glassTex.colorSpace = THREE.SRGBColorSpace;
      glassTex.anisotropy = this.maxAnisotropy;
    }

    this.materials.glass = new THREE.MeshPhysicalMaterial({
      name: 'Ami_Glass_Photoreal',
      map: glassTex,
      transparent: true,
      opacity: 1.0,
      roughness: 0.025,
      metalness: 0.05,
      ior: 1.52,
      reflectivity: 0.98,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.65,
      depthWrite: false,
      side: THREE.DoubleSide
    });
  }

  initWheelsMaterial(origMat) {
    const origTex = origMat.map;
    const flipY = origTex ? origTex.flipY : false;
    this.sources.wheels = extractImageSource(origTex);

    let normalMap = null;
    let roughnessMap = null;
    let metalnessMap = null;

    if (this.sources.wheels) {
      const { canvas, tex } = this.createDynamicCanvasTexture(this.sources.wheels, flipY);
      this.canvases.wheels = canvas;
      this.textures.wheels = tex;

      const { width, height, pixels } = this.sources.wheels;
      const hField = new Float32Array(width * height);
      const rField = new Float32Array(width * height);
      const mField = new Float32Array(width * height);

      for (let y = 0; y < height; y++) {
        const v = y / height;
        for (let x = 0; x < width; x++) {
          const u = x / width;
          const idx = y * width + x;
          const pIdx = idx * 4;
          const lum = (pixels[pIdx] + pixels[pIdx + 1] + pixels[pIdx + 2]) / (3 * 255);

          // Top-right (u > 0.60, v < 0.42) = glossy wheel cover; Bottom-right (u > 0.48, v > 0.46) = steel rim
          const isCap = u > 0.60 && v < 0.42;
          const isSteelRim = u > 0.48 && v > 0.46;

          hField[idx] = lum;
          if (isCap) {
            rField[idx] = 0.24;
            mField[idx] = 0.15;
          } else if (isSteelRim) {
            rField[idx] = 0.36;
            mField[idx] = 0.68;
          } else {
            // Vulcanized matte rubber tire & deep tread grooves
            rField[idx] = 0.86;
            mField[idx] = 0.02;
          }
        }
      }

      normalMap = buildNormalFromHeight(hField, width, height, 3.2, flipY);
      roughnessMap = buildScalarMap(rField, width, height, flipY);
      metalnessMap = buildScalarMap(mField, width, height, flipY);
      normalMap.anisotropy = this.maxAnisotropy;
    }

    this.materials.wheels = new THREE.MeshStandardMaterial({
      name: 'Ami_Wheels_Photoreal',
      map: this.textures.wheels || origTex,
      normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap,
      roughness: 1.0,
      metalnessMap,
      metalness: 1.0,
      envMapIntensity: 1.15
    });
  }

  applyPack(pack) {
    const [targetBodyR, targetBodyG, targetBodyB] = pack.bodyRgb;
    const [accR, accG, accB] = pack.accentRgb;
    const tintStrength = pack.tintStrength;

    if (this.sources.base && this.canvases.base) {
      const { width, height, pixels } = this.sources.base;
      const ctx = this.canvases.base.getContext('2d');
      const imgData = ctx.createImageData(width, height);
      const out = imgData.data;

      for (let i = 0, len = pixels.length; i < len; i += 4) {
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const a = pixels[i + 3];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        const orangeScore = clamp(((r - b) - 42) / 75, 0, 1) * clamp((r - 110) / 55, 0, 1);
        const bodyScore = tintStrength > 0
          ? clamp(((b - r) - 6) / 11, 0, 1) * clamp((216 - lum) / 26, 0, 1) * tintStrength
          : 0;

        let nr = r, ng = g, nb = b;
        if (orangeScore > 0.01) {
          const shade = clamp(lum / 156, 0.35, 1.35);
          nr = nr + (clamp(accR * shade, 0, 255) - nr) * orangeScore;
          ng = ng + (clamp(accG * shade, 0, 255) - ng) * orangeScore;
          nb = nb + (clamp(accB * shade, 0, 255) - nb) * orangeScore;
        } else if (bodyScore > 0.01) {
          const shade = lum / 128.5;
          nr = nr + (clamp(targetBodyR * shade, 0, 255) - nr) * bodyScore;
          ng = ng + (clamp(targetBodyG * shade, 0, 255) - ng) * bodyScore;
          nb = nb + (clamp(targetBodyB * shade, 0, 255) - nb) * bodyScore;
        }

        out[i] = nr;
        out[i + 1] = ng;
        out[i + 2] = nb;
        out[i + 3] = a;
      }

      ctx.putImageData(imgData, 0, 0);
      this.textures.base.needsUpdate = true;
    }

    if (this.sources.wheels && this.canvases.wheels) {
      const { width, height, pixels } = this.sources.wheels;
      const ctx = this.canvases.wheels.getContext('2d');
      const imgData = ctx.createImageData(width, height);
      const out = imgData.data;

      for (let i = 0, len = pixels.length; i < len; i += 4) {
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const orangeScore = clamp(((r - b) - 35) / 70, 0, 1);

        if (orangeScore > 0.01) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const shade = clamp(lum / 132, 0.3, 1.4);
          out[i] = r + (clamp(accR * shade, 0, 255) - r) * orangeScore;
          out[i + 1] = g + (clamp(accG * shade, 0, 255) - g) * orangeScore;
          out[i + 2] = b + (clamp(accB * shade, 0, 255) - b) * orangeScore;
        } else {
          out[i] = r;
          out[i + 1] = g;
          out[i + 2] = b;
        }
        out[i + 3] = pixels[i + 3];
      }

      ctx.putImageData(imgData, 0, 0);
      this.textures.wheels.needsUpdate = true;
    }

    if (this.sources.lights && this.canvases.lights) {
      const { width, height, pixels } = this.sources.lights;
      const ctx = this.canvases.lights.getContext('2d');
      const imgData = ctx.createImageData(width, height);
      const out = imgData.data;

      for (let y = 0; y < height; y++) {
        const v = y / height;
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const u = x / width;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];

          if (u > 0.84 && v < 0.50 && (r - b) > 35) {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const shade = clamp(lum / 138, 0.25, 1.45);
            out[i] = clamp(accR * shade, 0, 255);
            out[i + 1] = clamp(accG * shade, 0, 255);
            out[i + 2] = clamp(accB * shade, 0, 255);
          } else {
            out[i] = r;
            out[i + 1] = g;
            out[i + 2] = b;
          }
          out[i + 3] = pixels[i + 3];
        }
      }

      ctx.putImageData(imgData, 0, 0);
      this.textures.lights.needsUpdate = true;
      const prevSpd = this.lastClusterSpeed;
      const prevGear = this.lastClusterGear;
      this.lastClusterSpeed = -1;
      this.updateClusterReadout(prevSpd >= 0 ? prevSpd : 0, prevGear || 'N');
    }
  }

  /**
   * Dynamically renders live KM/H speed, active gear (D/N) & 75 KM range directly
   * onto the 3D steering-column digital LCD texture inside the Citroën Ami cockpit!
   */
  updateClusterReadout(speedKmh = 0, gear = 'D') {
    const spd = Math.round(clamp(speedKmh, 0, 45));
    if (spd === this.lastClusterSpeed && gear === this.lastClusterGear) return;
    this.lastClusterSpeed = spd;
    this.lastClusterGear = gear;

    if (!this.canvases.lights || !this.canvases.lightsEmissive) return;
    const w = this.canvases.lights.width;
    const h = this.canvases.lights.height;

    const drawClusterOn = (ctx, isEmissive) => {
      // Clear the entire right-side digital speed & range zone inside the black LCD screen
      const rx = Math.round(w * 0.560);
      const ry = Math.round(h * 0.672);
      const rw = Math.round(w * 0.265);
      const rh = Math.round(h * 0.262);

      ctx.save();
      ctx.fillStyle = isEmissive ? '#000000' : '#080B10';
      ctx.fillRect(rx, ry, rw, rh);

      // Gear indicator pill (top-right of LCD)
      ctx.fillStyle = isEmissive ? '#5CE1FF' : '#D8F3FF';
      ctx.font = `700 ${Math.round(h * 0.036)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(gear, Math.round(w * 0.805), Math.round(h * 0.722));

      // Big crisp monochrome LCD speed digits
      ctx.fillStyle = isEmissive ? '#DBF2FF' : '#F1F8FF';
      ctx.font = `700 ${Math.round(h * 0.125)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(spd), Math.round(w * 0.692), Math.round(h * 0.832));

      // KM/H unit + authentic 75 KM autonomy readout
      ctx.fillStyle = isEmissive ? '#8EC8E8' : '#CBD5E1';
      ctx.font = `700 ${Math.round(h * 0.022)}px "JetBrains Mono", monospace`;
      ctx.fillText('KM/H', Math.round(w * 0.692), Math.round(h * 0.864));

      ctx.textAlign = 'right';
      ctx.font = `700 ${Math.round(h * 0.028)}px "JetBrains Mono", monospace`;
      ctx.fillText('75 KM', Math.round(w * 0.808), Math.round(h * 0.920));
      ctx.restore();
    };

    drawClusterOn(this.canvases.lights.getContext('2d'), false);
    drawClusterOn(this.canvases.lightsEmissive.getContext('2d'), true);
    this.textures.lights.needsUpdate = true;
    this.textures.lightsEmissive.needsUpdate = true;
  }

  /**
   * Adjusts glass clarity when viewing from inside the driver's seat vs exterior showroom.
   */
  setCockpitGlassMode(inCockpit) {
    this.inCockpit = inCockpit;
    if (!this.materials.glass) return;
    if (inCockpit) {
      this.materials.glass.opacity = 0.18;
      this.materials.glass.clearcoat = 0.0;
      this.materials.glass.reflectivity = 0.12;
      this.materials.glass.envMapIntensity = 0.18;
    } else {
      this.materials.glass.opacity = 1.0;
      this.materials.glass.clearcoat = 1.0;
      this.materials.glass.reflectivity = 0.98;
      this.materials.glass.envMapIntensity = this.nightMode ? 2.1 : 2.75;
    }
    this.materials.glass.needsUpdate = true;
  }

  updateLightsEmissive(lightsOn, nightMode = false) {
    this.lightsOn = lightsOn;
    this.nightMode = nightMode;

    if (!this.sources.lights || !this.canvases.lightsEmissive) return;

    const { width, height, pixels } = this.sources.lights;
    const ctx = this.canvases.lightsEmissive.getContext('2d');
    const imgData = ctx.createImageData(width, height);
    const out = imgData.data;

    const lampGain = lightsOn ? 1.0 : 0.0;

    for (let y = 0; y < height; y++) {
      const v = y / height;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const u = x / width;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        let er = 0, eg = 0, eb = 0;

        if (lampGain > 0 && u < 0.315 && v < 0.155) {
          const mask = clamp((lum - 138) / 88, 0, 1) * lampGain;
          er = 255 * mask;
          eg = 248 * mask;
          eb = 235 * mask;
        } else if (lampGain > 0 && u < 0.315 && v >= 0.155 && v < 0.312) {
          const cx = u < 0.156 ? 0.077 : 0.232;
          const cy = 0.233;
          const dist = Math.hypot(u - cx, v - cy);
          if (dist < 0.075) {
            const redMask = clamp((r - g - 60) / 105, 0, 1) * lampGain;
            er = 255 * redMask;
            eg = 20 * redMask;
            eb = 12 * redMask;
          }
        } else if (lampGain > 0 && u < 0.39 && v >= 0.312 && v < 0.435) {
          const amberMask = clamp(((r - b) - 45) / 85, 0, 1) * lampGain * 0.5;
          er = 255 * amberMask;
          eg = 140 * amberMask;
          eb = 16 * amberMask;
        } else if (u > 0.38 && v > 0.64) {
          const lcdMask = clamp((lum - 130) / 90, 0, 1);
          er = 210 * lcdMask;
          eg = 238 * lcdMask;
          eb = 255 * lcdMask;
        } else if (u > 0.07 && u < 0.145 && v > 0.59 && v < 0.735) {
          const btnMask = clamp((lum - 145) / 85, 0, 1) * 0.65;
          er = 235 * btnMask;
          eg = 242 * btnMask;
          eb = 255 * btnMask;
        }

        out[i] = er;
        out[i + 1] = eg;
        out[i + 2] = eb;
        out[i + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    this.textures.lightsEmissive.needsUpdate = true;
    const savedSpeed = this.lastClusterSpeed >= 0 ? this.lastClusterSpeed : 0;
    const savedGear = this.lastClusterGear || 'N';
    this.lastClusterSpeed = -1;
    this.updateClusterReadout(savedSpeed, savedGear);

    if (this.materials.lights) {
      this.materials.lights.emissiveIntensity = nightMode
        ? (lightsOn ? 3.8 : 0.9)
        : (lightsOn ? 2.4 : 0.7);
    }
  }

  setStudioAmbiance(isNight) {
    this.updateLightsEmissive(this.lightsOn, isNight);
    if (this.materials.base) {
      this.materials.base.envMapIntensity = isNight ? 1.15 : 1.55;
    }
    if (this.materials.glass) {
      this.materials.glass.envMapIntensity = this.inCockpit ? 0.38 : (isNight ? 2.1 : 2.75);
    }
    if (this.materials.interior) {
      this.materials.interior.emissiveIntensity = isNight ? 1.6 : 1.05;
    }
  }
}
