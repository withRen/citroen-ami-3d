import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import {
  createWetAsphaltPBR,
  createEpoxyGarageConcretePBR,
  createIndustrialBrickPBR,
  createCorrugatedSteelPBR,
  createSidewalkPavingPBR,
  createBotanicalFoliageTexture
} from './pbrTextures.js?v=11';
import {
  createHaussmannBuildingBlockTemplate,
  createHighPolyBoulevardTreeTemplate,
  createOrnateParisStreetlampTemplate,
  createParisTriumphalArchMesh
} from './highPolyCity.js?v=11';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 uSunDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uCloudLitColor;
  uniform vec3 uCloudShadowColor;
  uniform float uCloudDensity;
  uniform float uNightFactor;
  uniform float uTime;

  varying vec3 vWorldDir;

  // Sine-free 3D hash (Dave Hoskins) — zero Moiré rings or periodic grid stripes!
  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec3 hash33(vec3 p3) {
    p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yxz + 33.33);
    return fract((p3.xxy + p3.yxx) * p3.zyx);
  }

  float noise3D(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm3D(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise3D(p);
      p = p * 2.07 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = clamp(dir.y, 0.0, 1.0);

    // Natural physical Rayleigh zenith-to-horizon atmospheric curve
    float horizonCurve = pow(max(1.0 - elev, 0.0001), 2.65);
    float midSkyCurve = pow(max(1.0 - elev, 0.0001), 6.5);
    vec3 sky = mix(uZenithColor, uHorizonColor, horizonCurve * 0.82 + midSkyCurve * 0.18);

    vec3 sunD = normalize(uSunDir);
    float sunCos = clamp(dot(dir, sunD), 0.0, 1.0);
    float safeSunCos = max(sunCos, 0.0001);

    // Day / Golden Hour solar scattering & soft atmospheric sun disc
    if (uNightFactor < 0.5) {
      float mieHalo = pow(safeSunCos, 5.0) * 0.32 + pow(safeSunCos, 36.0) * 0.55;
      float sunCore = smoothstep(0.9991, 0.99985, sunCos) * 2.4;
      sky += uSunColor * (mieHalo + sunCore);
    } else {
      // Realistic sparse pinpoint stars in 3D Voronoi cells (zero rings or grid artifacts!)
      if (dir.y > 0.10) {
        vec3 cell = floor(dir * 210.0);
        vec3 local = fract(dir * 210.0);
        vec3 rnd = hash33(cell);
        if (rnd.z > 0.968) {
          vec3 starCenter = 0.2 + 0.6 * rnd;
          float d = length(local - starCenter);
          float star = smoothstep(0.16, 0.02, d) * (0.35 + 0.65 * fract(rnd.z * 53.0));
          vec3 starTint = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.94, 0.84), rnd.x);
          sky += starTint * star * smoothstep(0.10, 0.45, dir.y) * 0.75;
        }
      }

      // Realistic crisp 0.5° lunar disc with delicate tight atmospheric corona
      vec3 moonDir = normalize(vec3(-0.38, 0.62, 0.69));
      float moonCos = clamp(dot(dir, moonDir), 0.0, 1.0);
      float moonHalo = pow(max(moonCos, 0.0001), 240.0) * 0.09;
      float moonDisc = smoothstep(0.99978, 0.99988, moonCos) * 0.92;
      sky += vec3(0.86, 0.91, 1.0) * (moonHalo + moonDisc);
    }

    // Distortion-free 3D Spherical Stratocumulus Clouds
    if (dir.y > 0.02) {
      vec3 sphereCloudCoord = vec3(dir.x, dir.y * 2.35 + 0.22, dir.z) * 3.1;
      sphereCloudCoord.xz += vec2(uTime * 0.012, uTime * 0.006);

      float cBase = fbm3D(sphereCloudCoord);
      float cDetail = fbm3D(sphereCloudCoord * 2.4 - vec3(0.0, uTime * 0.01, 0.0));
      float rawCloud = cBase * 0.72 + cDetail * 0.28;
      float cloudMask = smoothstep(1.0 - uCloudDensity, 0.96, rawCloud);

      // Self-shadowing toward sun direction
      float cLightSample = fbm3D(sphereCloudCoord + sunD * 0.24);
      float silverLining = clamp(0.52 + (cBase - cLightSample) * 2.8 + pow(safeSunCos, 4.0) * 0.42, 0.0, 1.0);

      vec3 cloudCol = mix(uCloudShadowColor, uCloudLitColor, silverLining);
      // Fade clouds smoothly into distant horizon haze so there is never a hard seam
      float horizonFade = smoothstep(0.02, 0.26, dir.y);
      sky = mix(sky, cloudCol, cloudMask * horizonFade * 0.76);
    }

    if (dir.y < 0.0) {
      vec3 groundBounce = uHorizonColor * 0.24;
      sky = mix(uHorizonColor, groundBounce, clamp(-dir.y * 4.0, 0.0, 1.0));
    }

    gl_FragColor = vec4(clamp(sky, vec3(0.0), vec3(6.0)), 1.0);
  }
`;

function createChannelSignTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0F131A';
  ctx.fillRect(0, 0, 1024, 192);

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 1000, 168);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 50px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 512, 92);

  ctx.fillStyle = '#F59E0B';
  ctx.font = '600 23px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 512, 144);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVolumetricConeTexture(r, g, b, alphaTop = 0.34) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, `rgba(${r},${g},${b},${alphaTop})`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},${alphaTop * 0.35})`);
  grad.addColorStop(1.0, `rgba(${r},${g},${b},0)`);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(96, 0);
  ctx.lineTo(160, 0);
  ctx.lineTo(254, 512);
  ctx.lineTo(2, 512);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLimestonePBR(maxAniso = 8) {
  const size = 256;
  const rgba = new Uint8Array(size * size * 4);
  const bump = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const jointY = (y % 32) < 2;
    for (let x = 0; x < size; x++) {
      const jointX = ((x + Math.floor(y / 32) * 64) % 128) < 2;
      const idx = (y * size + x) * 4;
      const n = (((x * 374761393) ^ (y * 668265263)) >>> 0) / 4294967295;
      const seam = (jointX || jointY) ? 0.85 : 1.0;
      const base = (218 + (n - 0.5) * 18) * seam;

      rgba[idx] = clamp(Math.round(base * 1.02), 0, 255);
      rgba[idx + 1] = clamp(Math.round(base * 0.96), 0, 255);
      rgba[idx + 2] = clamp(Math.round(base * 0.86), 0, 255);
      rgba[idx + 3] = 255;

      const bVal = (jointX || jointY) ? 60 : Math.round(180 + n * 65);
      bump[idx] = bVal;
      bump[idx + 1] = bVal;
      bump[idx + 2] = bVal;
      bump[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = maxAniso;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bump, size, size, THREE.RGBAFormat);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Ultra-Detailed World Environment:
 *  - High-poly 3D sculpted Haussmannian avenue blocks (~22k tris/block merged into 6 batches)
 *  - High-poly recursive 3D TubeGeometry trees + LatheGeometry Parisian cast-iron streetlamps
 *  - Monumental 3D Arc de Triomphe at the perspective vanishing point
 *  - Real high-poly GLB vehicles (curbside parked + live oncoming lane traffic!)
 *  - Non-blocking Poly Haven 2K HDRI + camera-scanned PBR texture & photogrammetry prop enhancer
 */
export class AmiWorldEnvironment {
  constructor(scene, renderer, callbacks = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.callbacks = callbacks;
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();

    this.mode = 'GARAGE_IDLE';
    this.mood = 'golden';

    this.cruiseSpeed = 13.0;
    this.speed = 0;
    this.prevSpeed = 0;
    this.acceleration = 0;
    this.totalDistance = 0;

    this.garageZ = 0;
    this.frontDoorOpen = 0;
    this.rearDoorOpen = 0;

    this.entryStartDist = 21.0;
    this.entryDuration = 3.2;
    this.entryTimer = 0;
    this.exitTimer = 0;

    this.numSegments = 7;
    this.segmentLen = 28.0; // Matches two 13.8m Haussmannian buildings per block!
    this.cityScrollOffset = 0;
    this.segments = [];
    this.parkedCarSlots = [];
    this.oncomingCars = [];
    this.garageAccentMaterials = [];
    this.treeCrownMeshes = [];
    this.interiorRoomMats = [];
    this.neonSignMeshes = [];

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.currentEnvRT = null;
    this.hdriTextures = {};

    this.buildSkyAndDynamicEnv();
    this.buildPlanarReflector();
    this.buildGarage();
    this.buildHighPolyHaussmannCity();
    this.buildTriumphalHorizonVista();

    this.applyLightingMood('golden');
    this.streamPolyHavenAndGlbAssets();
  }

  buildSkyAndDynamicEnv() {
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.55, 0.22, 0.80).normalize() },
      uZenithColor: { value: new THREE.Color('#1B4882') },
      uHorizonColor: { value: new THREE.Color('#EE9B64') },
      uSunColor: { value: new THREE.Color('#FFC078') },
      uCloudLitColor: { value: new THREE.Color('#FFE0BD') },
      uCloudShadowColor: { value: new THREE.Color('#636B88') },
      uCloudDensity: { value: 0.46 },
      uNightFactor: { value: 0.0 },
      uTime: { value: 0.0 }
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER
    });

    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(185, 48, 32), skyMat);
    this.scene.add(this.skyDome);

    this.envBakeScene = new THREE.Scene();
    this.envBakeDome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), skyMat);
    this.envBakeScene.add(this.envBakeDome);
  }

  bakeEnvironmentProbe() {
    // Use real photographic Poly Haven HDRI if already streamed for this mood; otherwise physical sky probe
    if (this.hdriTextures[this.mood]) {
      this.scene.environment = this.hdriTextures[this.mood];
      return;
    }
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
    }
    this.currentEnvRT = this.pmremGenerator.fromScene(this.envBakeScene, 0.02);
    this.scene.environment = this.currentEnvRT.texture;
  }

  buildPlanarReflector() {
    this.reflectionRT = new THREE.WebGLRenderTarget(768, 768, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType
    });
    this.reflectionCamera = new THREE.PerspectiveCamera();
    this.reflectionTextureMatrix = new THREE.Matrix4();
    this.reflectionClipPlane = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02)];
    this._tmpCamDir = new THREE.Vector3();
    this._tmpLookTarget = new THREE.Vector3();

    const reflMat = new THREE.ShaderMaterial({
      uniforms: {
        tReflection: { value: this.reflectionRT.texture },
        uTexMatrix: { value: this.reflectionTextureMatrix },
        uTint: { value: new THREE.Color(0x7a8494) }
      },
      vertexShader: `
        uniform mat4 uTexMatrix;
        varying vec4 vReflUv;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vReflUv = uTexMatrix * worldPos;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D tReflection;
        uniform vec3 uTint;
        varying vec4 vReflUv;
        void main() {
          vec3 proj = vReflUv.xyz / max(vReflUv.w, 0.0001);
          vec2 uv = clamp(proj.xy, 0.001, 0.999);
          vec3 refl = texture2D(tReflection, uv).rgb * uTint;
          gl_FragColor = vec4(refl, 1.0);
        }
      `,
      depthWrite: true
    });

    const reflGeo = new THREE.PlaneGeometry(34, 220);
    this.groundReflector = new THREE.Mesh(reflGeo, reflMat);
    this.groundReflector.rotation.x = -Math.PI / 2;
    this.groundReflector.position.set(0, -0.012, 40);
    this.groundReflector.renderOrder = -3;
    this.scene.add(this.groundReflector);
  }

  renderPlanarReflection(renderer, scene, camera) {
    if (!this.groundReflector) return;

    camera.updateMatrixWorld(true);
    this.reflectionCamera.position.copy(camera.position);
    this.reflectionCamera.position.y = -this.reflectionCamera.position.y;

    camera.getWorldDirection(this._tmpCamDir);
    this._tmpLookTarget.copy(camera.position).add(this._tmpCamDir);
    this._tmpLookTarget.y = -this._tmpLookTarget.y;

    this.reflectionCamera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this.reflectionCamera.up.y = -this.reflectionCamera.up.y;
    this.reflectionCamera.lookAt(this._tmpLookTarget);
    this.reflectionCamera.projectionMatrix.copy(camera.projectionMatrix);
    this.reflectionCamera.updateMatrixWorld(true);

    this.reflectionTextureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.reflectionTextureMatrix.multiply(this.reflectionCamera.projectionMatrix);
    this.reflectionTextureMatrix.multiply(this.reflectionCamera.matrixWorldInverse);

    this.groundReflector.visible = false;
    const prevShadows = renderer.shadowMap.autoUpdate;
    const prevClipping = renderer.clippingPlanes;
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = this.reflectionClipPlane;

    renderer.setRenderTarget(this.reflectionRT);
    renderer.clear();
    renderer.render(scene, this.reflectionCamera);

    renderer.clippingPlanes = prevClipping;
    renderer.shadowMap.autoUpdate = prevShadows;
    renderer.setRenderTarget(null);
    this.groundReflector.visible = true;
  }

  buildGarage() {
    this.garageGroup = new THREE.Group();
    this.scene.add(this.garageGroup);

    const W = 11.8;
    const L = 14.0;
    const H = 5.2;
    const halfW = W / 2;
    const halfL = L / 2;

    const floorPBR = createEpoxyGarageConcretePBR(this.maxAniso);
    this.garageFloorMat = new THREE.MeshStandardMaterial({
      map: floorPBR.map,
      normalMap: floorPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: floorPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
      transparent: true,
      envMapIntensity: 0.9
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.4, L + 1.0), this.garageFloorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.001;
    floorMesh.renderOrder = -1;
    floorMesh.receiveShadow = true;
    this.garageGroup.add(floorMesh);

    const brickPBR = createIndustrialBrickPBR([5, 2.2]);
    this.garageBrickMat = new THREE.MeshStandardMaterial({
      map: brickPBR.map,
      normalMap: brickPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: brickPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      side: THREE.FrontSide
    });

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(L, H), this.garageBrickMat);
    leftWall.position.set(halfW, H / 2, 0);
    leftWall.rotation.y = -Math.PI / 2;
    leftWall.receiveShadow = true;
    this.garageGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(L, H), this.garageBrickMat);
    rightWall.position.set(-halfW, H / 2, 0);
    rightWall.rotation.y = Math.PI / 2;
    rightWall.receiveShadow = true;
    this.garageGroup.add(rightWall);

    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0x151921,
      roughness: 0.78,
      metalness: 0.35,
      side: THREE.FrontSide
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, L), ceilingMat);
    ceiling.position.set(0, H, 0);
    ceiling.rotation.x = Math.PI / 2;
    this.garageGroup.add(ceiling);

    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1d232c, roughness: 0.38, metalness: 0.78 });
    const galvSteelMat = new THREE.MeshStandardMaterial({ color: 0x8b95a3, roughness: 0.32, metalness: 0.82 });
    const concretePillarMat = new THREE.MeshStandardMaterial({ color: 0x5c636e, roughness: 0.85, metalness: 0.05 });
    const redToolMat = new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.24, metalness: 0.35, clearcoat: 0.75 });
    const safetyYellowMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.38, metalness: 0.25 });
    const neonAccentMat = new THREE.MeshStandardMaterial({
      color: 0xff5e1a,
      emissive: new THREE.Color(0xff5e1a),
      emissiveIntensity: 2.2,
      roughness: 0.2
    });
    this.garageAccentMaterials.push(neonAccentMat);

    this.ceilingGroup = new THREE.Group();
    this.garageGroup.add(this.ceilingGroup);

    this.garageFluorescentMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff6e8),
      emissiveIntensity: 2.6,
      roughness: 0.1
    });

    const hazeConeTex = createVolumetricConeTexture(255, 246, 230, 0.14);
    const hazeConeMat = new THREE.MeshBasicMaterial({
      map: hazeConeTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    for (const tz of [-4.5, -1.5, 1.5, 4.5]) {
      const chordTop = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.14, 0.14), darkSteelMat);
      chordTop.position.set(0, H - 0.12, tz);
      this.ceilingGroup.add(chordTop);

      const chordBot = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.12, 0.12), darkSteelMat);
      chordBot.position.set(0, H - 0.56, tz);
      this.ceilingGroup.add(chordBot);

      for (const lx of [-2.2, 2.2]) {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.28), galvSteelMat);
        hood.position.set(lx, H - 0.72, tz);
        this.ceilingGroup.add(hood);

        const tube = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.04, 0.18), this.garageFluorescentMat);
        tube.position.set(lx, H - 0.76, tz);
        this.ceilingGroup.add(tube);

        const haze = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), hazeConeMat);
        haze.position.set(lx, H - 2.35, tz);
        this.ceilingGroup.add(haze);
      }
    }

    this.garageInteriorLight = new THREE.PointLight(0xfff2dd, 2.2, 14, 1.4);
    this.garageInteriorLight.position.set(0, 4.1, 0);
    this.garageGroup.add(this.garageInteriorLight);

    this.leftWallProps = new THREE.Group();
    this.garageGroup.add(this.leftWallProps);

    for (const pz of [-4.5, 0, 4.5]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.28, H, 0.36), concretePillarMat);
      pilaster.position.set(halfW - 0.14, H / 2, pz);
      this.leftWallProps.add(pilaster);
    }

    const hvacDuct = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, L - 1.2, 20), galvSteelMat);
    hvacDuct.rotation.x = Math.PI / 2;
    hvacDuct.position.set(halfW - 0.42, H - 0.95, 0);
    this.leftWallProps.add(hvacDuct);

    const signBacking = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.55, 2.4), darkSteelMat);
    signBacking.position.set(halfW - 0.18, 2.55, -2.25);
    this.leftWallProps.add(signBacking);

    for (const cy of [2.42, 2.74]) {
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.62), neonAccentMat);
      armL.position.set(halfW - 0.23, cy, -2.47);
      armL.rotation.x = 0.58;
      this.leftWallProps.add(armL);

      const armR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.62), neonAccentMat);
      armR.position.set(halfW - 0.23, cy, -2.03);
      armR.rotation.x = -0.58;
      this.leftWallProps.add(armR);
    }

    const toolChest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.18, 1.85), redToolMat);
    toolChest.position.set(halfW - 0.45, 0.59, 2.35);
    toolChest.castShadow = true;
    this.leftWallProps.add(toolChest);

    for (let dy = 0.22; dy <= 1.04; dy += 0.16) {
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 1.68), galvSteelMat);
      pull.position.set(halfW - 0.80, dy, 2.35);
      this.leftWallProps.add(pull);
    }

    this.rightWallProps = new THREE.Group();
    this.garageGroup.add(this.rightWallProps);

    for (const pz of [-4.5, 0, 4.5]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.28, H, 0.36), concretePillarMat);
      pilaster.position.set(-halfW + 0.14, H / 2, pz);
      this.rightWallProps.add(pilaster);
    }

    const wallbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.66, 0.44),
      new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.22, clearcoat: 0.8 })
    );
    wallbox.position.set(-halfW + 0.38, 1.55, 0.0);
    this.rightWallProps.add(wallbox);

    const evLed = new THREE.Mesh(
      new THREE.TorusGeometry(0.10, 0.02, 12, 32),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: new THREE.Color(0x10b981), emissiveIntensity: 2.8 })
    );
    evLed.rotation.y = Math.PI / 2;
    evLed.position.set(-halfW + 0.50, 1.62, 0.0);
    this.rightWallProps.add(evLed);

    const cableCoil = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.032, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.65 })
    );
    cableCoil.rotation.y = Math.PI / 2;
    cableCoil.position.set(-halfW + 0.33, 1.05, 0.0);
    this.rightWallProps.add(cableCoil);

    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.90, 2.75), darkSteelMat);
    benchBase.position.set(-halfW + 0.5, 0.45, -2.55);
    benchBase.castShadow = true;
    this.rightWallProps.add(benchBase);

    const benchWood = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.07, 2.88),
      new THREE.MeshStandardMaterial({ color: 0x9a6b42, roughness: 0.58 })
    );
    benchWood.position.set(-halfW + 0.5, 0.935, -2.55);
    this.rightWallProps.add(benchWood);

    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.88 });
    for (const tz of [2.4, 3.25, 4.1]) {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.115, 16, 28), rubberMat);
      tire.rotation.y = Math.PI / 2;
      tire.position.set(-halfW + 0.48, 0.52, tz);
      tire.castShadow = true;
      this.rightWallProps.add(tire);
    }

    for (const sx of [-1, 1]) {
      const liftPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.65, 0.28), safetyYellowMat);
      liftPost.position.set(sx * 2.58, 1.825, -0.35);
      liftPost.castShadow = true;
      this.garageGroup.add(liftPost);

      const liftBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.62), darkSteelMat);
      liftBase.position.set(sx * 2.58, 0.02, -0.35);
      this.garageGroup.add(liftBase);
    }

    const corrPBR = createCorrugatedSteelPBR([2, 1]);
    const corrugatedMat = new THREE.MeshStandardMaterial({
      map: corrPBR.map,
      normalMap: corrPBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: corrPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.78
    });

    const extConcreteMat = new THREE.MeshStandardMaterial({ color: 0x2c323c, roughness: 0.74, metalness: 0.12 });

    this.frontDoorSystem = this.createPortalEnd(halfL, 1, extConcreteMat, darkSteelMat, corrugatedMat, safetyYellowMat, halfW, H);
    this.rearDoorSystem = this.createPortalEnd(-halfL, -1, extConcreteMat, darkSteelMat, corrugatedMat, safetyYellowMat, halfW, H);

    const sunShaftTex = createVolumetricConeTexture(255, 206, 142, 0.32);
    this.doorGodrayMat = new THREE.MeshBasicMaterial({
      map: sunShaftTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.doorGodrayMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 7.5), this.doorGodrayMat);
    this.doorGodrayMesh.rotation.x = -Math.PI * 0.36;
    this.doorGodrayMesh.position.set(0, 1.85, halfL - 2.6);
    this.garageGroup.add(this.doorGodrayMesh);

    this.applySectionalDoorPose(this.frontDoorSystem, 0);
    this.applySectionalDoorPose(this.rearDoorSystem, 0);
  }

  createPortalEnd(zPos, dirSign, facadeMat, steelMat, corrugatedMat, bollardMat, halfW, H) {
    const portalGroup = new THREE.Group();
    portalGroup.position.z = zPos;
    this.garageGroup.add(portalGroup);

    const doorOpenW = 5.6;
    const doorOpenH = 3.6;
    const pierW = halfW - doorOpenW / 2;

    for (const sx of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, H, 0.44), facadeMat);
      pier.position.set(sx * (doorOpenW / 2 + pierW / 2), H / 2, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      portalGroup.add(pier);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.10, doorOpenH + 0.55, 0.14), steelMat);
      rail.position.set(sx * (doorOpenW / 2 - 0.05), (doorOpenH + 0.55) / 2, -dirSign * 0.14);
      portalGroup.add(rail);

      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.95, 14), bollardMat);
      bollard.position.set(sx * (doorOpenW / 2 - 0.18), 0.475, dirSign * 0.38);
      bollard.castShadow = true;
      portalGroup.add(bollard);
    }

    const headerH = H - doorOpenH;
    const header = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.2, headerH, 0.46), facadeMat);
    header.position.set(0, doorOpenH + headerH / 2, 0);
    header.castShadow = true;
    portalGroup.add(header);

    const signTex = createChannelSignTexture('CITROËN URBAN GARAGE', 'ATELIER ÉLECTRIQUE // BAY 01');
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: signTex,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.4
    });

    const extSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.95), signMat);
    extSign.position.set(0, doorOpenH + 0.76, dirSign * 0.24);
    if (dirSign < 0) extSign.rotation.y = Math.PI;
    portalGroup.add(extSign);

    const intSign = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.80), signMat);
    intSign.position.set(0, doorOpenH + 0.76, -dirSign * 0.24);
    if (dirSign > 0) intSign.rotation.y = Math.PI;
    portalGroup.add(intSign);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff8c00,
      emissive: new THREE.Color(0xff7700),
      emissiveIntensity: 0.0,
      roughness: 0.15
    });
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 0.18, 16), beaconMat);
    beacon.position.set(-doorOpenW / 2 - 0.28, doorOpenH - 0.22, -dirSign * 0.25);
    portalGroup.add(beacon);

    const beaconExt = beacon.clone();
    beaconExt.position.z = dirSign * 0.25;
    portalGroup.add(beaconExt);

    const wiredGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfd4ea,
      transparent: true,
      opacity: 0.38,
      roughness: 0.12,
      ior: 1.5
    });

    const panelCount = 5;
    const panelH = doorOpenH / panelCount;
    const panels = [];
    for (let i = 0; i < panelCount; i++) {
      const pGroup = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(doorOpenW - 0.12, panelH - 0.025, 0.065), corrugatedMat);
      slab.castShadow = true;
      slab.receiveShadow = true;
      pGroup.add(slab);

      if (i === 2 || i === 3) {
        for (const wx of [-1.55, 0, 1.55]) {
          const lite = new THREE.Mesh(new THREE.BoxGeometry(1.15, panelH * 0.44, 0.08), wiredGlassMat);
          lite.position.x = wx;
          pGroup.add(lite);
        }
      }

      portalGroup.add(pGroup);
      panels.push({ group: pGroup, index: i, panelH });
    }

    return { portalGroup, panels, doorOpenH, dirSign, beaconMat };
  }

  applySectionalDoorPose(doorSys, openProgress) {
    const { panels, doorOpenH, dirSign, beaconMat } = doorSys;
    const travel = clamp(openProgress, 0, 1) * (doorOpenH + 0.35);
    const elbowStart = doorOpenH - 0.25;
    const radius = 0.50;

    if (openProgress > 0.02 && openProgress < 0.98) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.018);
      beaconMat.emissiveIntensity = 0.8 + pulse * 3.5;
    } else {
      beaconMat.emissiveIntensity = 0.04;
    }

    for (const p of panels) {
      const s = (p.index + 0.5) * p.panelH + travel;
      let y = s;
      let zLocal = -dirSign * 0.11;
      let rotX = 0;

      if (s > elbowStart) {
        const over = s - elbowStart;
        const arcLen = (Math.PI / 2) * radius;
        if (over <= arcLen) {
          const theta = over / radius;
          y = elbowStart + Math.sin(theta) * radius;
          zLocal = -dirSign * (0.11 + (1 - Math.cos(theta)) * radius);
          rotX = -dirSign * theta;
        } else {
          const horiz = over - arcLen;
          y = elbowStart + radius;
          zLocal = -dirSign * (0.11 + radius + horiz);
          rotX = -dirSign * (Math.PI / 2);
        }
      }

      p.group.position.set(0, y, zLocal);
      p.group.rotation.x = rotX;
    }
  }

  buildHighPolyHaussmannCity() {
    this.cityGroup = new THREE.Group();
    this.scene.add(this.cityGroup);

    const asphaltPlain = createWetAsphaltPBR(false, this.maxAniso);
    const asphaltCross = createWetAsphaltPBR(true, this.maxAniso);

    const makeRoadMat = (pbr) => new THREE.MeshStandardMaterial({
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: pbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.06,
      transparent: true,
      envMapIntensity: 1.25
    });

    this.roadMatPlain = makeRoadMat(asphaltPlain);
    this.roadMatCross = makeRoadMat(asphaltCross);

    const walkPBR = createSidewalkPavingPBR([2, 7]);
    this.sidewalkMat = new THREE.MeshStandardMaterial({
      map: walkPBR.map,
      normalMap: walkPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: walkPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.04
    });

    const curbMat = new THREE.MeshStandardMaterial({ color: 0x868e99, roughness: 0.68, metalness: 0.06 });

    // Shared High-Detail PBR Architectural Materials for Haussmannian Blocks
    const limePBR = createLimestonePBR(this.maxAniso);
    this.haussmannStoneMats = [
      new THREE.MeshStandardMaterial({
        color: 0xf4ead8,
        map: limePBR.map,
        bumpMap: limePBR.bumpMap,
        bumpScale: 0.035,
        roughness: 0.78,
        metalness: 0.03
      }),
      new THREE.MeshStandardMaterial({
        color: 0xe6dac8,
        map: limePBR.map,
        bumpMap: limePBR.bumpMap,
        bumpScale: 0.035,
        roughness: 0.80,
        metalness: 0.03
      })
    ];

    const zincRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b4554,
      roughness: 0.46,
      metalness: 0.58,
      envMapIntensity: 1.2
    });

    const wroughtIronMat = new THREE.MeshStandardMaterial({
      color: 0x181d24,
      roughness: 0.36,
      metalness: 0.78
    });

    const archGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x162233,
      roughness: 0.03,
      metalness: 0.08,
      ior: 1.52,
      reflectivity: 0.96,
      envMapIntensity: 2.4
    });

    const warmInteriorMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b5,
      emissive: new THREE.Color(0xffc878),
      emissiveIntensity: 0.65,
      roughness: 0.85
    });
    this.interiorRoomMats.push(warmInteriorMat);

    const awningColors = [0x9f1d2c, 0x165b45, 0x1e3a6e, 0xb85228];
    const awningMats = awningColors.map((hex) => new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.84,
      metalness: 0.02
    }));

    // Pre-compile 2 distinct high-poly Haussmannian 3D building templates (~22k tris each!)
    const buildingTemplates = [
      createHaussmannBuildingBlockTemplate(0),
      createHaussmannBuildingBlockTemplate(1)
    ];

    // Pre-compile High-Poly 3D Recursive Boulevard Trees & Ornate Cast-Iron Streetlamps!
    const treeTemplates = [
      createHighPolyBoulevardTreeTemplate(1),
      createHighPolyBoulevardTreeTemplate(2)
    ];
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3f35, roughness: 0.92 });
    const canopyTex = createBotanicalFoliageTexture('canopy');
    const foliageMat = new THREE.MeshStandardMaterial({
      map: canopyTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.02
    });

    const lampTemplate = createOrnateParisStreetlampTemplate();
    this.streetLampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff6e0,
      emissive: new THREE.Color(0xffc675),
      emissiveIntensity: 1.6
    });

    // Pool of 6 Real Dynamic 3D Streetlamp PointLights illuminating road, curbs & Haussmannian facades!
    this.dynamicStreetLights = [];
    for (let k = 0; k < 6; k++) {
      const pl = new THREE.PointLight(0xffbe73, 0, 26, 1.45);
      this.scene.add(pl);
      this.dynamicStreetLights.push(pl);
    }

    const instantiateBuilding = (tplIdx, stoneIdx, awningIdx) => {
      const tpl = buildingTemplates[tplIdx];
      const grp = new THREE.Group();

      if (tpl.stone) {
        const m = new THREE.Mesh(tpl.stone, this.haussmannStoneMats[stoneIdx]);
        m.castShadow = true;
        m.receiveShadow = true;
        grp.add(m);
      }
      if (tpl.zinc) {
        const m = new THREE.Mesh(tpl.zinc, zincRoofMat);
        m.castShadow = true;
        grp.add(m);
      }
      if (tpl.iron) {
        const m = new THREE.Mesh(tpl.iron, wroughtIronMat);
        m.castShadow = true;
        grp.add(m);
      }
      if (tpl.glass) {
        const m = new THREE.Mesh(tpl.glass, archGlassMat);
        grp.add(m);
      }
      if (tpl.interiorLit) {
        const m = new THREE.Mesh(tpl.interiorLit, warmInteriorMat);
        grp.add(m);
      }
      if (tpl.awning) {
        const m = new THREE.Mesh(tpl.awning, awningMats[awningIdx]);
        m.castShadow = true;
        grp.add(m);
      }
      return grp;
    };

    for (let i = 0; i < this.numSegments; i++) {
      const seg = new THREE.Group();
      const hasCross = i % 2 === 1;

      // 1. Wide Boulevard Wet/Dry Asphalt
      const road = new THREE.Mesh(
        new THREE.PlaneGeometry(15.6, this.segmentLen + 0.06),
        hasCross ? this.roadMatCross : this.roadMatPlain
      );
      road.rotation.x = -Math.PI / 2;
      road.position.y = -0.005;
      road.renderOrder = -2;
      road.receiveShadow = true;
      seg.add(road);

      // 2. Granite Curbstones & Cut-Stone Sidewalks
      for (const sx of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, this.segmentLen + 0.04), curbMat);
        curb.position.set(sx * 7.94, 0.08, 0);
        curb.receiveShadow = true;
        seg.add(curb);

        const walk = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.16, this.segmentLen + 0.04), this.sidewalkMat);
        walk.position.set(sx * (8.10 + 7.25), 0.075, 0);
        walk.receiveShadow = true;
        seg.add(walk);

        // 3. Two High-Poly 3D Haussmannian Buildings per side (each 13.6m wide -> 27.2m along 28m block!)
        for (let b = 0; b < 2; b++) {
          const tplIdx = (i + b + (sx > 0 ? 1 : 0)) % 2;
          const stoneIdx = (i + b) % 2;
          const awningIdx = (i * 2 + b + (sx > 0 ? 0 : 2)) % awningMats.length;
          const bldg = instantiateBuilding(tplIdx, stoneIdx, awningIdx);

          bldg.position.set(sx * 14.3, 0.15, b === 0 ? -7.0 : 7.0);
          // Face front facade (+X in template) inward toward X = 0 roadway!
          bldg.rotation.y = sx < 0 ? 0 : Math.PI;
          seg.add(bldg);
        }
      }

      // 4. High-Poly Boulevard Trees, Ornate Cast-Iron Streetlamps, Traffic Signals & GLB Vehicle Bays
      const streetProps = new THREE.Group();
      seg.add(streetProps);

      for (const sx of [-1, 1]) {
        // Recursive 3D Branching Platanus Boulevard Trees (2 per side per 28m segment)
        for (const tz of [-6.8, 6.8]) {
          const tTpl = treeTemplates[(i + (tz > 0 ? 1 : 0)) % 2];
          const tGrp = new THREE.Group();
          tGrp.position.set(sx * 9.35, 0.15, tz);
          tGrp.rotation.y = (i * 1.7 + sx + tz) % (Math.PI * 2);

          // Cast-iron Parisian tree grate
          const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.03, 16), wroughtIronMat);
          tGrp.add(grate);

          const barkMesh = new THREE.Mesh(tTpl.barkGeo, barkMat);
          barkMesh.castShadow = true;
          barkMesh.receiveShadow = true;
          tGrp.add(barkMesh);

          const crownMesh = new THREE.Mesh(tTpl.foliageGeo, foliageMat);
          crownMesh.castShadow = true;
          tGrp.add(crownMesh);
          this.treeCrownMeshes.push(crownMesh);

          streetProps.add(tGrp);
        }

        // Ornate LatheGeometry Parisian Streetlamp
        const lampGrp = new THREE.Group();
        lampGrp.position.set(sx * 8.35, 0.15, 0.0);
        lampGrp.rotation.y = sx > 0 ? 0 : Math.PI;

        const lampIron = new THREE.Mesh(lampTemplate.ironGeo, wroughtIronMat);
        lampIron.castShadow = true;
        lampGrp.add(lampIron);

        const lampBulb = new THREE.Mesh(lampTemplate.bulbGeo, this.streetLampBulbMat);
        lampGrp.add(lampBulb);

        streetProps.add(lampGrp);
      }

      // Curbside GLB Vehicle Anchor Slot (populated with real 30k–150k vertex GLB cars!)
      if (!hasCross) {
        const sideSign = i % 2 === 0 ? 1 : -1;
        const carSlot = new THREE.Group();
        carSlot.position.set(sideSign * 6.05, 0.0, 2.2);
        if (sideSign < 0) carSlot.rotation.y = Math.PI;
        streetProps.add(carSlot);
        this.parkedCarSlots.push({ slot: carSlot, seed: i });
      } else if (i % 4 === 1) {
        // Parisian Traffic Signal Gantry
        const gantry = new THREE.Group();
        gantry.position.set(-8.2, 0.15, -1.8);

        const vPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.8, 16), wroughtIronMat);
        vPost.position.y = 2.9;
        gantry.add(vPost);

        const hBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 7.6, 12), wroughtIronMat);
        hBeam.rotation.z = Math.PI / 2;
        hBeam.position.set(3.7, 5.55, 0);
        gantry.add(hBeam);

        for (const bx of [3.2, 6.2]) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.88, 0.24), wroughtIronMat);
          box.position.set(bx, 5.35, 0);
          gantry.add(box);

          const greenLight = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 14, 14),
            new THREE.MeshStandardMaterial({
              color: 0x10b981,
              emissive: new THREE.Color(0x10f59b),
              emissiveIntensity: 3.6
            })
          );
          greenLight.position.set(bx, 5.12, -0.13);
          gantry.add(greenLight);
        }

        streetProps.add(gantry);
      }

      this.cityGroup.add(seg);
      this.segments.push({ group: seg, streetProps });
    }

    // Live Oncoming Traffic Layer (real GLB cars cruising in opposite lane X = -3.75!)
    this.trafficGroup = new THREE.Group();
    this.scene.add(this.trafficGroup);

    this.layoutCitySegments();
  }

  buildTriumphalHorizonVista() {
    // Monumental 3D Parisian Arc de Triomphe framed at the vanishing point of the avenue!
    this.vistaGroup = new THREE.Group();
    this.archStoneMat = new THREE.MeshStandardMaterial({
      color: 0xe8dcc8,
      emissive: new THREE.Color(0xffcf96),
      emissiveIntensity: 0.12,
      roughness: 0.76,
      metalness: 0.04
    });
    const arch = createParisTriumphalArchMesh(this.archStoneMat);
    arch.position.set(0, 0, 156);
    this.vistaGroup.add(arch);
    this.scene.add(this.vistaGroup);
  }

  /**
   * Populates curbside parking bays and live oncoming lane traffic with real
   * high-polygon 30,000-vertex GLB vehicles (zero low-poly BoxGeometry cars!).
   */
  populateVehiclesFromAmiGlb(amiRootModel) {
    if (!amiRootModel) return;

    const paletteConfigs = [
      { body: 0x5c6852, rough: 0.22 }, // Khaki
      { body: 0x6e584c, rough: 0.20 }, // Night Sepia
      { body: 0x3b5978, rough: 0.18 }, // Slate Blue
      { body: 0x333942, rough: 0.16 }  // Graphite
    ];

    const buildStyledCarClone = (cfg) => {
      const clone = amiRootModel.clone(true);
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: cfg.body,
        roughness: cfg.rough,
        metalness: 0.18,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08
      });
      const darkGlass = new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        roughness: 0.04,
        metalness: 0.1,
        reflectivity: 0.96
      });

      const wheels = [];
      clone.traverse((n) => {
        if (!n.isMesh) return;
        if (n.name.includes('Box001')) {
          n.visible = false;
          return;
        }
        n.castShadow = true;
        n.receiveShadow = true;
        if (n.name.includes('Ami_Base')) {
          n.material = bodyMat;
        } else if (n.name.includes('Ami_Glass')) {
          n.material = darkGlass;
        }
        if (n.name.includes('WHEEL_Ami_Wheels')) {
          wheels.push(n);
        }
      });
      return { root: clone, wheels };
    };

    // 1. Curbside Parked High-Poly GLB Vehicles
    this.parkedCarSlots.forEach((entry, idx) => {
      const cfg = paletteConfigs[idx % paletteConfigs.length];
      const { root } = buildStyledCarClone(cfg);
      entry.slot.clear();
      entry.slot.add(root);
    });

    // 2. Live Oncoming Lane Traffic (2 high-poly vehicles cruising smoothly in X = -3.75!)
    for (let i = 0; i < 2; i++) {
      const cfg = paletteConfigs[(i + 1) % paletteConfigs.length];
      const { root, wheels } = buildStyledCarClone(cfg);
      root.rotation.y = Math.PI; // Facing -Z (oncoming lane!)
      root.position.set(-3.75, 0, 55 + i * 88);
      this.trafficGroup.add(root);
      this.oncomingCars.push({ root, wheels, z: 55 + i * 88 });
    }
  }

  /**
   * Streams CC0 camera-scanned PBR textures, 2K HDRI sky reflections, and high-poly
   * Ferrari GLB + Poly Haven photogrammetry street props in the background!
   */
  async streamPolyHavenAndGlbAssets() {
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');

    // 1. Stream Official Three.js High-Poly Ferrari GLB (150k tris!) into curbside luxury slots
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(draco);

      gltfLoader.load(
        'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/ferrari.glb',
        (gltf) => {
          const baseCar = gltf.scene;
          const luxuryColors = [0x1e242b, 0x7c1d26, 0x1e324a];

          this.parkedCarSlots.forEach((entry, idx) => {
            if (idx % 2 !== 1) return; // Mix parked Ferraris & parked Citroën Amis along the avenue!
            const carClone = baseCar.clone(true);
            const paintMat = new THREE.MeshPhysicalMaterial({
              color: luxuryColors[idx % luxuryColors.length],
              metalness: 0.72,
              roughness: 0.16,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04
            });
            carClone.traverse((n) => {
              if (n.isMesh) {
                n.castShadow = true;
                n.receiveShadow = true;
                if (n.name === 'body') n.material = paintMat;
              }
            });
            entry.slot.clear();
            entry.slot.add(carClone);
          });
        },
        undefined,
        () => {}
      );
    } catch {}

    // 2. Stream Poly Haven 1K Sunset HDRI for true photographic reflections on clearcoat & glass
    try {
      const rgbe = new RGBELoader();
      rgbe.setCrossOrigin('anonymous');
      rgbe.load(
        'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/venice_sunset_1k.hdr',
        (hdrTex) => {
          const envMap = this.pmremGenerator.fromEquirectangular(hdrTex).texture;
          hdrTex.dispose();
          this.hdriTextures.golden = envMap;
          if (this.mood === 'golden') {
            this.scene.environment = envMap;
          }
        },
        undefined,
        () => {}
      );
    } catch {}

    // 3. Stream Poly Haven Camera-Scanned Brick & Sidewalk Cobblestone PBR Maps
    const applyScannedTextureSet = async (slug, targetMat, repeatVec) => {
      try {
        const res = await fetch(`https://api.polyhaven.com/files/${slug}`);
        if (!res.ok) return;
        const json = await res.json();
        const diffUrl = json?.Diffuse?.['1k']?.jpg?.url;
        const norUrl = json?.nor_gl?.['1k']?.jpg?.url;
        const roughUrl = json?.Rough?.['1k']?.jpg?.url;
        if (!diffUrl || !norUrl) return;

        const loadT = (url, isSrgb) =>
          new Promise((resolve, reject) => {
            texLoader.load(
              url,
              (t) => {
                t.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
                t.wrapS = THREE.RepeatWrapping;
                t.wrapT = THREE.RepeatWrapping;
                t.repeat.copy(repeatVec);
                t.anisotropy = this.maxAniso;
                resolve(t);
              },
              undefined,
              reject
            );
          });

        const [diffMap, norMap, roughMap] = await Promise.all([
          loadT(diffUrl, true),
          loadT(norUrl, false),
          roughUrl ? loadT(roughUrl, false) : Promise.resolve(null)
        ]);

        targetMat.map = diffMap;
        targetMat.normalMap = norMap;
        if (roughMap) targetMat.roughnessMap = roughMap;
        targetMat.needsUpdate = true;
      } catch {}
    };

    applyScannedTextureSet('brick_wall_006', this.garageBrickMat, new THREE.Vector2(4, 2));
    applyScannedTextureSet('cobblestone_pavement', this.sidewalkMat, new THREE.Vector2(3, 9));
  }

  layoutCitySegments() {
    const totalSpan = this.numSegments * this.segmentLen;
    const activeLampZ = [];

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const rawZ = i * this.segmentLen - this.cityScrollOffset;
      const wrappedZ = ((((rawZ + 56) % totalSpan) + totalSpan) % totalSpan) - 56;
      seg.group.position.z = wrappedZ;

      if (this.garageGroup.visible) {
        seg.streetProps.visible = Math.abs(wrappedZ - this.garageZ) > 11.5;
      } else {
        seg.streetProps.visible = true;
      }

      if (seg.streetProps.visible && wrappedZ > -14 && wrappedZ < 76) {
        activeLampZ.push(wrappedZ);
      }
    }

    // Position the 6 real 3D PointLights at the nearest left/right streetlamp lanterns!
    if (this.dynamicStreetLights && this.dynamicStreetLights.length >= 6) {
      activeLampZ.sort((a, b) => Math.abs(a - 14) - Math.abs(b - 14));
      for (let pair = 0; pair < 3; pair++) {
        const lz = pair < activeLampZ.length ? activeLampZ[pair] : 1000;
        const lightL = this.dynamicStreetLights[pair * 2];
        const lightR = this.dynamicStreetLights[pair * 2 + 1];
        if (lz < 500) {
          lightL.position.set(6.95, 5.05, lz);
          lightR.position.set(-6.95, 5.05, lz);
        } else {
          lightL.position.set(0, -50, 0);
          lightR.position.set(0, -50, 0);
        }
      }
    }
  }

  setAccentColor(hexColor) {
    const col = new THREE.Color(hexColor);
    for (const mat of this.garageAccentMaterials) {
      mat.color.copy(col);
      mat.emissive.copy(col);
    }
  }

  applyLightingMood(mood) {
    this.mood = mood;
    const u = this.skyUniforms;

    if (mood === 'golden') {
      u.uSunDir.value.set(0.55, 0.22, 0.80).normalize();
      u.uZenithColor.value.set('#1B4882');
      u.uHorizonColor.value.set('#EC9A62');
      u.uSunColor.value.set('#FFC078');
      u.uCloudLitColor.value.set('#FFE2BF');
      u.uCloudShadowColor.value.set('#626B88');
      u.uCloudDensity.value = 0.44;
      u.uNightFactor.value = 0.0;
    } else if (mood === 'day') {
      u.uSunDir.value.set(0.45, 0.68, 0.58).normalize();
      u.uZenithColor.value.set('#1D64CC');
      u.uHorizonColor.value.set('#B8DCFA');
      u.uSunColor.value.set('#FFF9EC');
      u.uCloudLitColor.value.set('#FFFFFF');
      u.uCloudShadowColor.value.set('#8FA4BF');
      u.uCloudDensity.value = 0.42;
      u.uNightFactor.value = 0.0;
    } else {
      u.uSunDir.value.set(-0.38, 0.62, 0.69).normalize();
      u.uZenithColor.value.set('#050812');
      // Realistic warm-indigo Parisian urban light-dome glow on the horizon
      u.uHorizonColor.value.set('#182138');
      u.uSunColor.value.set('#1E293B');
      u.uCloudLitColor.value.set('#232D46');
      u.uCloudShadowColor.value.set('#0A0E1A');
      u.uCloudDensity.value = 0.36;
      u.uNightFactor.value = 1.0;
    }

    const isNight = mood === 'night';
    const isGolden = mood === 'golden';

    for (const m of this.interiorRoomMats) {
      m.emissiveIntensity = isNight ? 2.2 : (isGolden ? 0.65 : 0.15);
    }
    if (this.archStoneMat) {
      // Architectural Champs-Élysées monument uplighting at night & golden hour!
      this.archStoneMat.emissiveIntensity = isNight ? 0.32 : (isGolden ? 0.12 : 0.02);
    }
    if (this.dynamicStreetLights) {
      const lampPower = isNight ? 58.0 : (isGolden ? 14.0 : 0.0);
      for (const pl of this.dynamicStreetLights) {
        pl.intensity = lampPower;
      }
    }
    this.streetLampBulbMat.emissiveIntensity = isNight ? 4.2 : (isGolden ? 1.5 : 0.25);
    this.garageInteriorLight.intensity = isNight ? 2.8 : 2.1;

    this.bakeEnvironmentProbe();
  }

  startDriving() {
    if (this.mode === 'CITY_CRUISE' || this.mode === 'EXITING_GARAGE') return;

    if (this.mode === 'ENTERING_GARAGE' && this.garageZ > 8.5) {
      this.garageGroup.visible = false;
      this.mode = 'CITY_CRUISE';
      if (this.callbacks.onModeChange) this.callbacks.onModeChange(this.mode);
      return;
    }

    this.garageGroup.visible = true;
    this.rearDoorOpen = 0;
    this.applySectionalDoorPose(this.rearDoorSystem, 0);
    this.exitTimer = 0;
    this.mode = 'EXITING_GARAGE';
    if (this.callbacks.onModeChange) this.callbacks.onModeChange(this.mode);
  }

  stopDriving() {
    if (this.mode === 'GARAGE_IDLE' || this.mode === 'ENTERING_GARAGE') return;

    if (this.mode === 'EXITING_GARAGE' && this.garageZ > -2.5) {
      this.speed = 0;
      this.garageZ = 0;
      this.frontDoorOpen = 0;
      this.applySectionalDoorPose(this.frontDoorSystem, 0);
      this.mode = 'GARAGE_IDLE';
      this.layoutCitySegments();
      if (this.callbacks.onModeChange) this.callbacks.onModeChange(this.mode);
      return;
    }

    const v0 = Math.max(this.speed, 9.2);
    this.entryStartDist = 21.0;
    this.entryDuration = (2 * this.entryStartDist) / v0;
    this.entryTimer = 0;

    this.garageGroup.visible = true;
    this.garageZ = this.entryStartDist;
    this.garageGroup.position.z = this.garageZ;

    this.rearDoorOpen = 1.0;
    this.frontDoorOpen = 0.0;
    this.applySectionalDoorPose(this.rearDoorSystem, 1.0);
    this.applySectionalDoorPose(this.frontDoorSystem, 0.0);

    this.mode = 'ENTERING_GARAGE';
    this.layoutCitySegments();
    if (this.callbacks.onModeChange) this.callbacks.onModeChange(this.mode);
  }

  updateVisibilityGuards(cameraPos) {
    if (this.garageGroup.visible && cameraPos) {
      this.leftWallProps.visible = cameraPos.x < 5.65;
      this.rightWallProps.visible = cameraPos.x > -5.65;
      this.ceilingGroup.visible = cameraPos.y < 5.0;
    }
  }

  update(dt, elapsed) {
    this.prevSpeed = this.speed;
    this.skyUniforms.uTime.value = elapsed;

    // Gentle foliage breeze
    const breeze = Math.sin(elapsed * 1.3) * 0.015;
    for (let i = 0; i < this.treeCrownMeshes.length; i++) {
      this.treeCrownMeshes[i].rotation.z = breeze * ((i % 2 === 0) ? 1 : -0.8);
    }

    const sunGain = this.mood === 'night' ? 0.08 : (this.mood === 'golden' ? 0.95 : 0.55);
    this.doorGodrayMat.opacity = this.frontDoorOpen * sunGain;

    if (this.mode === 'GARAGE_IDLE') {
      this.speed = 0;
      if (this.frontDoorOpen > 0.001) {
        this.frontDoorOpen = Math.max(0, this.frontDoorOpen - dt * 1.4);
        this.applySectionalDoorPose(this.frontDoorSystem, this.frontDoorOpen);
      }
      if (this.rearDoorOpen > 0.001) {
        this.rearDoorOpen = Math.max(0, this.rearDoorOpen - dt * 1.4);
        this.applySectionalDoorPose(this.rearDoorSystem, this.rearDoorOpen);
      }
    } else if (this.mode === 'EXITING_GARAGE') {
      this.exitTimer += dt;
      this.frontDoorOpen = clamp(this.exitTimer / 0.95, 0, 1);
      this.applySectionalDoorPose(
        this.frontDoorSystem,
        THREE.MathUtils.smoothstep(this.frontDoorOpen, 0, 1)
      );

      if (this.exitTimer > 0.52) {
        this.speed = THREE.MathUtils.lerp(this.speed, this.cruiseSpeed, 1 - Math.exp(-2.2 * dt));
        const stepDist = this.speed * dt;
        this.garageZ -= stepDist;
        this.garageGroup.position.z = this.garageZ;
        this.cityScrollOffset += stepDist;
        this.totalDistance += stepDist;
        this.layoutCitySegments();
      }

      if (this.garageZ < -46) {
        this.garageGroup.visible = false;
        this.mode = 'CITY_CRUISE';
        if (this.callbacks.onModeChange) this.callbacks.onModeChange(this.mode);
      }
    } else if (this.mode === 'CITY_CRUISE') {
      this.speed = THREE.MathUtils.lerp(this.speed, this.cruiseSpeed, 1 - Math.exp(-3.0 * dt));
      const stepDist = this.speed * dt;
      this.cityScrollOffset += stepDist;
      this.totalDistance += stepDist;
      this.layoutCitySegments();
    } else if (this.mode === 'ENTERING_GARAGE') {
      this.entryTimer += dt;
      const u = clamp(this.entryTimer / this.entryDuration, 0, 1);

      const prevZ = this.garageZ;
      const nextZ = this.entryStartDist * (1 - u) * (1 - u);
      const stepDist = Math.max(0, prevZ - nextZ);

      this.garageZ = nextZ;
      this.garageGroup.position.z = this.garageZ;
      this.speed = dt > 0.0001 ? stepDist / dt : 0;

      this.cityScrollOffset += stepDist;
      this.totalDistance += stepDist;
      this.layoutCitySegments();

      if (this.garageZ < 2.1) {
        this.rearDoorOpen = Math.max(0, this.rearDoorOpen - dt * 1.15);
        this.applySectionalDoorPose(
          this.rearDoorSystem,
          THREE.MathUtils.smoothstep(this.rearDoorOpen, 0, 1)
        );
      }

      if (u >= 1 && this.rearDoorOpen <= 0.01) {
        this.garageZ = 0;
        this.garageGroup.position.z = 0;
        this.speed = 0;
        this.rearDoorOpen = 0;
        this.applySectionalDoorPose(this.rearDoorSystem, 0);
        this.mode = 'GARAGE_IDLE';
        this.layoutCitySegments();
        if (this.callbacks.onModeChange) this.callbacks.onModeChange(this.mode);
      }
    }

    // Update live oncoming GLB traffic in the opposite lane (only visible outside garage!)
    this.trafficGroup.visible = this.mode === 'CITY_CRUISE';
    if (this.trafficGroup.visible) {
      const oncomingRelSpeed = this.speed + 9.5;
      for (const car of this.oncomingCars) {
        car.z -= oncomingRelSpeed * dt;
        if (car.z < -42) {
          car.z += 185;
        }
        car.root.position.z = car.z;
        for (const w of car.wheels) {
          w.rotation.x += (9.5 / 0.373) * dt;
        }
      }
    }

    this.acceleration = dt > 0.0001 ? (this.speed - this.prevSpeed) / dt : 0;
  }

  getSpeedKmh() {
    return Math.round(clamp((this.speed / this.cruiseSpeed) * 45, 0, 45));
  }

  isDrivingOrTransitioning() {
    return this.mode !== 'GARAGE_IDLE';
  }
}
