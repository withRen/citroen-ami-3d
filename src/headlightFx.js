// Effets visibles des phares : halos sur les optiques, faisceaux dans l'air humide,
// nappe de lumière au sol et éclairage d'appoint de nuit à l'atelier.
import * as THREE from 'three';

// Centre des optiques relevé sur le modèle GLB (repère voiture, mètres)
const LAMP_X = 0.575;
const LAMP_Y = 0.835;
const LAMP_Z = 1.56;

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowTexture(rgb) {
  return canvasTexture(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0.0, `rgba(${rgb},1)`);
    g.addColorStop(0.12, `rgba(${rgb},0.62)`);
    g.addColorStop(0.4, `rgba(${rgb},0.14)`);
    g.addColorStop(1.0, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
}

// Deux éventails qui partent des optiques et se rejoignent au loin
function floorPoolTexture() {
  return canvasTexture(512, 512, (ctx) => {
    ctx.filter = 'blur(22px)';
    ctx.globalCompositeOperation = 'lighter';
    for (const cx of [214, 298]) {
      const g = ctx.createLinearGradient(0, 30, 0, 480);
      g.addColorStop(0.0, 'rgba(225,236,255,0)');
      g.addColorStop(0.16, 'rgba(225,236,255,0.72)');
      g.addColorStop(1.0, 'rgba(225,236,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx - 20, 30);
      ctx.lineTo(cx + 20, 30);
      ctx.lineTo(cx + 150, 480);
      ctx.lineTo(cx - 150, 480);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xcfe0ff) },
      uOpacity: { value: 0 }
    },
    vertexShader: `
      varying float vAlong;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vAlong = 1.0 - uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlong;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        // Bords fondus et intensité décroissante : aucun contour de cône visible
        float core = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.5);
        float fall = pow(1.0 - vAlong, 2.0) * smoothstep(0.0, 0.06, vAlong);
        gl_FragColor = vec4(uColor, core * fall * uOpacity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

export class HeadlightFx {
  constructor(scene, carBody, carGround) {
    this.sprites = [];

    const addSprite = (map, x, z, width, height, gain, front) => {
      const material = new THREE.SpriteMaterial({
        map,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fog: false
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(x, LAMP_Y, z);
      sprite.scale.set(width, height, 1);
      sprite.renderOrder = 5;
      carBody.add(sprite);
      this.sprites.push({ sprite, gain, front });
    };

    const white = glowTexture('226,238,255');
    const red = glowTexture('255,44,26');
    for (const x of [-LAMP_X, LAMP_X]) {
      addSprite(white, x, LAMP_Z, 0.58, 0.58, 0.72, true); // halo
      addSprite(white, x, LAMP_Z, 1.3, 0.055, 0.36, true); // trait optique horizontal
      addSprite(red, x, -LAMP_Z, 0.46, 0.46, 0.6, false);
    }

    // Faisceaux coniques, sommet sur l'optique, légèrement plongeants
    this.beamMat = beamMaterial();
    const length = 4.2;
    const beamGeo = new THREE.CylinderGeometry(0.1, 0.85, length, 40, 1, true);
    beamGeo.translate(0, -length / 2, 0);
    beamGeo.rotateX(-Math.PI / 2);
    this.beams = [-LAMP_X, LAMP_X].map((x) => {
      const beam = new THREE.Mesh(beamGeo, this.beamMat);
      beam.position.set(x, LAMP_Y, LAMP_Z);
      beam.rotation.set(0.11, x * 0.1, 0);
      beam.renderOrder = 4;
      carBody.add(beam);
      return beam;
    });

    this.poolMat = new THREE.MeshBasicMaterial({
      map: floorPoolTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 6.4), this.poolMat);
    this.pool.rotation.x = -Math.PI / 2; // le haut de la texture se retrouve côté voiture
    this.pool.position.set(0, 0.014, 4.35);
    this.pool.renderOrder = 2;
    carGround.add(this.pool);

    // Appoint de nuit : un contre-jour froid et une boîte à lumière douce de face.
    // Toujours présents (intensité nulle hors nuit) pour éviter une recompilation des shaders.
    this.rimLight = new THREE.DirectionalLight(0x7fa6ff, 0);
    this.rimLight.position.set(-6, 4.5, -3.5);
    this.softLight = new THREE.DirectionalLight(0xc3d6ff, 0);
    this.softLight.position.set(3.5, 3.2, 6);
    scene.add(this.rimLight, this.softLight);

    this._toCamera = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._carPos = new THREE.Vector3();
    this.nightMix = 0;
    this.garageMix = 1;
  }

  update(dt, { camera, carBody, power, mood, driving, cockpit, boost }) {
    const k = 1 - Math.exp(-4.0 * dt);
    this.nightMix += ((mood === 'night' ? 1 : 0) - this.nightMix) * k;
    this.garageMix += ((driving ? 0 : 1) - this.garageMix) * k;

    // De jour les effets restent discrets, la nuit ils s'expriment pleinement
    const moodGain = mood === 'night' ? 1.0 : (mood === 'golden' ? 0.62 : 0.5);
    const strength = Math.min(1, power) * moodGain * boost;

    carBody.getWorldPosition(this._carPos);
    this._forward.set(0, 0, 1).applyQuaternion(carBody.quaternion);
    this._toCamera.copy(camera.position).sub(this._carPos).setY(0).normalize();
    const facing = this._toCamera.dot(this._forward);

    for (const item of this.sprites) {
      // Un halo ne se voit que si l'on se trouve du côté de l'optique
      const seen = THREE.MathUtils.smoothstep(item.front ? facing : -facing, 0.05, 0.75);
      item.sprite.material.opacity = cockpit ? 0 : Math.min(1, strength * item.gain * seen);
      item.sprite.visible = item.sprite.material.opacity > 0.004;
    }

    // Vus de face, les cônes s'empilent devant l'objectif : on les atténue
    const headOn = THREE.MathUtils.smoothstep(facing, 0.7, 1.0);
    this.beamMat.uniforms.uOpacity.value = cockpit
      ? 0
      : strength * this.nightMix * this.garageMix * 0.34 * (1 - headOn * 0.65);
    for (const beam of this.beams) beam.visible = this.beamMat.uniforms.uOpacity.value > 0.003;

    this.poolMat.opacity = Math.min(1, strength * this.garageMix * (0.14 + this.nightMix * 0.3));
    this.pool.visible = this.poolMat.opacity > 0.004;

    const fill = this.nightMix * (0.45 + this.garageMix * 0.55);
    this.rimLight.intensity = fill * 2.6;
    this.softLight.intensity = fill * 1.15;
  }
}
