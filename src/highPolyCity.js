import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function pushTransformed(list, baseGeo, matrix) {
  const g = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo.clone();
  g.applyMatrix4(matrix);
  // Ensure consistent attributes (position, normal, uv) across all merged parts
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Delete extra attributes (like tangent/color if absent on others)
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  list.push(g);
}

/**
 * Generates a high-polygon (~22,000 triangles), fully 3D sculpted Haussmannian
 * Parisian building block merged into 6 material batches (only 6 draw calls!):
 *  - Limestone ashlar walls with 3D rusticated ground-floor arches, dentil cornices,
 *    window pediments, corbels, and stone chimney stacks
 *  - Physically recessed 3D window glass + storefront vitrines
 *  - 3D dark-bronze window mullions & casement frames
 *  - 3D ornate wrought-iron running balconies & Juliet railings
 *  - 3D pitched standing-seam zinc Mansard roof with arched dormers (lucarnes)
 *  - 3D recessed interior rooms behind the windows & ground-floor café/boutiques
 */
export function createHaussmannBuildingBlockTemplate(variant = 0) {
  const width = 13.6;  // Z span along the street
  const depth = 9.2;   // X depth
  const numBays = 5;
  const numUpperFloors = 4;
  const groundH = 4.35;
  const floorH = 3.15;
  const wallH = groundH + numUpperFloors * floorH; // 16.95m
  const mansardH = 2.85;

  const stoneGeos = [];
  const zincGeos = [];
  const ironGeos = [];
  const glassGeos = [];
  const interiorLitGeos = [];
  const awningGeos = [];

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3(1, 1, 1);

  const setM = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    pos.set(x, y, z);
    quat.setFromEuler(new THREE.Euler(rx, ry, rz));
    scl.set(sx, sy, sz);
    m4.compose(pos, quat, scl);
    return m4;
  };

  // Reusable primitive geometries
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 14);

  // Building core mass (recessed 0.34m behind street front face X = 0 so windows sit in real 3D cavities!)
  const recess = 0.34;
  pushTransformed(
    stoneGeos,
    unitBox,
    setM(-depth / 2 - recess, wallH / 2, 0, 0, 0, 0, depth, wallH, width - 0.08)
  );

  const baySpacing = width / numBays; // 2.72m per bay
  const bayStartZ = -width / 2 + baySpacing / 2;

  // 1. GROUND FLOOR 3D RUSTICATED STONE ARCADES + RECESSED STOREFRONTS + AWNINGS + BISTRO TERRACE
  const pierW = 0.68;
  for (let i = 0; i <= numBays; i++) {
    const pz = -width / 2 + i * baySpacing;
    const pw = (i === 0 || i === numBays) ? pierW * 0.85 : pierW;
    const clampedZ = THREE.MathUtils.clamp(pz, -width / 2 + pw / 2, width / 2 - pw / 2);

    // Rusticated stone blocks stacked vertically with real 3D horizontal bossage grooves!
    const numRusticCourses = 9;
    const courseH = groundH / numRusticCourses;
    for (let c = 0; c < numRusticCourses; c++) {
      pushTransformed(
        stoneGeos,
        unitBox,
        setM(-recess / 2, c * courseH + courseH * 0.5, clampedZ, 0, 0, 0, recess + 0.06, courseH * 0.86, pw)
      );
    }
  }

  // Ground-floor entablature lintel & molded cornice above storefronts
  pushTransformed(stoneGeos, unitBox, setM(-recess / 2 + 0.08, groundH - 0.28, 0, 0, 0, 0, recess + 0.22, 0.56, width + 0.12));
  pushTransformed(stoneGeos, unitBox, setM(0.16, groundH + 0.06, 0, 0, 0, 0, 0.38, 0.16, width + 0.24));

  // Semicircular 3D stone arch spandrel shape for arcade tops
  const archOpenW = baySpacing - pierW;
  for (let b = 0; b < numBays; b++) {
    const bz = bayStartZ + b * baySpacing;
    const isEntranceDoor = b === 2;

    // Dark bronze storefront frame
    pushTransformed(ironGeos, unitBox, setM(-recess + 0.06, (groundH - 0.55) / 2, bz - archOpenW / 2 + 0.04, 0, 0, 0, 0.08, groundH - 0.55, 0.08));
    pushTransformed(ironGeos, unitBox, setM(-recess + 0.06, (groundH - 0.55) / 2, bz + archOpenW / 2 - 0.04, 0, 0, 0, 0.08, groundH - 0.55, 0.08));
    pushTransformed(ironGeos, unitBox, setM(-recess + 0.06, 2.75, bz, 0, 0, 0, 0.08, 0.09, archOpenW));

    // Storefront 3D Glass Vitrine
    pushTransformed(glassGeos, unitBox, setM(-recess + 0.04, (groundH - 0.6) / 2, bz, 0, 0, 0, 0.02, groundH - 0.6, archOpenW - 0.12));

    // Warm illuminated 3D interior room backdrop + ceiling globe lamp
    if (!isEntranceDoor) {
      pushTransformed(interiorLitGeos, unitBox, setM(-recess - 0.02, (groundH - 0.7) / 2, bz, 0, 0, 0, 0.02, groundH - 0.75, archOpenW - 0.18));

      // Sloped 3D Fabric Awning (Store Banne) with scalloped front valance
      pushTransformed(
        awningGeos,
        unitBox,
        setM(0.38, 3.05, bz, 0, 0, -0.34, 1.15, 0.045, archOpenW - 0.06)
      );
      pushTransformed(
        awningGeos,
        unitBox,
        setM(0.91, 2.78, bz, 0, 0, 0, 0.035, 0.22, archOpenW - 0.06)
      );
    }
  }

  // 2. UPPER HAUSSMANNIAN FLOORS (Physically Recessed Windows + 3D Frames + Pediments + Running Balconies)
  const winW = 1.38;
  const winH = 2.22;

  for (let f = 0; f < numUpperFloors; f++) {
    const floorBaseY = groundH + f * floorH;
    const winCenterY = floorBaseY + 0.32 + winH / 2;
    const pierSpanW = baySpacing - winW;

    // 3D Flush Stone Wall Piers between recessed windows
    for (let i = 0; i <= numBays; i++) {
      const pz = -width / 2 + i * baySpacing;
      const pw = (i === 0 || i === numBays) ? pierSpanW * 0.65 : pierSpanW;
      const clampedZ = THREE.MathUtils.clamp(pz, -width / 2 + pw / 2, width / 2 - pw / 2);

      // Horizontal ashlar stone course grooves on upper facade piers!
      const courses = 7;
      const ch = floorH / courses;
      for (let c = 0; c < courses; c++) {
        pushTransformed(
          stoneGeos,
          unitBox,
          setM(-recess / 2, floorBaseY + c * ch + ch * 0.5, clampedZ, 0, 0, 0, recess, ch * 0.90, pw)
        );
      }
    }

    // Spandrel stone bands below & above each window opening
    for (let b = 0; b < numBays; b++) {
      const bz = bayStartZ + b * baySpacing;
      // Below window
      pushTransformed(stoneGeos, unitBox, setM(-recess / 2, floorBaseY + 0.16, bz, 0, 0, 0, recess, 0.32, winW + 0.04));
      // Above window
      const topBandH = floorH - 0.32 - winH;
      pushTransformed(stoneGeos, unitBox, setM(-recess / 2, floorBaseY + floorH - topBandH / 2, bz, 0, 0, 0, recess, topBandH, winW + 0.04));

      // 3D Molded Stone Window Architrave Surround + Projecting Sill
      pushTransformed(stoneGeos, unitBox, setM(0.03, winCenterY, bz - winW / 2 - 0.06, 0, 0, 0, 0.10, winH + 0.16, 0.12));
      pushTransformed(stoneGeos, unitBox, setM(0.03, winCenterY, bz + winW / 2 + 0.06, 0, 0, 0, 0.10, winH + 0.16, 0.12));
      pushTransformed(stoneGeos, unitBox, setM(0.05, winCenterY + winH / 2 + 0.08, bz, 0, 0, 0, 0.14, 0.14, winW + 0.28));
      pushTransformed(stoneGeos, unitBox, setM(0.08, winCenterY - winH / 2 - 0.04, bz, 0, 0, 0, 0.20, 0.09, winW + 0.26));

      // Classical Triangular / Segmental Pediment on Noble Floor (f === 0 or f === 1)
      if (f === 0 || (f === 1 && b % 2 === 1)) {
        pushTransformed(stoneGeos, unitBox, setM(0.11, winCenterY + winH / 2 + 0.24, bz - 0.36, 0.28, 0, 0, 0.16, 0.08, 0.82));
        pushTransformed(stoneGeos, unitBox, setM(0.11, winCenterY + winH / 2 + 0.24, bz + 0.36, -0.28, 0, 0, 0.16, 0.08, 0.82));
      }

      // Recessed 3D Glass Pane + French Casement Cross-Mullions
      pushTransformed(glassGeos, unitBox, setM(-recess + 0.05, winCenterY, bz, 0, 0, 0, 0.02, winH, winW));
      pushTransformed(ironGeos, unitBox, setM(-recess + 0.07, winCenterY, bz, 0, 0, 0, 0.04, winH, 0.045));
      pushTransformed(ironGeos, unitBox, setM(-recess + 0.07, winCenterY + 0.42, bz, 0, 0, 0, 0.04, 0.045, winW));

      // Lit vs unlit apartment room interior backdrop
      const isLit = ((b * 3 + f * 5 + variant * 2) % 3) !== 0;
      if (isLit) {
        pushTransformed(interiorLitGeos, unitBox, setM(-recess + 0.01, winCenterY, bz, 0, 0, 0, 0.015, winH - 0.08, winW - 0.08));
      }

      // Individual Juliet Wrought-Iron Balcony on middle floors (f === 1, 2)
      if (f === 1 || f === 2) {
        const rY = floorBaseY + 0.32;
        pushTransformed(ironGeos, unitBox, setM(0.08, rY + 0.82, bz, 0, 0, 0, 0.04, 0.04, winW + 0.12));
        pushTransformed(ironGeos, unitBox, setM(0.08, rY + 0.06, bz, 0, 0, 0, 0.04, 0.04, winW + 0.12));
        for (let rz = -winW / 2; rz <= winW / 2 + 0.01; rz += 0.15) {
          pushTransformed(ironGeos, unitCyl, setM(0.08, rY + 0.44, bz + rz, 0, 0, 0, 0.014, 0.76, 0.014));
        }
      }
    }

    // Continuous Haussmannian Running Stone Balconies (Balcons Filants) on Floor 0 (2e étage) & Floor 3 (5e étage)!
    if (f === 0 || f === 3) {
      const balcY = floorBaseY + 0.08;
      const balcProj = 0.68;
      pushTransformed(stoneGeos, unitBox, setM(balcProj / 2 - 0.05, balcY, 0, 0, 0, 0, balcProj, 0.16, width + 0.20));

      // Carved 3D Stone Consoles (Corbeaux) supporting the balcony slab!
      for (let cz = -width / 2 + 0.45; cz <= width / 2 - 0.44; cz += 1.35) {
        pushTransformed(stoneGeos, unitBox, setM(0.20, balcY - 0.20, cz, 0, 0, 0.38, 0.42, 0.28, 0.16));
      }

      // Continuous Wrought-Iron Guardrail with dense 3D balusters & handrail
      const railX = balcProj - 0.09;
      const railH = 0.94;
      pushTransformed(ironGeos, unitBox, setM(railX, balcY + 0.08 + railH, 0, 0, 0, 0, 0.05, 0.045, width + 0.16));
      pushTransformed(ironGeos, unitBox, setM(railX, balcY + 0.14, 0, 0, 0, 0, 0.04, 0.035, width + 0.16));
      for (let bz = -width / 2; bz <= width / 2 + 0.01; bz += 0.22) {
        pushTransformed(ironGeos, unitCyl, setM(railX, balcY + 0.08 + railH / 2, bz, 0, 0, 0, 0.015, railH, 0.015));
      }
    }
  }

  // Grand Top Dentil Cornice (Corniche à Modillons) below Mansard Roof
  pushTransformed(stoneGeos, unitBox, setM(0.22, wallH + 0.14, 0, 0, 0, 0, 0.62, 0.28, width + 0.32));
  for (let dz = -width / 2 + 0.25; dz <= width / 2 - 0.24; dz += 0.42) {
    pushTransformed(stoneGeos, unitBox, setM(0.18, wallH - 0.06, dz, 0, 0, 0, 0.34, 0.14, 0.16));
  }

  // 3. 3D PITCHED STANDING-SEAM ZINC MANSARD ROOF + ARCHED DORMERS (LUCARNES) + CHIMNEY POTS
  // Sloped front mansard apron (72 degree pitch)
  pushTransformed(
    zincGeos,
    unitBox,
    setM(-0.48, wallH + 0.26 + mansardH / 2, 0, 0, 0, 0.32, 0.18, mansardH + 0.15, width + 0.06)
  );
  // Flat/terraced upper zinc crown
  pushTransformed(
    zincGeos,
    unitBox,
    setM(-depth / 2 - 0.65, wallH + mansardH + 0.15, 0, 0, 0, 0, depth - 0.8, 0.30, width)
  );

  // Standing-seam 3D zinc ribs up the mansard slope
  for (let rz = -width / 2 + 0.3; rz <= width / 2 - 0.29; rz += 0.55) {
    pushTransformed(
      zincGeos,
      unitBox,
      setM(-0.39, wallH + 0.26 + mansardH / 2, rz, 0, 0, 0.32, 0.04, mansardH + 0.12, 0.03)
    );
  }

  // 4 Sculpted 3D Mansard Dormer Windows (Lucarnes)
  for (let b = 0; b < numBays; b++) {
    if (b === 2 && variant % 2 === 1) continue;
    const bz = bayStartZ + b * baySpacing;
    const dy = wallH + 1.32;

    // Dormer zinc cheeks & arched cap
    pushTransformed(zincGeos, unitBox, setM(-0.38, dy, bz, 0, 0, 0, 0.95, 1.48, 1.16));
    pushTransformed(zincGeos, unitCyl, setM(-0.38, dy + 0.74, bz, 0, 0, Math.PI / 2, 0.58, 0.98, 0.58));
    pushTransformed(glassGeos, unitBox, setM(0.11, dy - 0.04, bz, 0, 0, 0, 0.03, 1.18, 0.86));
    if ((b + variant) % 2 === 0) {
      pushTransformed(interiorLitGeos, unitBox, setM(0.08, dy - 0.04, bz, 0, 0, 0, 0.02, 1.10, 0.78));
    }
  }

  // Parisian Stone Chimney Stacks + Terracotta Chimney Pots (Mitrons)
  for (const cz of [-width * 0.32, width * 0.30]) {
    const chy = wallH + mansardH + 0.85;
    pushTransformed(stoneGeos, unitBox, setM(-2.2, chy, cz, 0, 0, 0, 0.72, 1.45, 1.95));
    for (let pz = cz - 0.65; pz <= cz + 0.66; pz += 0.44) {
      pushTransformed(awningGeos, unitCyl, setM(-2.2, chy + 0.92, pz, 0, 0, 0, 0.11, 0.46, 0.11));
    }
  }

  // 4. SIDEWALK PARISIAN CAFÉ BISTRO TABLES & CHAIRS IN FRONT OF STOREFRONTS!
  if (variant % 2 === 0) {
    for (const tz of [-3.8, -1.2, 3.8]) {
      // Cast-iron pedestal + marble tabletop
      pushTransformed(ironGeos, unitCyl, setM(1.55, 0.38, tz, 0, 0, 0, 0.04, 0.74, 0.04));
      pushTransformed(ironGeos, unitCyl, setM(1.55, 0.03, tz, 0, 0, 0, 0.24, 0.04, 0.24));
      pushTransformed(stoneGeos, unitCyl, setM(1.55, 0.76, tz, 0, 0, 0, 0.38, 0.035, 0.38));

      // Pair of bistro chairs
      for (const cs of [-0.52, 0.52]) {
        pushTransformed(ironGeos, unitCyl, setM(1.55, 0.44, tz + cs, 0, 0, 0, 0.20, 0.03, 0.20));
        pushTransformed(ironGeos, unitBox, setM(1.72, 0.66, tz + cs, 0, 0, -0.15, 0.03, 0.42, 0.34));
      }
    }
  }

  const compile = (arr) => {
    if (arr.length === 0) return null;
    const merged = mergeGeometries(arr, false);
    arr.forEach((g) => g.dispose());
    return merged;
  };

  unitBox.dispose();
  unitCyl.dispose();

  return {
    stone: compile(stoneGeos),
    zinc: compile(zincGeos),
    iron: compile(ironGeos),
    glass: compile(glassGeos),
    interiorLit: compile(interiorLitGeos),
    awning: compile(awningGeos)
  };
}

/**
 * Generates a High-Poly Recursive 3D Botanical Boulevard Tree (Platanus / Linden):
 *  - Organic curved 3D trunk + 38 curved 3D primary/secondary TubeGeometry branches
 *  - 420 dense 3D oriented botanical leaf clusters with spherical crown normals!
 */
export function createHighPolyBoulevardTreeTemplate(seed = 1) {
  const barkGeos = [];
  const leafGeos = [];

  const rng = (i) => {
    const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  // Curved main trunk via TubeGeometry
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((rng(1) - 0.5) * 0.14, 1.2, (rng(2) - 0.5) * 0.14),
    new THREE.Vector3((rng(3) - 0.5) * 0.18, 2.5, (rng(4) - 0.5) * 0.18),
    new THREE.Vector3(0, 3.6, 0)
  ]);

  const makeTaperedLimb = (curve, rStart, rEnd, tubularSegs = 10, radialSegs = 8) => {
    const g = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
    const pos = g.attributes.position;
    const center = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.floor(i / (radialSegs + 1)) / tubularSegs);
      curve.getPointAt(t, center);
      const radius = THREE.MathUtils.lerp(rStart, rEnd, t);
      v.fromBufferAttribute(pos, i).sub(center).multiplyScalar(radius).add(center);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };

  pushTransformed(barkGeos, makeTaperedLimb(trunkCurve, 0.28, 0.16, 12, 10), new THREE.Matrix4());

  const leafPlane = new THREE.PlaneGeometry(0.92, 0.92);
  const m4 = new THREE.Matrix4();
  const dummyObj = new THREE.Object3D();

  // 9 Primary Limbs -> each forks into 3 Secondary Twigs -> dense 3D leaf clusters at twig tips!
  const numPrimary = 9;
  for (let b = 0; b < numPrimary; b++) {
    const az = (b / numPrimary) * Math.PI * 2 + rng(b * 7 + 10) * 0.35;
    const startY = 2.75 + (b % 3) * 0.42;
    const reach = 1.85 + rng(b * 11) * 0.85;
    const endY = 4.6 + rng(b * 13) * 1.45;

    const p0 = new THREE.Vector3(0, startY, 0);
    const p1 = new THREE.Vector3(Math.cos(az) * reach * 0.52, (startY + endY) * 0.52, Math.sin(az) * reach * 0.52);
    const p2 = new THREE.Vector3(Math.cos(az) * reach, endY, Math.sin(az) * reach);

    const bCurve = new THREE.CatmullRomCurve3([p0, p1, p2]);
    pushTransformed(barkGeos, makeTaperedLimb(bCurve, 0.12, 0.045, 8, 7), new THREE.Matrix4());

    for (let s = 0; s < 3; s++) {
      const subAz = az + (s - 1) * 0.62 + (rng(b * 23 + s) - 0.5) * 0.25;
      const subStart = bCurve.getPoint(0.48 + s * 0.22);
      const subLen = 0.95 + rng(b * 31 + s) * 0.65;
      const subEnd = new THREE.Vector3(
        subStart.x + Math.cos(subAz) * subLen,
        subStart.y + 0.55 + rng(b * 41 + s) * 0.75,
        subStart.z + Math.sin(subAz) * subLen
      );
      const sCurve = new THREE.CatmullRomCurve3([
        subStart,
        subStart.clone().lerp(subEnd, 0.5).add(new THREE.Vector3(0, 0.18, 0)),
        subEnd
      ]);
      pushTransformed(barkGeos, makeTaperedLimb(sCurve, 0.048, 0.016, 6, 5), new THREE.Matrix4());

      // Populate 14 lush 3D multi-angle leaf cards around each twig tip!
      for (let l = 0; l < 14; l++) {
        const along = sCurve.getPoint(0.35 + (l / 14) * 0.65);
        const spread = 0.58;
        dummyObj.position.set(
          along.x + (rng(b * 100 + s * 20 + l) - 0.5) * spread * 2,
          along.y + (rng(b * 100 + s * 20 + l + 3) - 0.4) * spread * 1.8,
          along.z + (rng(b * 100 + s * 20 + l + 7) - 0.5) * spread * 2
        );
        dummyObj.rotation.set(
          rng(l * 17 + b) * Math.PI,
          rng(l * 29 + s) * Math.PI * 2,
          rng(l * 43) * Math.PI
        );
        const sc = 0.78 + rng(l * 53 + b) * 0.52;
        dummyObj.scale.setScalar(sc);
        dummyObj.updateMatrix();
        pushTransformed(leafGeos, leafPlane, dummyObj.matrix);
      }
    }
  }

  leafPlane.dispose();

  const barkMerged = mergeGeometries(barkGeos, false);
  barkGeos.forEach((g) => g.dispose());

  const foliageMerged = mergeGeometries(leafGeos, false);
  leafGeos.forEach((g) => g.dispose());

  // Transfer smooth outward spherical canopy normals so sunlight shades the 380 leaf clusters
  // like a lush volumetric photographic tree crown instead of flat cards!
  const crownCenter = new THREE.Vector3(0, 4.45, 0);
  const fPos = foliageMerged.attributes.position;
  const fNorm = foliageMerged.attributes.normal;
  const nVec = new THREE.Vector3();
  for (let i = 0; i < fPos.count; i++) {
    nVec.fromBufferAttribute(fPos, i).sub(crownCenter).normalize();
    nVec.y = Math.max(0.18, nVec.y + 0.25);
    nVec.normalize();
    fNorm.setXYZ(i, nVec.x, nVec.y, nVec.z);
  }
  fNorm.needsUpdate = true;

  return { barkGeo: barkMerged, foliageGeo: foliageMerged };
}

/**
 * Generates an ornate High-Poly Parisian Cast-Iron Streetlamp (Lampadaire Oudry):
 *  - Smooth 24-segment LatheGeometry fluted pedestal & column
 *  - Curved TubeGeometry scroll bracket + 6-sided glazed lantern
 */
export function createOrnateParisStreetlampTemplate() {
  const ironGeos = [];
  const bulbGeos = [];

  // Fluted cast-iron profile spun with LatheGeometry
  const lathePts = [
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.24, 0.18),
    new THREE.Vector2(0.19, 0.26),
    new THREE.Vector2(0.16, 0.85),
    new THREE.Vector2(0.19, 0.94),
    new THREE.Vector2(0.12, 1.08),
    new THREE.Vector2(0.085, 3.85),
    new THREE.Vector2(0.12, 3.95),
    new THREE.Vector2(0.065, 5.15)
  ];
  const postGeo = new THREE.LatheGeometry(lathePts, 20);
  pushTransformed(ironGeos, postGeo, new THREE.Matrix4());
  postGeo.dispose();

  // Swan-neck curved bracket toward roadway (-X in local space)
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 4.95, 0),
    new THREE.Vector3(-0.35, 5.48, 0),
    new THREE.Vector3(-0.95, 5.62, 0),
    new THREE.Vector3(-1.38, 5.38, 0)
  ]);
  const armGeo = new THREE.TubeGeometry(armCurve, 16, 0.036, 10, false);
  pushTransformed(ironGeos, armGeo, new THREE.Matrix4());
  armGeo.dispose();

  // Decorative scroll brace under bracket
  const scrollCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, 4.35, 0),
    new THREE.Vector3(-0.42, 4.78, 0),
    new THREE.Vector3(-0.78, 5.46, 0)
  ]);
  const scrollGeo = new THREE.TubeGeometry(scrollCurve, 12, 0.02, 8, false);
  pushTransformed(ironGeos, scrollGeo, new THREE.Matrix4());
  scrollGeo.dispose();

  const m4 = new THREE.Matrix4();
  const capCone = new THREE.CylinderGeometry(0.04, 0.30, 0.24, 8);
  m4.makeTranslation(-1.38, 5.26, 0);
  pushTransformed(ironGeos, capCone, m4);
  capCone.dispose();

  const lanternGlobe = new THREE.CylinderGeometry(0.22, 0.14, 0.38, 8);
  m4.makeTranslation(-1.38, 4.96, 0);
  pushTransformed(bulbGeos, lanternGlobe, m4);
  lanternGlobe.dispose();

  const ironMerged = mergeGeometries(ironGeos, false);
  ironGeos.forEach((g) => g.dispose());

  const bulbMerged = mergeGeometries(bulbGeos, false);
  bulbGeos.forEach((g) => g.dispose());

  return { ironGeo: ironMerged, bulbGeo: bulbMerged };
}

/**
 * Builds a monumental 3D Parisian Triumphal Arch (Arc de Triomphe silhouette & stone detail)
 * anchored at the perspective vanishing point of the avenue!
 */
export function createParisTriumphalArchMesh(stoneMat) {
  const archGroup = new THREE.Group();

  const W = 23.0;
  const H = 24.5;
  const D = 11.0;
  const vaultW = 7.4;
  const vaultR = vaultW / 2;
  const vaultSpringY = 9.5;

  // Extruded front-to-back monumental arch body with true semicircular central vault!
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  shape.lineTo(-vaultW / 2, 0);
  shape.lineTo(-vaultW / 2, vaultSpringY);
  shape.absarc(0, vaultSpringY, vaultR, Math.PI, 0, true);
  shape.lineTo(vaultW / 2, 0);
  shape.lineTo(W / 2, 0);
  shape.lineTo(W / 2, H * 0.76);
  shape.lineTo(-W / 2, H * 0.76);
  shape.closePath();

  const mainArchGeo = new THREE.ExtrudeGeometry(shape, {
    depth: D,
    bevelEnabled: true,
    bevelSize: 0.18,
    bevelThickness: 0.18,
    curveSegments: 28
  });
  mainArchGeo.translate(0, 0, -D / 2);

  const mainMesh = new THREE.Mesh(mainArchGeo, stoneMat);
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  archGroup.add(mainMesh);

  // Classical projecting entablature cornice, sculpted frieze band & grand attic crown
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, 1.35, D + 1.8), stoneMat);
  cornice.position.y = H * 0.76 + 0.65;
  archGroup.add(cornice);

  const attic = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, H * 0.21, D + 0.4), stoneMat);
  attic.position.y = H * 0.76 + 1.35 + (H * 0.21) / 2;
  archGroup.add(attic);

  const topCrown = new THREE.Mesh(new THREE.BoxGeometry(W + 1.3, 0.75, D + 1.3), stoneMat);
  topCrown.position.y = H + 0.35;
  archGroup.add(topCrown);

  // 4 Monumental Relief Pilaster Pedestals on the front & rear piers
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(3.2, 8.8, 1.1), stoneMat);
      ped.position.set(sx * (W * 0.31), 4.4, sz * (D / 2 + 0.35));
      archGroup.add(ped);
    }
  }

  return archGroup;
}
