import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AmiMaterialController } from './materials.js?v=14';
import { AmiWorldEnvironment } from './environment.js?v=14';
import { AMI_PACKS, CHAPTERS, HOTSPOTS } from './data.js?v=16';
import { HeadlightFx } from './headlightFx.js?v=3';

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

// Per-Pixel Depth-Reconstructed World + Camera Velocity Motion Blur Shader (180° Cinema Shutter)
const VelocityMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uInvViewProj: { value: new THREE.Matrix4() },
    uPrevViewProj: { value: new THREE.Matrix4() },
    uDriveSpeed: { value: 0.0 },
    uShutterTime: { value: 0.026 },
    uCarX: { value: 0.0 },
    uCarZ: { value: 0.0 },
    uMaxBlur: { value: 0.032 },
    uTime: { value: 0.0 },
    uFocus: { value: 0.0 },
    uAspect: { value: 1.0 },
    uDim: { value: new THREE.Color(0.54, 0.58, 0.66) }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uInvViewProj;
    uniform mat4 uPrevViewProj;
    uniform float uDriveSpeed;
    uniform float uShutterTime;
    uniform float uCarX;
    uniform float uCarZ;
    uniform float uMaxBlur;
    uniform float uTime;
    uniform float uFocus;
    uniform float uAspect;
    uniform vec3 uDim;

    varying vec2 vUv;

    float ign(vec2 p) {
      vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
      return fract(magic.z * fract(dot(p, magic.xy)));
    }

    bool isInsideHeroCar(vec3 wp) {
      return abs(wp.x - uCarX) < 0.97 && wp.y > 0.055 && wp.y < 2.03 && abs(wp.z - uCarZ) < 1.67;
    }

    vec3 reconstructWorld(vec2 uv, float depth) {
      vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 w = uInvViewProj * clip;
      return w.xyz / max(abs(w.w), 1e-5);
    }

    // Mise en valeur « studio photo » : plus un point est loin de la voiture,
    // plus il est flou, sombre et froid. La voiture et le sol proche restent intacts.
    vec4 studioFocus(vec4 color, vec3 wp, float depth) {
      if (uFocus < 0.001) return color;

      float away = depth < 0.9997
        ? smoothstep(2.4, 7.8, distance(wp.xz, vec2(uCarX, uCarZ)))
        : 1.0;
      float f = away * uFocus;
      if (f < 0.001) return color;

      vec2 radius = vec2(1.0 / uAspect, 1.0) * 0.0055 * f;
      vec3 accum = color.rgb;
      float totalWeight = 1.0;
      float spin = ign(gl_FragCoord.xy) * 6.2831853;

      for (int i = 0; i < 16; i++) {
        // Disque de Vogel : échantillons répartis sans motif visible
        float rr = sqrt((float(i) + 0.5) / 16.0);
        float a = float(i) * 2.3999632 + spin;
        vec2 uv = clamp(vUv + vec2(cos(a), sin(a)) * rr * radius, vec2(0.001), vec2(0.999));
        float d = texture2D(tDepth, uv).r;
        // La carrosserie ne doit pas baver en halo sur le fond flouté
        float w = isInsideHeroCar(reconstructWorld(uv, d)) ? 0.03 : 1.0;
        accum += texture2D(tDiffuse, uv).rgb * w;
        totalWeight += w;
      }

      vec3 col = accum / totalWeight;
      col *= mix(vec3(1.0), uDim, f);
      return vec4(col, color.a);
    }

    void main() {
      vec4 baseColor = texture2D(tDiffuse, vUv);
      float centerDepth = texture2D(tDepth, vUv).r;

      vec3 worldPos = reconstructWorld(vUv, centerDepth);
      bool centerOnCar = isInsideHeroCar(worldPos);

      // Hero car & interior cockpit stay razor-sharp against road speed; environment streaks with full 3D velocity!
      vec3 prevWorld = worldPos;
      if (!centerOnCar && centerDepth < 0.9997) {
        prevWorld.z += uDriveSpeed * uShutterTime;
      }

      vec4 prevClip = uPrevViewProj * vec4(prevWorld, 1.0);
      if (prevClip.w <= 0.05) {
        gl_FragColor = studioFocus(baseColor, worldPos, centerDepth);
        return;
      }

      vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
      vec2 velocity = vUv - prevUv;

      // Attenuate camera-orbit blur slightly on the hero car so body details remain crisp
      if (centerOnCar) {
        velocity *= 0.22;
      }

      float velLen = length(velocity);
      if (velLen < 0.0006) {
        gl_FragColor = studioFocus(baseColor, worldPos, centerDepth);
        return;
      }
      if (velLen > uMaxBlur) {
        velocity *= (uMaxBlur / velLen);
      }

      // 12-tap jittered cinema shutter integration with silhouette anti-ghosting
      // Motif fixe à l'écran : un bruit animé fait grésiller l'image quand on roule
      float jitter = ign(gl_FragCoord.xy) - 0.5;
      vec3 accum = baseColor.rgb;
      float totalWeight = 1.0;

      const int SAMPLES = 12;
      for (int i = 0; i < SAMPLES; i++) {
        float t = ((float(i) + 0.5 + jitter * 0.85) / float(SAMPLES)) - 0.5;
        vec2 sampleUv = clamp(vUv + velocity * t, vec2(0.001), vec2(0.999));

        float w = 1.0;
        if (!centerOnCar) {
          float sDepth = texture2D(tDepth, sampleUv).r;
          vec3 sWorld = reconstructWorld(sampleUv, sDepth);
          // Prevent sharp foreground car pixels from smearing ghosts onto blurry asphalt!
          if (isInsideHeroCar(sWorld)) {
            w = 0.04;
          }
        }

        accum += texture2D(tDiffuse, sampleUv).rgb * w;
        totalWeight += w;
      }

      // En mouvement de caméra à l'atelier, on combine flou de mouvement et profondeur
      vec4 moved = vec4(accum / totalWeight, baseColor.a);
      vec4 focused = studioFocus(baseColor, worldPos, centerDepth);
      float away = centerDepth < 0.9997
        ? smoothstep(2.4, 7.8, distance(worldPos.xz, vec2(uCarX, uCarZ)))
        : 1.0;
      gl_FragColor = mix(moved, focused, away * uFocus);
    }
  `
};

// Subtle 35mm Optical Lens Vignette, Edge Dispersion & Micro Film Grain (operated in linear HDR before OutputPass)
const CinematicOpticsShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.58 },
    uGrain: { value: 0.012 },
    uContrast: { value: 1.14 },
    uMwGrade: { value: 0.0 },
    uFlash: { value: 0.0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uContrast;
    uniform float uMwGrade;
    uniform float uFlash;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // Subtle lateral chromatic dispersion (boosted during Most Wanted speed-ramp cuts!)
      float disp = 0.0045 + uMwGrade * 0.0065 + uFlash * 0.012;
      vec2 offset = centered * r2 * disp;
      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Authentic NFS Most Wanted (2005) warm golden-ochre bleach-bypass contrast grade during intro
      if (uMwGrade > 0.001) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 bleach = vec3(lum) * vec3(1.18, 0.96, 0.72);
        vec3 contrasted = pow(max(col, vec3(0.0)), vec3(1.12)) * vec3(1.10, 0.99, 0.86);
        vec3 mwCol = mix(contrasted, bleach, 0.34);
        col = mix(col, mwCol, uMwGrade);
      }

      // Optical lens cut flash (warm amber-white)
      if (uFlash > 0.001) {
        col += vec3(1.0, 0.89, 0.74) * uFlash;
      }

      // Contraste filmique autour du gris moyen et légère saturation : ombres denses, reflets francs
      col = 0.18 * pow(max(col, vec3(0.0)) / 0.18, vec3(uContrast));
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(luma), col, 1.08));

      // Vignette : centre intact, bords et surtout coins assombris
      float vig = 1.0 - (uVignette + uMwGrade * 0.10) * smoothstep(0.07, 0.50, r2);
      col *= vig;

      // Subtle organic film grain to eliminate digital banding
      float n = (rand(vUv + fract(uTime * 0.07)) - 0.5) * (uGrain + uMwGrade * 0.010);
      col = max(vec3(0.0), col + n);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

function createContactShadowTexture() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.filter = 'blur(26px)';
  ctx.fillStyle = 'rgba(4, 6, 10, 0.88)';
  ctx.beginPath();
  ctx.roundRect(128, 86, 256, 340, 82);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.filter = 'blur(46px)';
  ctx.fillStyle = 'rgba(6, 9, 15, 0.45)';
  ctx.beginPath();
  ctx.roundRect(96, 58, 320, 396, 110);
  ctx.fill();
  ctx.restore();

  const tireSpots = [
    [138, 134],
    [374, 134],
    [138, 378],
    [374, 378]
  ];
  ctx.save();
  ctx.filter = 'blur(9px)';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.94)';
  for (const [tx, ty] of tireSpots) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, 22, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createLightBeamTexture(colorTop, colorMid) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, colorTop);
  grad.addColorStop(0.35, colorMid);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(104, 0);
  ctx.lineTo(152, 0);
  ctx.lineTo(252, 512);
  ctx.lineTo(4, 512);
  ctx.closePath();
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-in';
  const rad = ctx.createRadialGradient(128, 90, 16, 128, 250, 260);
  rad.addColorStop(0, 'rgba(255,255,255,1)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorLabelSprite(text, subtext, accentHex = '#FF5E1A') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(13, 17, 26, 0.90)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 488, 120, 60);
  ctx.fill();

  ctx.lineWidth = 4;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 40px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 56);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(subtext, 256, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.18, 0.33, 1);
  return sprite;
}

export class AmiExperience {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.clock = new THREE.Clock();

    this.freeMode = false;
    this.cockpitMode = false;
    this.configuratorActive = false;
    this.lightingMood = 'golden'; // 'golden' | 'day' | 'night'
    this.scrollProgress = 0;
    this.scrollVelocity = 0;
    this.pointer = { x: 0, y: 0 };

    // First-Person Driver Cockpit Head-Look State
    this.cockpitLook = {
      yaw: -0.05,
      pitch: -0.15,
      targetYaw: -0.05,
      targetPitch: -0.15,
      dragging: false,
      lastX: 0,
      lastY: 0
    };
    this._cockpitEyeWorld = new THREE.Vector3();
    this._cockpitLookDir = new THREE.Vector3();
    this._cockpitTargetWorld = new THREE.Vector3();

    // Matrices for per-pixel 3D Velocity Motion Blur
    this._currViewProj = new THREE.Matrix4();
    this._invViewProj = new THREE.Matrix4();
    this._prevViewProj = new THREE.Matrix4();
    this._hasPrevMatrix = false;

    this.steerKeys = { left: false, right: false };
    this.uiSteerInput = 0;
    this.carLateralX = 0;
    this.carLateralVel = 0;
    this.carIntroZ = 0;
    this.chassisPitch = 0;
    this.chassisRoll = 0;
    this.chassisYaw = 0;

    // Need for Speed: Most Wanted Entrance Cinematic State
    this.intro = {
      active: false,
      time: 0,
      duration: 4.35,
      shotIndex: 0,
      flash: 0,
      mwGrade: 0,
      headlightBoost: 1.0,
      camRoll: 0,
      titleVisible: false,
      targetVec: new THREE.Vector3()
    };

    this.state = {
      doorsOpen: false,
      windowsOpen: false,
      lightsOn: true,
      rolling: false,
      steerAmount: -0.32,
      showBlueprint: false,
      wheelCaps: true,
      packId: AMI_PACKS[0].id
    };

    this.manualOverrides = {
      doors: false,
      windows: false,
      lights: false,
      blueprint: false
    };

    this.anim = {
      doors: 0,
      windows: 0,
      steer: -0.32,
      wheelSpin: 0,
      blueprintAlpha: 0,
      beamAlpha: 0.45,
      viewOffsetX: -0.14
    };

    // Lighting interpolation targets for silky transitions across Golden Hour / Day / Night
    this.lightTargets = {
      fogColor: new THREE.Color('#D5936B'),
      fogDensity: 0.0062,
      sunPos: new THREE.Vector3(11, 5.2, 16),
      sunColor: new THREE.Color('#FFB26B'),
      sunIntensity: 3.1,
      hemiSky: new THREE.Color('#6FA4E8'),
      hemiGround: new THREE.Color('#42352D'),
      hemiIntensity: 0.85,
      exposure: 1.02,
      bloomStrength: 0.30
    };

    this.camPosGoal = new THREE.Vector3(...CHAPTERS[0].camera.pos);
    this.camTargetGoal = new THREE.Vector3(...CHAPTERS[0].camera.target);
    this.camFovGoal = CHAPTERS[0].camera.fov;
    this.viewOffsetGoal = CHAPTERS[0].camera.viewOffsetX;
    this.presetAnimating = false;
    this.cinematicLock = false;

    this.rig = {
      tracks: {},
      baseQuats: {},
      wheelRollMeshes: [],
      wheelCapNodes: [],
      nodes: {}
    };

    this.blueprintMaterials = [];

    this.initRenderer();
    this.initSceneAndLights();
    this.initWorldAndOverlays();
    this.headlightFx = new HeadlightFx(this.scene, this.carMotionGroup, this.carGroundFollower);
    this.initControls();
    this.setLightingMood('golden');
    this.bindEvents();
  }

  initRenderer() {
    // Mode performance max : GPU dédié, pas de MSAA sur le canvas (le SMAA du composer
    // s'en charge), pas de stencil, pas de preserveDrawingBuffer (captureScreenshot
    // rend juste avant toDataURL, donc le buffer est encore valide).
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    this.maxPixelRatio = Math.min(window.devicePixelRatio, 2);
    this.minPixelRatio = Math.min(this.maxPixelRatio, 0.75);
    this.pixelRatio = this.maxPixelRatio;
    this.perfGovernor = { frames: 0, time: 0, goodWindows: 0 };
    const dpr = this.pixelRatio;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#D5936B', 0.0062);

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 240);
    this.camera.position.set(4.15, 1.72, 4.35);

    // Hardware-safe RGBA8 RenderTarget + Separate DepthTextures on both ping-pong buffers for Motion Blur!
    const rtW = Math.floor(this.width * dpr);
    const rtH = Math.floor(this.height * dpr);
    const makeDepthTex = () => {
      const dt = new THREE.DepthTexture(rtW, rtH);
      dt.type = THREE.UnsignedIntType;
      return dt;
    };

    const composerTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      depthTexture: makeDepthTex()
    });

    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    // Attach independent DepthTexture to renderTarget2 so readBuffer ALWAYS captures depth with zero FBO feedback loop!
    this.composer.renderTarget1.depthTexture = makeDepthTex();
    this.composer.renderTarget2.depthTexture = makeDepthTex();

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.motionBlurPass = new ShaderPass(VelocityMotionBlurShader);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.28,
      0.52,
      0.86
    );
    this.opticsPass = new ShaderPass(CinematicOpticsShader);
    this.outputPass = new OutputPass();
    this.smaaPass = new SMAAPass(rtW, rtH);

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.motionBlurPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.opticsPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.smaaPass);

    this.materialController = new AmiMaterialController(this.renderer);
  }

  initSceneAndLights() {
    this.hemiLight = new THREE.HemisphereLight(0x6fa4e8, 0x42352d, 0.85);
    this.hemiLight.position.set(0, 18, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffb26b, 3.1);
    this.keyLight.position.set(11, 5.2, 16);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 48;
    const d = 10.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.022;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    this.fillLight.position.set(-8.5, 5.5, -6.5);
    this.scene.add(this.fillLight);

    this.carMotionGroup = new THREE.Group();
    this.scene.add(this.carMotionGroup);

    this.carGroundFollower = new THREE.Group();
    this.scene.add(this.carGroundFollower);

    // Positioned low near dashboard/footwell so it illuminates the steering wheel WITHOUT
    // creating a fake specular white orb reflection on the overhead panoramic glass roof!
    this.cabinLight = new THREE.PointLight(0xdbeafe, 0.35, 1.42, 1.6);
    this.cabinLight.position.set(0.12, 0.86, 0.32);
    this.carMotionGroup.add(this.cabinLight);

    // High-Power Physically-Scaled Automotive LED Headlights (pure real 3D SpotLights, zero fake 2D decals!)
    this.headlightGroup = new THREE.Group();
    this.carGroundFollower.add(this.headlightGroup);

    const beamTexRed = createLightBeamTexture('rgba(255, 32, 18, 0.45)', 'rgba(255, 16, 12, 0.08)');

    // Dual Long-Range 5800K White LED Projector Beams (smooth feathered penumbra illuminating 55m ahead!)
    this.frontSpotLeft = new THREE.SpotLight(0xf2f7ff, 240, 68, 0.56, 0.88, 1.15);
    this.frontSpotLeft.position.set(0.60, 1.04, 1.62);
    this.frontSpotLeft.target.position.set(0.75, -0.15, 26.0);
    this.headlightGroup.add(this.frontSpotLeft, this.frontSpotLeft.target);

    this.frontSpotRight = new THREE.SpotLight(0xf2f7ff, 240, 68, 0.56, 0.88, 1.15);
    this.frontSpotRight.position.set(-0.60, 1.04, 1.62);
    this.frontSpotRight.target.position.set(-0.75, -0.15, 26.0);
    this.headlightGroup.add(this.frontSpotRight, this.frontSpotRight.target);

    // Wide Low-Beam Foreground Flood (smoothly lights up asphalt, crosswalks & curbs 2m..34m ahead!)
    this.frontWideFlood = new THREE.SpotLight(0xeef5ff, 165, 38, 1.12, 0.92, 1.18);
    this.frontWideFlood.position.set(0.0, 0.98, 1.64);
    this.frontWideFlood.target.position.set(0.0, -0.2, 12.0);
    this.headlightGroup.add(this.frontWideFlood, this.frontWideFlood.target);

    this.rearGlowLight = new THREE.PointLight(0xff1e12, 14.0, 6.5, 1.45);
    this.rearGlowLight.position.set(0, 0.85, -1.82);
    this.headlightGroup.add(this.rearGlowLight);

    this.rearBeamMat = new THREE.MeshBasicMaterial({
      map: beamTexRed,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const rearBeamGeo = new THREE.PlaneGeometry(1.18, 2.0);
    for (const sx of [-0.58, 0.58]) {
      const m = new THREE.Mesh(rearBeamGeo, this.rearBeamMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.PI;
      m.position.set(sx, 0.008, -2.5);
      m.renderOrder = 2;
      this.headlightGroup.add(m);
    }
  }

  initWorldAndOverlays() {
    this.worldEnv = new AmiWorldEnvironment(this.scene, this.renderer, {
      onModeChange: (envMode) => this.handleEnvironmentModeChange(envMode)
    });

    // Grounded chassis contact shadow (always renders above epoxy/asphalt floor)
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.45, 4.95);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, this.contactShadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.005;
    shadowPlane.renderOrder = 1;
    this.carGroundFollower.add(shadowPlane);

    // Interactive 3D Turning Radius & Dimensions Blueprint Overlay
    this.blueprintGroup = new THREE.Group();
    this.blueprintGroup.position.y = 0.011;
    this.blueprintGroup.visible = false;
    this.scene.add(this.blueprintGroup);

    const outerRadius = 2.68;
    const ringGeo = new THREE.RingGeometry(outerRadius - 0.025, outerRadius, 128);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff5e1a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.renderOrder = 2;
    this.blueprintGroup.add(ringMesh);
    this.blueprintMaterials.push({ mat: ringMat, baseOpacity: 0.85, tintable: true });

    this.turningTicksGroup = new THREE.Group();
    this.blueprintGroup.add(this.turningTicksGroup);
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0xff5e1a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.blueprintMaterials.push({ mat: tickMat, baseOpacity: 0.55, tintable: true });

    const tickGeo = new THREE.PlaneGeometry(0.022, 0.14);
    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.rotation.x = -Math.PI / 2;
      tick.rotation.z = -angle;
      tick.renderOrder = 2;
      tick.position.set(
        Math.sin(angle) * (outerRadius - 0.11),
        0.001,
        Math.cos(angle) * (outerRadius - 0.11)
      );
      this.turningTicksGroup.add(tick);
    }

    const hw = 0.94;
    const hl = 1.62;
    const boxPts = [
      new THREE.Vector3(-hw, 0.005, -hl),
      new THREE.Vector3(hw, 0.005, -hl),
      new THREE.Vector3(hw, 0.005, hl),
      new THREE.Vector3(-hw, 0.005, hl),
      new THREE.Vector3(-hw, 0.005, -hl)
    ];
    const boxLineGeo = new THREE.BufferGeometry().setFromPoints(boxPts);
    const boxLineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0
    });
    this.blueprintGroup.add(new THREE.Line(boxLineGeo, boxLineMat));
    this.blueprintMaterials.push({ mat: boxLineMat, baseOpacity: 0.85, tintable: false });

    const lblTurn = createFloorLabelSprite('Ø 7,20 m', 'DIAMÈTRE DE BRAQUAGE', '#FF5E1A');
    lblTurn.position.set(0, 0.22, outerRadius + 0.12);
    this.blueprintGroup.add(lblTurn);
    this.blueprintMaterials.push({ mat: lblTurn.material, baseOpacity: 0.96, tintable: false });

    const lblLen = createFloorLabelSprite('2,41 m', 'LONGUEUR ULTRA-COMPACTE', '#38BDF8');
    lblLen.position.set(-1.38, 0.20, 0);
    this.blueprintGroup.add(lblLen);
    this.blueprintMaterials.push({ mat: lblLen.material, baseOpacity: 0.95, tintable: false });

    const lblWidth = createFloorLabelSprite('1,39 m', 'LARGEUR HORS RÉTROVISEURS', '#38BDF8');
    lblWidth.position.set(0, 0.20, -1.94);
    this.blueprintGroup.add(lblWidth);
    this.blueprintMaterials.push({ mat: lblWidth.material, baseOpacity: 0.95, tintable: false });
  }

  initControls() {
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.05;
    this.controls.maxDistance = 7.4;
    this.controls.minPolarAngle = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.target.copy(this.camTargetGoal);
    this.controls.enabled = false;

    this.controls.addEventListener('start', () => {
      if (!this.cinematicLock) {
        this.presetAnimating = false;
      }
    });
  }

  /**
   * Sets one of 3 photorealistic lighting moods:
   *  - 'golden' : GTA VI Golden Hour (low warm sun, orange horizon mist, long dramatic shadows)
   *  - 'day'    : Crisp Daylight Sun
   *  - 'night'  : Wet Neon Urban Midnight
   */
  setLightingMood(mood) {
    this.lightingMood = mood;
    const isNight = mood === 'night';

    if (mood === 'golden') {
      this.lightTargets.fogColor.set('#D2926B');
      this.lightTargets.fogDensity = 0.0058;
      this.lightTargets.sunPos.set(11.5, 4.8, 16.5);
      this.lightTargets.sunColor.set('#FFB067');
      this.lightTargets.sunIntensity = 3.25;
      this.lightTargets.hemiSky.set('#6BA2E6');
      this.lightTargets.hemiGround.set('#44342B');
      this.lightTargets.hemiIntensity = 0.82;
      this.lightTargets.exposure = 1.02;
      this.lightTargets.bloomStrength = 0.30;
    } else if (mood === 'day') {
      this.lightTargets.fogColor.set('#C4DDF5');
      this.lightTargets.fogDensity = 0.0042;
      this.lightTargets.sunPos.set(9.0, 14.5, 11.5);
      this.lightTargets.sunColor.set('#FFF8EB');
      this.lightTargets.sunIntensity = 3.05;
      this.lightTargets.hemiSky.set('#8EC5FC');
      this.lightTargets.hemiGround.set('#5A6575');
      this.lightTargets.hemiIntensity = 0.98;
      this.lightTargets.exposure = 0.98;
      this.lightTargets.bloomStrength = 0.22;
    } else {
      this.lightTargets.fogColor.set('#121B30');
      this.lightTargets.fogDensity = 0.0052;
      this.lightTargets.sunPos.set(-8.0, 12.5, -10.0);
      this.lightTargets.sunColor.set('#6488C4');
      this.lightTargets.sunIntensity = 0.68;
      this.lightTargets.hemiSky.set('#283A5E');
      this.lightTargets.hemiGround.set('#121724');
      this.lightTargets.hemiIntensity = 0.66;
      this.lightTargets.exposure = 1.14;
      this.lightTargets.bloomStrength = 0.42;

      if (!this.state.lightsOn) {
        this.state.lightsOn = true;
      }
    }

    this.worldEnv.applyLightingMood(mood);
    this.materialController.setStudioAmbiance(isNight);
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  handleEnvironmentModeChange(envMode) {
    // If driver is sitting in First-Person Cockpit View, keep them behind the wheel across transitions!
    if (this.cockpitMode) {
      this.cinematicLock = false;
      this.controls.enabled = false;
      this.viewOffsetGoal = 0;
      this.camFovGoal = 64;
      if (envMode === 'GARAGE_IDLE') {
        this.state.rolling = false;
        if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
      }
      if (this.callbacks.onDriveModeUpdate) {
        this.callbacks.onDriveModeUpdate(envMode, this.worldEnv.getSpeedKmh());
      }
      return;
    }

    if (envMode === 'EXITING_GARAGE') {
      this.cinematicLock = true;
      this.controls.enabled = false;
      this.viewOffsetGoal = 0;
      this.camPosGoal.set(-1.82, 1.46, -4.18);
      this.camTargetGoal.set(0.0, 1.08, 2.6);
      this.camFovGoal = 41;
    } else if (envMode === 'CITY_CRUISE') {
      this.cinematicLock = false;
      this.controls.enabled = true;
      this.viewOffsetGoal = 0;
      // Default to GTA-style dynamic chase angle showing Ami, wet boulevard, palms & Golden Hour sky!
      this.flyToCamera({ pos: [1.85, 1.34, -4.85], target: [0.0, 1.16, 3.2], fov: 46 });
    } else if (envMode === 'ENTERING_GARAGE') {
      this.cinematicLock = true;
      this.controls.enabled = false;
      this.viewOffsetGoal = 0;
      this.camPosGoal.set(1.90, 1.50, -4.28);
      this.camTargetGoal.set(0.0, 1.05, 2.4);
      this.camFovGoal = 41;
    } else if (envMode === 'GARAGE_IDLE') {
      this.cinematicLock = false;
      this.state.rolling = false;
      this.controls.enabled = this.freeMode || this.configuratorActive;
      if (this.freeMode) {
        this.flyToCamera({ pos: [3.45, 1.58, 3.55], target: [0.0, 0.94, 0.0], fov: 37 });
      } else {
        this.applyScrollState(this.scrollProgress, false);
      }
      if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
    }

    if (this.callbacks.onDriveModeUpdate) {
      this.callbacks.onDriveModeUpdate(envMode, this.worldEnv.getSpeedKmh());
    }
  }

  async loadModel(url = './models/citroen-ami.glb') {
    const loader = new GLTFLoader();

    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          this.model = gltf.scene;
          this.materialController.setupFromModel(this.model);

          this.model.updateMatrixWorld(true);
          const carBox = new THREE.Box3();
          this.model.traverse((node) => {
            if (node.isMesh && node.visible && !node.name.includes('Box001')) {
              carBox.expandByObject(node);
            }
          });
          const center = carBox.getCenter(new THREE.Vector3());
          this.model.position.x -= center.x;
          this.model.position.z -= center.z;
          this.model.position.y -= carBox.min.y;

          this.carMotionGroup.add(this.model);
          this.extractRigAndAnimations(gltf);

          // Populate boulevard parking bays & oncoming traffic with real 30k-vertex GLB vehicles!
          this.worldEnv.populateVehiclesFromAmiGlb(this.model);

          this.setPack(AMI_PACKS[0].id);

          if (this.callbacks.onLoaded) this.callbacks.onLoaded();
          resolve(gltf);
        },
        (evt) => {
          if (evt.total && this.callbacks.onProgress) {
            this.callbacks.onProgress(Math.min(1, evt.loaded / evt.total));
          }
        },
        (err) => {
          if (this.callbacks.onError) this.callbacks.onError(err);
          reject(err);
        }
      );
    });
  }

  extractRigAndAnimations(gltf) {
    const targetNames = [
      'LF_DOOR',
      'RF_DOOR',
      'LF_WINDOW_DOOR',
      'RF_WINDOW_DOOR',
      'LF_WHEEL',
      'RF_WHEEL',
      'LR_WHEEL',
      'RR_WHEEL',
      'Volante'
    ];

    for (const name of targetNames) {
      const obj = this.model.getObjectByName(name);
      if (obj) {
        this.rig.nodes[name] = obj;
        this.rig.baseQuats[name] = obj.quaternion.clone();
      }
    }

    const rollMeshNames = [
      'LF_WHEEL_Ami_Wheels_0',
      'RF_WHEEL_Ami_Wheels_0',
      'LR_WHEEL_Ami_Wheels_0',
      'RR_WHEEL_Ami_Wheels_0'
    ];
    for (const name of rollMeshNames) {
      const m = this.model.getObjectByName(name);
      if (m) this.rig.wheelRollMeshes.push(m);
    }

    const capNames = ['LF_WHEEL_CAP', 'RF_WHEEL_CAP', 'LR_WHEEL_CAP', 'RR_WHEEL_CAP'];
    for (const name of capNames) {
      const cap = this.model.getObjectByName(name);
      if (cap) {
        this.rig.wheelCapNodes.push(cap);
        this.rig.wheelRollMeshes.push(cap);
      }
    }

    if (gltf.animations && gltf.animations.length > 0) {
      const clip = gltf.animations[0];
      for (const track of clip.tracks) {
        if (!track.name.endsWith('.quaternion')) continue;
        const nodePart = track.name.slice(0, track.name.lastIndexOf('.'));
        for (const tName of targetNames) {
          if (nodePart === tName || nodePart.endsWith(tName)) {
            this.rig.tracks[tName] = {
              interpolant: track.createInterpolant(),
              tMin: track.times[0],
              tMax: track.times[track.times.length - 1]
            };
          }
        }
      }
    }
  }

  evaluateTrackQuat(nodeName, normalizedProgress, outQuat) {
    const tr = this.rig.tracks[nodeName];
    if (!tr) return false;
    const t = THREE.MathUtils.lerp(tr.tMin, tr.tMax, THREE.MathUtils.clamp(normalizedProgress, 0, 1));
    const arr = tr.interpolant.evaluate(t);
    outQuat.set(arr[0], arr[1], arr[2], arr[3]).normalize();
    return true;
  }

  setExternalSteerInput(val) {
    this.uiSteerInput = THREE.MathUtils.clamp(val, -1, 1);
  }

  updateArticulatedRigAndPhysics(dt) {
    if (!this.model) return;

    const envMode = this.worldEnv.mode;
    const speed = this.worldEnv.speed;

    let steerCmd = 0;
    if (envMode === 'CITY_CRUISE') {
      const keySteer = (this.steerKeys.left ? 1 : 0) - (this.steerKeys.right ? 1 : 0);
      const rawInput = Math.abs(keySteer) > 0 ? keySteer : -this.uiSteerInput;
      if (Math.abs(rawInput) > 0.05) {
        // Ralentit progressivement à l'approche du bord de voie, sans rebond ni saccade
        const room = THREE.MathUtils.clamp((1.65 - Math.sign(rawInput) * this.carLateralX) / 0.7, 0, 1);
        this.carLateralVel = damp(this.carLateralVel, rawInput * 2.8 * room, 6.0, dt);
        steerCmd = rawInput * 0.78;
      } else {
        const gentleWave = Math.sin(this.clock.elapsedTime * 0.65) * 0.07;
        this.carLateralVel = damp(this.carLateralVel, gentleWave, 4.0, dt);
        steerCmd = gentleWave * 1.4;
      }
      this.carLateralX = THREE.MathUtils.clamp(this.carLateralX + this.carLateralVel * dt, -1.65, 1.65);
    } else if (envMode === 'EXITING_GARAGE') {
      this.carLateralX = damp(this.carLateralX, 0, 5.0, dt);
      this.carLateralVel = 0;
      steerCmd = 0;
    } else if (envMode === 'ENTERING_GARAGE') {
      const prevX = this.carLateralX;
      this.carLateralX = damp(this.carLateralX, 0, 3.8, dt);
      const dx = (this.carLateralX - prevX) / Math.max(dt, 0.001);
      steerCmd = THREE.MathUtils.clamp(dx * 0.45, -0.6, 0.6);
      this.carLateralVel = dx;
    } else {
      this.carLateralX = damp(this.carLateralX, 0, 6.0, dt);
      this.carLateralVel = 0;
      steerCmd = this.state.steerAmount;
    }

    const targetPitch = THREE.MathUtils.clamp(-this.worldEnv.acceleration * 0.0038, -0.024, 0.028);
    const targetRoll = THREE.MathUtils.clamp(steerCmd * (speed / 12.0) * 0.026, -0.03, 0.03);
    const targetYaw = envMode !== 'GARAGE_IDLE'
      ? THREE.MathUtils.clamp(this.carLateralVel * 0.042, -0.11, 0.11)
      : 0;

    this.chassisPitch = damp(this.chassisPitch, targetPitch, 7.5, dt);
    this.chassisRoll = damp(this.chassisRoll, targetRoll, 6.5, dt);
    this.chassisYaw = damp(this.chassisYaw, targetYaw, 6.5, dt);

    // Débattement de suspension lent et irrégulier (env. 1 à 2 Hz à 45 km/h), jamais une vibration
    const dist = this.worldEnv.totalDistance;
    const roadRipple = speed > 0.2
      ? (Math.sin(dist * 0.47) * 0.0022 + Math.sin(dist * 0.91 + 1.7) * 0.0009) * Math.min(1, speed / 8)
      : 0;

    // Need for Speed: Most Wanted Entrance Car Physics Override
    let introWheelSpinVel = 0;
    if (this.intro.active) {
      const t = this.intro.time;
      const prevZ = this.carIntroZ;

      if (t < 1.45) {
        // Shot 1: High-speed charge from outside open rear shutter (Z = -9.4m -> -2.4m)
        const u = t / 1.45;
        const ease = 1 - Math.pow(1 - u, 1.35);
        this.carIntroZ = THREE.MathUtils.lerp(-9.4, -2.4, ease);
        this.carLateralX = Math.sin(u * Math.PI) * 0.08;
        this.chassisPitch = -0.014;
        this.chassisYaw = -0.025 * (1 - u);
        this.chassisRoll = 0.012 * Math.sin(u * Math.PI);
        steerCmd = 0.14 * (1 - u);
      } else if (t < 2.85) {
        // Shot 2: Bullet-time speed-ramp hard brake & aggressive wheel lock (Z = -2.4m -> 0.0m)
        const rawU = (t - 1.45) / 1.40;
        // Bullet-time slow-mo for first 38% of shot, then whip-deceleration to Z = 0
        const warpedU = rawU < 0.38
          ? (rawU / 0.38) * 0.18
          : 0.18 + (1 - Math.pow(1 - (rawU - 0.38) / 0.62, 2.4)) * 0.82;

        this.carIntroZ = THREE.MathUtils.lerp(-2.4, 0.0, warpedU);
        this.carLateralX = THREE.MathUtils.lerp(0.06, 0.0, warpedU);
        // Dramatic brake nose-dive peaking mid-stop!
        const diveEnv = Math.sin(Math.min(1, rawU * 1.12) * Math.PI);
        this.chassisPitch = 0.052 * diveEnv;
        this.chassisYaw = 0.068 * Math.sin(rawU * Math.PI);
        this.chassisRoll = -0.024 * diveEnv;
        steerCmd = THREE.MathUtils.lerp(0.10, -0.62, Math.min(1, rawU * 1.35));
      } else {
        // Shot 3: Planted at Z = 0.0m with damped harmonic suspension rebound & settle
        const settleT = t - 2.85;
        this.carIntroZ = 0;
        this.carLateralX = 0;
        this.chassisPitch = Math.exp(-5.6 * settleT) * Math.cos(settleT * 11.5) * 0.026;
        this.chassisYaw = damp(this.chassisYaw, 0, 8.0, dt);
        this.chassisRoll = Math.exp(-6.0 * settleT) * Math.sin(settleT * 10.0) * -0.012;
        steerCmd = THREE.MathUtils.lerp(-0.62, CHAPTERS[0].carState.steerAmount, Math.min(1, settleT / 0.95));
      }

      const instCarVel = dt > 0.0001 ? Math.max(0, (this.carIntroZ - prevZ) / dt) : 0;
      introWheelSpinVel = instCarVel / 0.373;

      // Motorize rear garage shutter: wide open during charge-in, slams shut right behind Ami!
      if (t < 1.25) {
        this.worldEnv.rearDoorOpen = 1.0;
      } else {
        this.worldEnv.rearDoorOpen = Math.max(0, 1.0 - (t - 1.25) / 1.15);
      }
      this.worldEnv.applySectionalDoorPose(
        this.worldEnv.rearDoorSystem,
        THREE.MathUtils.smoothstep(this.worldEnv.rearDoorOpen, 0, 1)
      );
    } else {
      this.carIntroZ = 0;
    }

    this.carMotionGroup.position.set(this.carLateralX, roadRipple, this.carIntroZ);
    this.carMotionGroup.rotation.set(this.chassisPitch, this.chassisYaw, this.chassisRoll);

    this.carGroundFollower.position.set(this.carLateralX, 0, this.carIntroZ);
    this.carGroundFollower.rotation.y = this.chassisYaw;

    const targetDoors = this.state.doorsOpen ? 1 : 0;
    const targetWindows = this.state.windowsOpen ? 1 : 0;

    this.anim.doors = damp(this.anim.doors, targetDoors, 5.2, dt);
    this.anim.windows = damp(this.anim.windows, targetWindows, 6.5, dt);
    this.anim.steer = damp(this.anim.steer, steerCmd, 5.8, dt);

    const tmpQ = new THREE.Quaternion();
    const invBaseQ = new THREE.Quaternion();
    const deltaQ = new THREE.Quaternion();

    for (const doorName of ['LF_DOOR', 'RF_DOOR']) {
      const node = this.rig.nodes[doorName];
      if (node && this.evaluateTrackQuat(doorName, this.anim.doors, tmpQ)) {
        node.quaternion.copy(tmpQ);
      }
    }

    for (const winName of ['LF_WINDOW_DOOR', 'RF_WINDOW_DOOR']) {
      const node = this.rig.nodes[winName];
      if (node && this.evaluateTrackQuat(winName, this.anim.windows, tmpQ)) {
        node.quaternion.copy(tmpQ);
      }
    }

    const steerClamped = THREE.MathUtils.clamp(this.anim.steer, -1, 1);
    const wheelSteerAxis = new THREE.Vector3(0, 0, 1);
    const volanteSteerAxis = new THREE.Vector3(1, 0, 0);

    // Front wheels: +steerClamped (> 0 = Left / +X) rotates around local +Z toward +X (Left)
    deltaQ.setFromAxisAngle(wheelSteerAxis, steerClamped * 0.56);
    for (const wheelNodeName of ['LF_WHEEL', 'RF_WHEEL']) {
      const node = this.rig.nodes[wheelNodeName];
      const baseQ = this.rig.baseQuats[wheelNodeName];
      if (node && baseQ) {
        node.quaternion.copy(baseQ).multiply(deltaQ);
      }
    }

    // Steering wheel (Volante): local +X points into the dashboard (+Z/-Y), so -steerClamped
    // rotates counter-clockwise (top of wheel moves Left / +X) when turning Left, and clockwise when turning Right,
    // with a realistic ±43° lane-change amplitude that keeps the 3D speedometer unobstructed.
    const volanteNode = this.rig.nodes.Volante;
    const volanteBaseQ = this.rig.baseQuats.Volante;
    if (volanteNode && volanteBaseQ) {
      deltaQ.setFromAxisAngle(volanteSteerAxis, -steerClamped * 0.96);
      volanteNode.quaternion.copy(volanteBaseQ).multiply(deltaQ);
    }

    const wheelRadius = 0.373;
    const physicalAngularVel = speed / wheelRadius;
    const scrollNudge = envMode === 'GARAGE_IDLE' ? this.scrollVelocity * 1.6 : 0;
    this.scrollVelocity = damp(this.scrollVelocity, 0, 8, dt);

    const totalSpinRate = physicalAngularVel + scrollNudge + introWheelSpinVel;
    if (Math.abs(totalSpinRate) > 0.0005) {
      this.anim.wheelSpin += totalSpinRate * dt;
      for (const mesh of this.rig.wheelRollMeshes) {
        mesh.rotation.x = this.anim.wheelSpin;
      }
    }
  }

  setPack(packId) {
    const pack = AMI_PACKS.find((p) => p.id === packId) || AMI_PACKS[0];
    this.state.packId = pack.id;
    this.materialController.applyPack(pack);
    this.setWheelCaps(pack.wheelCaps);
    this.worldEnv.setAccentColor(pack.uiAccent);

    const accentColor = new THREE.Color(pack.uiAccent);
    for (const item of this.blueprintMaterials) {
      if (item.tintable) {
        item.mat.color.copy(accentColor);
      }
    }

    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state }, pack);
  }

  setWheelCaps(enabled) {
    this.state.wheelCaps = enabled;
    for (const cap of this.rig.wheelCapNodes) {
      cap.visible = enabled;
    }
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  toggleDoors(forceValue) {
    this.manualOverrides.doors = true;
    this.state.doorsOpen = typeof forceValue === 'boolean' ? forceValue : !this.state.doorsOpen;
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  toggleWindows(forceValue) {
    this.manualOverrides.windows = true;
    this.state.windowsOpen = typeof forceValue === 'boolean' ? forceValue : !this.state.windowsOpen;
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  toggleLights(forceValue) {
    this.manualOverrides.lights = true;
    this.state.lightsOn = typeof forceValue === 'boolean' ? forceValue : !this.state.lightsOn;
    this.materialController.updateLightsEmissive(this.state.lightsOn, this.lightingMood === 'night');
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  toggleRolling(forceValue) {
    const shouldDrive = typeof forceValue === 'boolean' ? forceValue : !this.state.rolling;
    this.state.rolling = shouldDrive;

    if (shouldDrive) {
      this.state.doorsOpen = false;
      this.state.windowsOpen = false;
      this.state.showBlueprint = false;
      if (!this.state.lightsOn) {
        this.state.lightsOn = true;
        this.materialController.updateLightsEmissive(true, this.lightingMood === 'night');
      }
      this.worldEnv.startDriving();
    } else {
      this.worldEnv.stopDriving();
    }

    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  toggleBlueprint(forceValue) {
    if (this.worldEnv.isDrivingOrTransitioning()) return;
    this.manualOverrides.blueprint = true;
    this.state.showBlueprint = typeof forceValue === 'boolean' ? forceValue : !this.state.showBlueprint;
    if (this.callbacks.onStateChange) this.callbacks.onStateChange({ ...this.state });
  }

  setCockpitMode(enabled) {
    this.cockpitMode = enabled;
    this.materialController.setCockpitGlassMode(enabled);

    if (enabled) {
      this.presetAnimating = false;
      this.cinematicLock = false;
      this.controls.enabled = false;
      this.viewOffsetGoal = 0;
      this.camFovGoal = 64;
      this.camera.near = 0.035;
      this.camera.updateProjectionMatrix();
      this.resetCockpitLook();
    } else {
      this.camera.near = 0.1;
      this.camera.updateProjectionMatrix();
      const driving = this.worldEnv.isDrivingOrTransitioning();
      if (driving) {
        this.controls.enabled = this.worldEnv.mode === 'CITY_CRUISE';
        this.flyToCamera({ pos: [1.85, 1.34, -4.85], target: [0.0, 1.16, 3.2], fov: 46 });
      } else if (this.freeMode) {
        this.controls.enabled = true;
        this.flyToCamera({ pos: [3.45, 1.58, 3.55], target: [0.0, 0.94, 0.0], fov: 37 });
      } else {
        this.controls.enabled = this.configuratorActive;
        this.applyScrollState(this.scrollProgress, false);
      }
    }

    if (this.callbacks.onCockpitChange) {
      this.callbacks.onCockpitChange(this.cockpitMode);
    }
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange({ ...this.state });
    }
  }

  resetCockpitLook() {
    this.cockpitLook.targetYaw = -0.05;
    this.cockpitLook.targetPitch = -0.15;
  }

  setCockpitGaze(yaw, pitch, fov = 64) {
    if (!this.cockpitMode) {
      this.setCockpitMode(true);
    }
    this.cockpitLook.targetYaw = yaw;
    this.cockpitLook.targetPitch = pitch;
    this.camFovGoal = fov;
  }

  setFreeMode(enabled) {
    if (this.cockpitMode && !enabled) {
      this.setCockpitMode(false);
    }
    this.freeMode = enabled;
    if (!this.worldEnv.isDrivingOrTransitioning() && !this.cockpitMode) {
      this.controls.enabled = enabled || this.configuratorActive;
      if (enabled) {
        this.viewOffsetGoal = 0;
        this.flyToCamera({ pos: [3.45, 1.58, 3.55], target: [0.0, 0.94, 0.0], fov: 37 });
      } else {
        this.presetAnimating = false;
        this.applyScrollState(this.scrollProgress, true);
      }
    }
  }

  flyToCamera(camSpec) {
    if (this.cockpitMode) {
      this.setCockpitMode(false);
    }
    this.camPosGoal.set(...camSpec.pos);
    this.camTargetGoal.set(...camSpec.target);
    this.camFovGoal = camSpec.fov || 37;
    this.viewOffsetGoal = 0;
    this.presetAnimating = true;
  }

  setScrollProgress(progress, delta = 0) {
    this.scrollProgress = THREE.MathUtils.clamp(progress, 0, CHAPTERS.length - 1);
    this.scrollVelocity = THREE.MathUtils.clamp(delta * 16, -3.5, 3.5);
    if (!this.freeMode && !this.worldEnv.isDrivingOrTransitioning()) {
      this.applyScrollState(this.scrollProgress, false);
    }
  }

  applyScrollState(progress, resetManual = false) {
    const maxIdx = CHAPTERS.length - 1;
    const idxA = Math.min(maxIdx, Math.floor(progress));
    const idxB = Math.min(maxIdx, idxA + 1);
    const t = THREE.MathUtils.smoothstep(progress - idxA, 0, 1);

    const chA = CHAPTERS[idxA];
    const chB = CHAPTERS[idxB];
    const nearest = t < 0.5 ? chA : chB;

    if (resetManual) {
      this.manualOverrides = {
        doors: false,
        windows: false,
        lights: false,
        blueprint: false
      };
    }

    const inConfigurator = progress > maxIdx - 0.38;
    if (inConfigurator !== this.configuratorActive) {
      this.configuratorActive = inConfigurator;
      if (!this.worldEnv.isDrivingOrTransitioning()) {
        this.controls.enabled = this.freeMode || inConfigurator;
        if (inConfigurator) {
          this.camPosGoal.set(...chB.camera.pos);
          this.camTargetGoal.set(...chB.camera.target);
          this.camFovGoal = chB.camera.fov;
          this.viewOffsetGoal = 0;
          this.presetAnimating = true;
        }
      }
    }

    if (!this.configuratorActive && !this.worldEnv.isDrivingOrTransitioning()) {
      this.camPosGoal.set(
        THREE.MathUtils.lerp(chA.camera.pos[0], chB.camera.pos[0], t),
        THREE.MathUtils.lerp(chA.camera.pos[1], chB.camera.pos[1], t),
        THREE.MathUtils.lerp(chA.camera.pos[2], chB.camera.pos[2], t)
      );
      this.camTargetGoal.set(
        THREE.MathUtils.lerp(chA.camera.target[0], chB.camera.target[0], t),
        THREE.MathUtils.lerp(chA.camera.target[1], chB.camera.target[1], t),
        THREE.MathUtils.lerp(chA.camera.target[2], chB.camera.target[2], t)
      );
      this.camFovGoal = THREE.MathUtils.lerp(chA.camera.fov, chB.camera.fov, t);
      this.viewOffsetGoal = this.width >= 1024
        ? THREE.MathUtils.lerp(chA.camera.viewOffsetX, chB.camera.viewOffsetX, t)
        : 0;
    }

    let stateChanged = false;
    if (!this.manualOverrides.doors && this.state.doorsOpen !== nearest.carState.doorsOpen) {
      this.state.doorsOpen = nearest.carState.doorsOpen;
      stateChanged = true;
    }
    if (!this.manualOverrides.windows && this.state.windowsOpen !== nearest.carState.windowsOpen) {
      this.state.windowsOpen = nearest.carState.windowsOpen;
      stateChanged = true;
    }
    if (!this.manualOverrides.blueprint && this.state.showBlueprint !== nearest.carState.showBlueprint) {
      this.state.showBlueprint = nearest.carState.showBlueprint;
      stateChanged = true;
    }
    this.state.steerAmount = THREE.MathUtils.lerp(chA.carState.steerAmount, chB.carState.steerAmount, t);

    if (stateChanged && this.callbacks.onStateChange) {
      this.callbacks.onStateChange({ ...this.state });
    }
  }

  captureScreenshot() {
    this.worldEnv.renderPlanarReflection(this.renderer, this.scene, this.camera);
    this.composer.render();
    return this.canvas.toDataURL('image/png');
  }

  updateAtmosphereAndOverlays(dt, elapsed) {
    const lt = this.lightTargets;

    this.scene.fog.color.lerp(lt.fogColor, 1 - Math.exp(-4.0 * dt));
    this.scene.fog.density = damp(this.scene.fog.density, lt.fogDensity, 4.0, dt);

    this.keyLight.position.lerp(lt.sunPos, 1 - Math.exp(-3.5 * dt));
    this.keyLight.color.lerp(lt.sunColor, 1 - Math.exp(-4.0 * dt));
    this.keyLight.intensity = damp(this.keyLight.intensity, lt.sunIntensity, 4.0, dt);

    this.hemiLight.color.lerp(lt.hemiSky, 1 - Math.exp(-4.0 * dt));
    this.hemiLight.groundColor.lerp(lt.hemiGround, 1 - Math.exp(-4.0 * dt));
    this.hemiLight.intensity = damp(this.hemiLight.intensity, lt.hemiIntensity, 4.0, dt);

    // Subtle auto-exposure boost inside garage vs bright sunlit avenue!
    const inGarageBonus = this.worldEnv.mode === 'GARAGE_IDLE' && this.lightingMood !== 'night' ? 0.08 : 0.0;
    this.renderer.toneMappingExposure = damp(
      this.renderer.toneMappingExposure,
      lt.exposure + inGarageBonus,
      3.5,
      dt
    );
    this.bloomPass.strength = damp(
      this.bloomPass.strength,
      lt.bloomStrength + (this.intro.active ? this.intro.mwGrade * 0.16 + this.intro.flash * 0.28 : 0),
      6.0,
      dt
    );
    this.opticsPass.uniforms.uTime.value = elapsed;
    this.opticsPass.uniforms.uMwGrade.value = this.intro.mwGrade;
    this.opticsPass.uniforms.uFlash.value = this.intro.flash;

    // Disable point cabinLight when inside Cockpit so zero point-light specular dot reflects on glass!
    this.cabinLight.visible = !this.cockpitMode;
    this.cabinLight.intensity = damp(
      this.cabinLight.intensity,
      this.lightingMood === 'night' ? 0.38 : 0.25,
      4.0,
      dt
    );

    // Update live 3D steering-column digital speedometer inside the Ami cockpit!
    const activeGear = this.worldEnv.isDrivingOrTransitioning() ? 'D' : 'N';
    this.materialController.updateClusterReadout(this.worldEnv.getSpeedKmh(), activeGear);
    this.worldEnv.updateVisibilityGuards(this.camera.position);

    const isNight = this.lightingMood === 'night';
    const isGolden = this.lightingMood === 'golden';
    const targetBeam = this.state.lightsOn ? (isNight ? 1.0 : (isGolden ? 0.42 : 0.14)) : 0.0;
    this.anim.beamAlpha = damp(this.anim.beamAlpha, targetBeam, 6.0, dt);
    this.headlightGroup.visible = this.anim.beamAlpha > 0.005;
    const hlBoost = this.intro.active ? this.intro.headlightBoost : 1.0;
    this.frontSpotLeft.intensity = this.anim.beamAlpha * 245.0 * hlBoost;
    this.frontSpotRight.intensity = this.anim.beamAlpha * 245.0 * hlBoost;
    if (this.frontWideFlood) {
      this.frontWideFlood.intensity = this.anim.beamAlpha * 165.0 * hlBoost;
    }
    this.rearGlowLight.intensity = this.anim.beamAlpha * 16.0;
    this.rearBeamMat.opacity = this.anim.beamAlpha * 0.32;

    const targetBp = this.state.showBlueprint && !this.worldEnv.isDrivingOrTransitioning() ? 1 : 0;
    this.anim.blueprintAlpha = damp(this.anim.blueprintAlpha, targetBp, 5.5, dt);
    this.blueprintGroup.visible = this.anim.blueprintAlpha > 0.005;
    if (this.blueprintGroup.visible) {
      this.turningTicksGroup.rotation.y += dt * 0.14;
      for (const item of this.blueprintMaterials) {
        item.mat.opacity = item.baseOpacity * this.anim.blueprintAlpha;
      }
    }
  }

  playMostWantedIntro() {
    // Ensure clean stationary workshop setup before rolling the cinematic!
    if (this.worldEnv.isDrivingOrTransitioning()) return;
    if (this.cockpitMode) this.setCockpitMode(false);
    if (this.freeMode) this.setFreeMode(false);

    this.state.doorsOpen = false;
    this.state.windowsOpen = false;
    this.state.showBlueprint = false;
    this.state.lightsOn = true;
    this.materialController.updateLightsEmissive(true, this.lightingMood === 'night');

    this.intro.active = true;
    this.intro.time = 0;
    this.intro.shotIndex = 1;
    this.intro.flash = 0.65;
    this.intro.mwGrade = 0.88;
    this.intro.headlightBoost = 1.35;
    this.intro.titleVisible = false;
    this.carIntroZ = -9.4;
    this._hasPrevMatrix = false;
    this.controls.enabled = false;

    this.worldEnv.rearDoorOpen = 1.0;
    this.worldEnv.applySectionalDoorPose(this.worldEnv.rearDoorSystem, 1.0);

    if (this.callbacks.onIntroStateChange) {
      this.callbacks.onIntroStateChange({ active: true, showTitle: false });
    }
  }

  skipMostWantedIntro() {
    if (!this.intro.active) return;
    this.intro.active = false;
    this.intro.mwGrade = 0;
    this.intro.flash = 0.38;
    this.intro.headlightBoost = 1.0;
    this.intro.titleVisible = false;
    this.carIntroZ = 0;
    this.carLateralX = 0;
    this.chassisPitch = 0;
    this.chassisYaw = 0;
    this.chassisRoll = 0;
    this._hasPrevMatrix = false;

    this.worldEnv.rearDoorOpen = 0;
    this.worldEnv.applySectionalDoorPose(this.worldEnv.rearDoorSystem, 0);

    this.camera.up.set(0, 1, 0);
    this.applyScrollState(this.scrollProgress, false);
    this.camera.position.copy(this.camPosGoal);
    this.controls.target.copy(this.camTargetGoal);
    this.camera.fov = this.camFovGoal;
    this.camera.updateProjectionMatrix();
    this.controls.enabled = this.freeMode || this.configuratorActive;

    if (this.callbacks.onIntroStateChange) {
      this.callbacks.onIntroStateChange({ active: false, showTitle: false });
    }
  }

  updateMostWantedIntroCamera(dt) {
    const intro = this.intro;
    intro.time += dt;
    intro.flash = Math.max(0, intro.flash * Math.exp(-12.0 * dt) - 0.02 * dt);

    const t = intro.time;
    if (t >= intro.duration) {
      this.skipMostWantedIntro();
      intro.flash = 0;
      return;
    }

    // Trigger Blacklist-style vehicle title card during Shot 2 & early Shot 3
    const shouldShowTitle = t >= 1.52 && t <= 3.62;
    if (shouldShowTitle !== intro.titleVisible) {
      intro.titleVisible = shouldShowTitle;
      if (this.callbacks.onIntroStateChange) {
        this.callbacks.onIntroStateChange({ active: true, showTitle: shouldShowTitle });
      }
    }

    let fov = 44;
    let roll = 0;
    let viewOff = 0;

    if (t < 1.45) {
      // SHOT 1: Low-angle asphalt tracking pass-by with -11° Most Wanted Dutch tilt & road rumble
      const u = t / 1.45;
      const rumbleX = Math.sin(t * 58.0) * 0.014;
      const rumbleY = Math.cos(t * 71.0) * 0.011;
      this.camera.position.set(
        THREE.MathUtils.lerp(-1.62, -1.92, u) + rumbleX,
        THREE.MathUtils.lerp(0.28, 0.36, u) + rumbleY,
        THREE.MathUtils.lerp(-1.25, 1.55, u)
      );
      intro.targetVec.set(0.05, 0.62, this.carIntroZ + 0.55);
      fov = THREE.MathUtils.lerp(54, 49, u);
      roll = THREE.MathUtils.lerp(-0.19, -0.13, u);
      intro.mwGrade = 0.88;
      intro.headlightBoost = 1.45;
    } else if (t < 2.85) {
      // FLASH CUT 1 -> SHOT 2: Bullet-time wheel close-up into 150° whip-pan orbit!
      if (intro.shotIndex < 2) {
        intro.shotIndex = 2;
        intro.flash = 0.72;
        this._hasPrevMatrix = false;
      }
      const rawU = (t - 1.45) / 1.40;
      // Slow-mo linger on braking front-left 14" wheel, then fast whip around the front fascia!
      const orbitU = rawU < 0.40
        ? (rawU / 0.40) * 0.16
        : 0.16 + Math.pow((rawU - 0.40) / 0.60, 1.85) * 0.84;

      const angle = THREE.MathUtils.lerp(1.06, -0.46, orbitU);
      const radius = THREE.MathUtils.lerp(2.28, 3.05, orbitU);
      const camY = THREE.MathUtils.lerp(0.36, 0.92, orbitU);
      const shake = (1 - rawU) * 0.008;

      this.camera.position.set(
        Math.sin(angle) * radius + Math.sin(t * 64.0) * shake,
        camY + Math.cos(t * 53.0) * shake,
        this.carIntroZ + Math.cos(angle) * radius
      );
      intro.targetVec.set(
        THREE.MathUtils.lerp(0.35, 0.0, orbitU),
        THREE.MathUtils.lerp(0.48, 0.86, orbitU),
        this.carIntroZ + THREE.MathUtils.lerp(0.88, 0.25, orbitU)
      );
      fov = THREE.MathUtils.lerp(40, 50, orbitU);
      roll = THREE.MathUtils.lerp(0.22, -0.14, orbitU);
      intro.mwGrade = 0.90;
      intro.headlightBoost = 1.55;
    } else {
      // FLASH CUT 2 -> SHOT 3: Signature Most Wanted Hero Snap-Zoom + Double High-Beam Strobe!
      if (intro.shotIndex < 3) {
        intro.shotIndex = 3;
        intro.flash = 0.62;
        this._hasPrevMatrix = false;
      }
      const rawW = (t - 2.85) / (intro.duration - 2.85);
      // Fast quartic snap-zoom in first half, silky settle onto exact CHAPTERS[0] Hero frame!
      const snapW = 1 - Math.pow(1 - rawW, 3.8);
      const heroCam = CHAPTERS[0].camera;

      this.camera.position.set(
        THREE.MathUtils.lerp(4.68, heroCam.pos[0], snapW),
        THREE.MathUtils.lerp(1.04, heroCam.pos[1], snapW),
        THREE.MathUtils.lerp(4.92, heroCam.pos[2], snapW)
      );
      intro.targetVec.set(
        THREE.MathUtils.lerp(0.0, heroCam.target[0], snapW),
        THREE.MathUtils.lerp(0.82, heroCam.target[1], snapW),
        THREE.MathUtils.lerp(0.30, heroCam.target[2], snapW)
      );
      fov = THREE.MathUtils.lerp(53, heroCam.fov, snapW);
      roll = THREE.MathUtils.lerp(0.15, 0.0, snapW);
      viewOff = this.width >= 1024 ? THREE.MathUtils.lerp(0.0, heroCam.viewOffsetX, snapW) : 0;

      // Smoothly dissolve Most Wanted bleach-bypass grade into clean PBR showroom grade
      intro.mwGrade = 0.90 * (1 - THREE.MathUtils.smoothstep(rawW, 0.32, 0.96));

      // Double LED high-beam strobe at t = 2.92s and t = 3.16s!
      const strobe1 = Math.exp(-Math.pow((t - 2.92) / 0.055, 2));
      const strobe2 = Math.exp(-Math.pow((t - 3.16) / 0.065, 2));
      intro.headlightBoost = 1.0 + (strobe1 + strobe2) * 1.45;
    }

    if (Math.abs(viewOff) > 0.001) {
      this.camera.setViewOffset(this.width, this.height, viewOff * this.width, 0, this.width, this.height);
      this.anim.viewOffsetX = viewOff;
    } else if (this.camera.view && this.camera.view.enabled) {
      this.camera.clearViewOffset();
    }

    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(intro.targetVec);
    if (Math.abs(roll) > 0.0005) {
      this.camera.rotateZ(roll);
    }
    this.controls.target.copy(intro.targetVec);
  }

  updateCamera(dt) {
    if (this.intro.active) {
      this.updateMostWantedIntroCamera(dt);
      return;
    }

    const envMode = this.worldEnv.mode;

    // First-Person Driver Seat Cockpit Camera (coupled to carMotionGroup suspension + 360° head-look!)
    if (this.cockpitMode) {
      if (this.camera.view && this.camera.view.enabled) {
        this.camera.clearViewOffset();
      }
      if (Math.abs(this.camera.fov - this.camFovGoal) > 0.02) {
        this.camera.fov = damp(this.camera.fov, this.camFovGoal, 6.5, dt);
        this.camera.updateProjectionMatrix();
      }

      // Smoothly damp driver head yaw & pitch + subtle passive cursor freelook
      const passiveYaw = this.cockpitLook.dragging ? 0 : -this.pointer.x * 0.065;
      const passivePitch = this.cockpitLook.dragging ? 0 : this.pointer.y * 0.045;

      this.cockpitLook.yaw = damp(
        this.cockpitLook.yaw,
        this.cockpitLook.targetYaw + passiveYaw,
        9.0,
        dt
      );
      this.cockpitLook.pitch = damp(
        this.cockpitLook.pitch,
        this.cockpitLook.targetPitch + passivePitch,
        9.0,
        dt
      );

      // Driver eye point aligned with Volante (X = +0.304), clear above rim (Y = 1.545), ahead of headrest (Z = -0.17)
      const gSwayX = THREE.MathUtils.clamp(-this.carLateralVel * 0.012, -0.035, 0.035);
      const gNodZ = THREE.MathUtils.clamp(this.chassisPitch * 0.4, -0.025, 0.025);
      this.carMotionGroup.updateMatrixWorld(true);
      this._cockpitEyeWorld.set(0.304 + gSwayX, 1.545, -0.17 + gNodZ);
      this._cockpitEyeWorld.applyMatrix4(this.carMotionGroup.matrixWorld);

      this.camera.position.lerp(this._cockpitEyeWorld, 1 - Math.exp(-18.0 * dt));

      const cy = Math.cos(this.cockpitLook.yaw);
      const sy = Math.sin(this.cockpitLook.yaw);
      const cp = Math.cos(this.cockpitLook.pitch);
      const sp = Math.sin(this.cockpitLook.pitch);

      this._cockpitLookDir.set(sy * cp, sp, cy * cp).normalize();
      this._cockpitLookDir.applyQuaternion(this.carMotionGroup.quaternion);

      this._cockpitTargetWorld.copy(this.camera.position).add(this._cockpitLookDir);
      this.camera.lookAt(this._cockpitTargetWorld);
      this.controls.target.copy(this._cockpitTargetWorld);
      return;
    }

    if (envMode === 'EXITING_GARAGE' && this.worldEnv.garageZ < -12.0) {
      this.camPosGoal.set(1.85, 1.34, -4.85);
      this.camTargetGoal.set(this.carLateralX * 0.5, 1.16, 3.2);
    } else if (envMode === 'ENTERING_GARAGE' && this.worldEnv.garageZ < 2.1) {
      this.camPosGoal.set(3.15, 1.50, 3.25);
      this.camTargetGoal.set(0.0, 0.96, -0.75);
    }

    const effectiveOffsetGoal = this.width >= 1024 ? this.viewOffsetGoal : 0;
    this.anim.viewOffsetX = damp(this.anim.viewOffsetX, effectiveOffsetGoal, 4.8, dt);

    if (Math.abs(this.anim.viewOffsetX) > 0.001) {
      this.camera.setViewOffset(
        this.width,
        this.height,
        this.anim.viewOffsetX * this.width,
        0,
        this.width,
        this.height
      );
    } else if (this.camera.view && this.camera.view.enabled) {
      this.camera.clearViewOffset();
    }

    if (Math.abs(this.camera.fov - this.camFovGoal) > 0.02) {
      this.camera.fov = damp(this.camera.fov, this.camFovGoal, 5.0, dt);
      this.camera.updateProjectionMatrix();
    }

    if (!this.controls.enabled) {
      const parallaxScale = this.cinematicLock ? 0.05 : 1.0;
      const px = this.pointer.x * 0.16 * parallaxScale;
      const py = this.pointer.y * 0.09 * parallaxScale;
      const camSpeed = this.cinematicLock ? 3.6 : 4.6;

      this.camera.position.x = damp(this.camera.position.x, this.camPosGoal.x + px, camSpeed, dt);
      this.camera.position.y = damp(this.camera.position.y, Math.max(0.32, this.camPosGoal.y + py), camSpeed, dt);
      this.camera.position.z = damp(this.camera.position.z, this.camPosGoal.z - px * 0.35, camSpeed, dt);

      this.controls.target.x = damp(this.controls.target.x, this.camTargetGoal.x, 5.2, dt);
      this.controls.target.y = damp(this.controls.target.y, this.camTargetGoal.y, 5.2, dt);
      this.controls.target.z = damp(this.controls.target.z, this.camTargetGoal.z, 5.2, dt);
      this.camera.lookAt(this.controls.target);
    } else {
      const targetX = envMode === 'CITY_CRUISE' ? this.carLateralX * 0.65 : this.camTargetGoal.x;
      this.controls.target.x = damp(this.controls.target.x, targetX, 6.0, dt);

      if (this.presetAnimating) {
        this.camera.position.x = damp(this.camera.position.x, this.camPosGoal.x + targetX, 5.2, dt);
        this.camera.position.y = damp(this.camera.position.y, this.camPosGoal.y, 5.2, dt);
        this.camera.position.z = damp(this.camera.position.z, this.camPosGoal.z, 5.2, dt);
        this.controls.target.y = damp(this.controls.target.y, this.camTargetGoal.y, 6.0, dt);
        this.controls.target.z = damp(this.controls.target.z, this.camTargetGoal.z, 6.0, dt);

        if (this.camera.position.distanceTo(this.camPosGoal) < 0.08) {
          this.presetAnimating = false;
        }
      }
      this.controls.update();
    }
  }

  projectHotspots() {
    if (!this.freeMode || this.cockpitMode || this.worldEnv.isDrivingOrTransitioning() || !this.callbacks.onHotspotsProjected) {
      return;
    }

    const results = [];
    const worldPos = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const normalVec = new THREE.Vector3();

    for (const hs of HOTSPOTS) {
      worldPos.set(...hs.position);
      camDir.copy(this.camera.position).sub(worldPos).normalize();
      normalVec.set(...hs.normal).normalize();
      const facing = camDir.dot(normalVec);

      const projected = worldPos.clone().project(this.camera);
      const inFront = projected.z < 1;
      const x = (projected.x * 0.5 + 0.5) * this.width;
      const y = (-projected.y * 0.5 + 0.5) * this.height;

      results.push({
        id: hs.id,
        x,
        y,
        visible: inFront,
        occluded: facing < -0.18
      });
    }

    this.callbacks.onHotspotsProjected(results);
  }

  applyRenderSize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const dpr = this.pixelRatio;
    const rtW = Math.floor(this.width * dpr);
    const rtH = Math.floor(this.height * dpr);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    if (this.composer.renderTarget1.depthTexture) {
      this.composer.renderTarget1.depthTexture.image.width = rtW;
      this.composer.renderTarget1.depthTexture.image.height = rtH;
      this.composer.renderTarget1.depthTexture.dispose();
    }
    if (this.composer.renderTarget2.depthTexture) {
      this.composer.renderTarget2.depthTexture.image.width = rtW;
      this.composer.renderTarget2.depthTexture.image.height = rtH;
      this.composer.renderTarget2.depthTexture.dispose();
    }
  }

  // Résolution dynamique : si le GPU ne tient pas ~55 FPS on baisse la résolution interne,
  // et on la remonte dès qu'il y a de la marge. La fluidité passe avant la définition.
  updatePerfGovernor(rawDt) {
    const g = this.perfGovernor;
    // On ignore le chargement initial (compilation des shaders) et les à-coups isolés
    if (this.clock.elapsedTime < 4 || rawDt > 0.25) return;
    g.frames += 1;
    g.time += rawDt;
    if (g.time < 0.75) return;
    const avg = g.time / g.frames;
    g.frames = 0;
    g.time = 0;
    if (document.hidden) return;

    let next = this.pixelRatio;
    if (avg > 1 / 50) {
      g.goodWindows = 0;
      next = Math.max(this.minPixelRatio, this.pixelRatio * (avg > 1 / 35 ? 0.8 : 0.9));
    } else if (avg < 1 / 58) {
      g.goodWindows += 1;
      if (g.goodWindows >= 3) {
        g.goodWindows = 0;
        next = Math.min(this.maxPixelRatio, this.pixelRatio * 1.1);
      }
    } else {
      g.goodWindows = 0;
    }
    if (Math.abs(next - this.pixelRatio) > 0.01) {
      this.pixelRatio = next;
      this.applyRenderSize();
    }
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      this.maxPixelRatio = Math.min(window.devicePixelRatio, 2);
      this.minPixelRatio = Math.min(this.maxPixelRatio, 0.75);
      this.pixelRatio = Math.min(this.pixelRatio, this.maxPixelRatio);
      this.applyRenderSize();
    });

    window.addEventListener('pointermove', (e) => {
      this.pointer.x = (e.clientX / this.width) * 2 - 1;
      this.pointer.y = -((e.clientY / this.height) * 2 - 1);

      if (this.cockpitMode && this.cockpitLook.dragging) {
        const dx = e.clientX - this.cockpitLook.lastX;
        const dy = e.clientY - this.cockpitLook.lastY;
        this.cockpitLook.lastX = e.clientX;
        this.cockpitLook.lastY = e.clientY;

        this.cockpitLook.targetYaw = THREE.MathUtils.clamp(
          this.cockpitLook.targetYaw - dx * 0.0045,
          -2.15,
          2.15
        );
        this.cockpitLook.targetPitch = THREE.MathUtils.clamp(
          this.cockpitLook.targetPitch - dy * 0.004,
          -0.68,
          0.88
        );
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.cockpitMode) return;
      this.cockpitLook.dragging = true;
      this.cockpitLook.lastX = e.clientX;
      this.cockpitLook.lastY = e.clientY;
      this.canvas.style.cursor = 'grabbing';
    });

    window.addEventListener('pointerup', () => {
      if (this.cockpitLook.dragging) {
        this.cockpitLook.dragging = false;
        this.canvas.style.cursor = '';
      }
    });

    this.canvas.addEventListener('dblclick', () => {
      if (this.cockpitMode) {
        this.resetCockpitLook();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyQ') {
        this.steerKeys.left = true;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.steerKeys.right = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyQ') {
        this.steerKeys.left = false;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.steerKeys.right = false;
      }
    });
  }

  // En mode récit (page défilable), la molette et le glissé vertical appartiennent à la page :
  // OrbitControls ne zoome que lorsque le défilement est verrouillé (360°, essai urbain).
  syncScrollGestures() {
    const pageLocked = this.freeMode || this.cockpitMode || this.worldEnv.isDrivingOrTransitioning();
    this.controls.enableZoom = pageLocked;

    const touchAction = pageLocked ? 'none' : 'pan-y';
    if (this.canvas.style.touchAction !== touchAction) {
      this.canvas.style.touchAction = touchAction;
    }
  }

  start() {
    const tick = () => {
      requestAnimationFrame(tick);
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      this.updatePerfGovernor(rawDt);
      const elapsed = this.clock.elapsedTime;

      this.worldEnv.update(dt, elapsed);
      this.updateArticulatedRigAndPhysics(dt);
      this.updateAtmosphereAndOverlays(dt, elapsed);
      this.updateCamera(dt);
      this.headlightFx.update(dt, {
        camera: this.camera,
        carBody: this.carMotionGroup,
        power: this.anim.beamAlpha / (this.lightingMood === 'night' ? 1.0 : (this.lightingMood === 'golden' ? 0.42 : 0.14)),
        mood: this.lightingMood,
        driving: this.worldEnv.isDrivingOrTransitioning(),
        cockpit: this.cockpitMode,
        boost: this.intro.active ? this.intro.headlightBoost : 1.0
      });
      this.syncScrollGestures();
      this.projectHotspots();

      if (this.worldEnv.isDrivingOrTransitioning() && this.callbacks.onDriveTelemetry) {
        this.callbacks.onDriveTelemetry({
          envMode: this.worldEnv.mode,
          speedFloat: this.worldEnv.speed * 3.6,
          speedKmh: this.worldEnv.getSpeedKmh(),
          steer: this.anim.steer,
          accel: this.worldEnv.acceleration,
          steerLeft: this.steerKeys.left || this.uiSteerInput < -0.1,
          steerRight: this.steerKeys.right || this.uiSteerInput > 0.1
        });
      }

      // Decay any residual optical cut flash smoothly after intro skip/finish
      if (!this.intro.active && this.intro.flash > 0.001) {
        this.intro.flash = Math.max(0, this.intro.flash * Math.exp(-10.0 * dt) - 0.01 * dt);
        this.opticsPass.uniforms.uFlash.value = this.intro.flash;
      }

      // Update Motion Blur uniforms from live camera matrices & 3D road velocity
      this.camera.updateMatrixWorld(true);
      this._currViewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      this._invViewProj.copy(this._currViewProj).invert();
      if (!this._hasPrevMatrix) {
        this._prevViewProj.copy(this._currViewProj);
        this._hasPrevMatrix = true;
      }

      const mbUniforms = this.motionBlurPass.uniforms;
      mbUniforms.tDepth.value = this.composer.readBuffer.depthTexture;
      mbUniforms.uInvViewProj.value.copy(this._invViewProj);
      mbUniforms.uPrevViewProj.value.copy(this._prevViewProj);
      mbUniforms.uDriveSpeed.value = this.worldEnv.speed;
      mbUniforms.uShutterTime.value = this.intro.active ? 0.032 : (this.cockpitMode ? 0.022 : 0.028);
      mbUniforms.uCarX.value = this.carLateralX;
      mbUniforms.uCarZ.value = this.carIntroZ;
      mbUniforms.uTime.value = elapsed;
      // Profondeur de champ réservée à la voiture à l'arrêt (ni conduite, ni cockpit, ni cinématique)
      const focusGoal = this.worldEnv.isDrivingOrTransitioning() || this.cockpitMode || this.intro.active ? 0 : 1;
      mbUniforms.uFocus.value = damp(mbUniforms.uFocus.value, focusGoal, 3.5, dt);
      mbUniforms.uAspect.value = this.camera.aspect;

      // La nuit est déjà très contrastée : on n'écrase pas les ombres davantage
      const night = this.lightingMood === 'night';
      if (night) mbUniforms.uDim.value.setRGB(0.8, 0.84, 0.96);
      else mbUniforms.uDim.value.setRGB(0.54, 0.58, 0.66);
      this.opticsPass.uniforms.uContrast.value = night ? 0.96 : 1.14;
      this.opticsPass.uniforms.uVignette.value = night ? 0.36 : 0.58;

      // Pre-pass planar reflection completely outside EffectComposer so viewport never clips!
      this.worldEnv.renderPlanarReflection(this.renderer, this.scene, this.camera);
      this.composer.render();

      this._prevViewProj.copy(this._currViewProj);
    };
    tick();
  }
}
