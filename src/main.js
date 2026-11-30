import { AmiExperience } from './scene.js?v=32';
import { initMusic, restartMusic } from './music.js?v=2';
import { AMI_PACKS, CAMERA_PRESETS, CHAPTERS, HOTSPOTS } from './data.js?v=16';

const canvas = document.getElementById('webgl-canvas');
const preloader = document.getElementById('preloader');
const preloaderPct = document.getElementById('preloader-pct');
const preloaderStatus = document.getElementById('preloader-status');
const preloaderWordmark = document.getElementById('preloader-wordmark');
const preloaderFillRect = document.getElementById('preloader-fill-rect');
const traceOvalL = document.getElementById('trace-oval-l');
const traceOvalR = document.getElementById('trace-oval-r');
const traceChev1L = document.getElementById('trace-chev1-l');
const traceChev1R = document.getElementById('trace-chev1-r');
const sparkChev1L = document.getElementById('spark-chev1-l');
const sparkChev1R = document.getElementById('spark-chev1-r');
const traceChev2L = document.getElementById('trace-chev2-l');
const traceChev2R = document.getElementById('trace-chev2-r');
const sparkChev2L = document.getElementById('spark-chev2-l');
const sparkChev2R = document.getElementById('spark-chev2-r');

const navPills = Array.from(document.querySelectorAll('.nav-pill'));
const storySections = Array.from(document.querySelectorAll('.story-section'));

// Rig controls
const ctrlCockpit = document.getElementById('ctrl-cockpit');
const ctrlDoors = document.getElementById('ctrl-doors');
const ctrlWindows = document.getElementById('ctrl-windows');
const ctrlLights = document.getElementById('ctrl-lights');
const ctrlRolling = document.getElementById('ctrl-rolling');
const ctrlBlueprint = document.getElementById('ctrl-blueprint');
const ctrlPhoto = document.getElementById('ctrl-photo');

// Mode & Theme buttons
const btnTheme = document.getElementById('btn-theme-toggle');
const themeLabel = document.getElementById('theme-label');
const btnFreeMode = document.getElementById('btn-free-mode');
const freeModeLabel = document.getElementById('free-mode-label');
const freeViewHud = document.getElementById('free-view-hud');
const presetsBar = document.getElementById('camera-presets-bar');
const hotspotsLayer = document.getElementById('hotspots-layer');

// Driving HUD DOM (Need for Speed style 60 FPS vector cluster)
const drivingHud = document.getElementById('driving-hud');
const drivePhaseText = document.getElementById('drive-phase-text');
const driveSpeedGhost = document.getElementById('drive-speed-ghost');
const driveSpeedVal = document.getElementById('drive-speed-val');
const hudSpeedArc = document.getElementById('hud-speed-arc');
const hudSteerBar = document.getElementById('hud-steer-bar');
const hudGearBadge = document.getElementById('hud-gear-badge');
const driveCamPills = document.getElementById('drive-cam-pills');
const btnSteerLeft = document.getElementById('btn-steer-left');
const btnSteerRight = document.getElementById('btn-steer-right');
const btnCycleCam = document.getElementById('btn-cycle-cam');
const btnReturnGarage = document.getElementById('btn-return-garage');

// Cockpit HUD DOM
const cockpitHud = document.getElementById('cockpit-hud');
const cockpitGazeBar = document.getElementById('cockpit-gaze-bar');
const btnExitCockpit = document.getElementById('btn-exit-cockpit');

// Hotspot card
const hotspotCard = document.getElementById('hotspot-card');
const hotspotClose = document.getElementById('hotspot-close');
const hotspotSub = document.getElementById('hotspot-sub');
const hotspotTitle = document.getElementById('hotspot-title');
const hotspotDesc = document.getElementById('hotspot-desc');
const hotspotAction = document.getElementById('hotspot-action');

// Configurator DOM
const configSwatches = document.getElementById('config-swatches');
const configPackName = document.getElementById('config-pack-name');
const configPackTagline = document.getElementById('config-pack-tagline');
const configPackBadge = document.getElementById('config-pack-badge');
const configPackPrice = document.getElementById('config-pack-price');
const configPackLease = document.getElementById('config-pack-lease');
const chkWheelcaps = document.getElementById('chk-wheelcaps');
const configAnglePills = document.getElementById('config-angle-pills');

// Specs Modal & Intro Cinematic DOM
const btnReplayIntro = document.getElementById('btn-replay-intro');
const btnSkipIntro = document.getElementById('btn-skip-intro');
const mwIntroHud = document.getElementById('mw-intro-hud');
const mwIntroTitle = document.getElementById('mw-intro-title');
const btnSpecsModal = document.getElementById('btn-specs-modal');
const specsModal = document.getElementById('specs-modal');
const specsBackdrop = document.getElementById('specs-backdrop');
const specsClose = document.getElementById('specs-close');

const hotspotElements = new Map();
let activeHotspot = null;
let lastScrollProgress = 0;

// Symmetric Citroën Double-Chevron Laser-Tracing Preloader Controller
// Uses clamped per-frame delta so heavy WebGL/PBR initialization never skips a single frame of the chevron tracing!
let rawLoadRatio = 0.08;
let modelReady = false;
let displayedPct = 0;
let revealTriggered = false;
let ceremonyElapsedMs = 0;
let lastPreloaderTick = performance.now();
const MIN_CEREMONY_MS = 2150;

function smoothRange(val, min, max) {
  const t = Math.max(0, Math.min(1, (val - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function updateSymmetricTrace(strokeL, strokeR, sparkL, sparkR, progress) {
  const offset = (100 - progress * 100).toFixed(2);
  if (strokeL) strokeL.style.strokeDashoffset = offset;
  if (strokeR) strokeR.style.strokeDashoffset = offset;

  if (sparkL && sparkR) {
    const sparkOffset = (9 - progress * 100).toFixed(2);
    const sparkOpacity = (progress > 0.02 && progress < 0.98)
      ? Math.sin(progress * Math.PI).toFixed(3)
      : '0';
    sparkL.style.strokeDashoffset = sparkOffset;
    sparkR.style.strokeDashoffset = sparkOffset;
    sparkL.style.opacity = sparkOpacity;
    sparkR.style.opacity = sparkOpacity;
  }
}

// L'animation de chargement ne démarre qu'avec la musique (voir music.js)
let musicGateOpen = false;
const preloaderStart = document.getElementById('preloader-start');
initMusic({
  onReady: () => {
    musicGateOpen = true;
    if (preloaderStart) preloaderStart.hidden = true;
  },
  onBlocked: () => {
    if (preloaderStart) preloaderStart.hidden = false;
  }
});

function updatePreloaderFrame(now = performance.now()) {
  if (revealTriggered) return;

  if (!musicGateOpen) {
    lastPreloaderTick = now;
    requestAnimationFrame(updatePreloaderFrame);
    return;
  }

  const frameDt = Math.max(0, Math.min(34, now - lastPreloaderTick));
  lastPreloaderTick = now;
  ceremonyElapsedMs += frameDt;

  const timeCap = Math.min(1, ceremonyElapsedMs / MIN_CEREMONY_MS);
  const easedTime = timeCap < 0.5
    ? 2 * timeCap * timeCap
    : 1 - Math.pow(-2 * timeCap + 2, 2) / 2;

  const targetPct = modelReady
    ? easedTime * 100
    : Math.min(88, Math.max(easedTime * 88, rawLoadRatio * 45));

  displayedPct += (targetPct - displayedPct) * 0.22;
  if (modelReady && timeCap >= 1 && displayedPct > 99.3) {
    displayedPct = 100;
  }

  const p = displayedPct / 100;
  const rounded = Math.round(displayedPct);
  if (preloaderPct) preloaderPct.textContent = `${String(rounded).padStart(2, '0')}%`;

  // Phase 1 (0% -> 52%): Lower Chevron traces symmetrically from center -> wings -> apex
  const pChev1 = smoothRange(p, 0.0, 0.52);
  updateSymmetricTrace(traceChev1L, traceChev1R, sparkChev1L, sparkChev1R, pChev1);

  // Phase 2 (26% -> 78%): Upper Chevron traces symmetrically right above Chevron 1
  const pChev2 = smoothRange(p, 0.26, 0.78);
  updateSymmetricTrace(traceChev2L, traceChev2R, sparkChev2L, sparkChev2R, pChev2);

  // Outer Citroën Oval (18% -> 86%): Traces symmetrically from 6h around both flanks to 12h
  const pOval = smoothRange(p, 0.18, 0.86);
  updateSymmetricTrace(traceOvalL, traceOvalR, null, null, pOval);

  // Phase 3 (72% -> 99%): Crisp white solid wipe rises smoothly through both traced chevrons
  const pFill = smoothRange(p, 0.72, 0.99);
  if (preloaderFillRect) {
    const fillY = 178 - pFill * 116;
    preloaderFillRect.setAttribute('y', fillY.toFixed(2));
  }

  // Wordmark subtle reveal in sync with tracing
  if (preloaderWordmark) {
    preloaderWordmark.style.opacity = (0.18 + p * 0.82).toFixed(3);
  }

  if (displayedPct >= 100 && modelReady) {
    revealTriggered = true;
    preloader.classList.add('ignited');
    window.scrollTo(0, 0);
    // Start the Need for Speed: Most Wanted entrance right as the obsidian curtain opens!
    if (experience) {
      experience.playMostWantedIntro();
    }
    setTimeout(() => {
      preloader.classList.add('loaded');
    }, 260);
    return;
  }

  requestAnimationFrame(updatePreloaderFrame);
}
requestAnimationFrame(updatePreloaderFrame);

let experience = null;

experience = new AmiExperience(canvas, {
  onProgress: (ratio) => {
    rawLoadRatio = Math.max(rawLoadRatio, ratio);
  },
  onLoaded: () => {
    rawLoadRatio = 1;
    modelReady = true;
  },
  onError: (err) => {
    console.error('Error loading Citroën Ami GLB:', err);
    revealTriggered = true;
    if (preloaderStatus) preloaderStatus.textContent = '3D MODEL FAILED TO LOAD';
  },
  onStateChange: (state, pack) => {
    if (ctrlCockpit && experience) ctrlCockpit.classList.toggle('active', experience.cockpitMode);
    ctrlDoors.classList.toggle('active', state.doorsOpen);
    ctrlWindows.classList.toggle('active', state.windowsOpen);
    ctrlLights.classList.toggle('active', state.lightsOn);
    ctrlRolling.classList.toggle('active', state.rolling);
    ctrlBlueprint.classList.toggle('active', state.showBlueprint);
    chkWheelcaps.checked = state.wheelCaps;

    if (pack) {
      updateConfiguratorUI(pack);
    }
  },
  onCockpitChange: (inCockpit) => {
    document.body.classList.toggle('cockpit-mode-active', inCockpit);
    if (cockpitHud) cockpitHud.classList.toggle('hidden', !inCockpit);
    if (ctrlCockpit) ctrlCockpit.classList.toggle('active', inCockpit);

    if (inCockpit) {
      setActiveDriveCamPill('cockpit');
    }
  },
  onIntroStateChange: ({ active, showTitle }) => {
    document.body.classList.toggle('intro-cinematic-active', active);
    if (mwIntroHud) mwIntroHud.setAttribute('aria-hidden', String(!active));
    if (mwIntroTitle) mwIntroTitle.classList.toggle('is-visible', Boolean(active && showTitle));
    if (!active) {
      computeScrollProgress();
    }
  },
  onDriveModeUpdate: (envMode, speedKmh) => {
    const active = envMode !== 'GARAGE_IDLE';
    document.body.classList.toggle('driving-mode-active', active);
    drivingHud.classList.toggle('hidden', !active);

    const showCams = envMode === 'CITY_CRUISE' || (experience && experience.cockpitMode);
    driveCamPills.classList.toggle('is-cam-hidden', !showCams);

    if (envMode === 'EXITING_GARAGE') {
      ignitionSweepStartMs = performance.now();
    }
    if (envMode === 'CITY_CRUISE' && !(experience && experience.cockpitMode)) {
      setActiveDriveCamPill('street');
    }
    handleDrivePhaseTransition(envMode);
    updateDriveHudTelemetry({ envMode, speedFloat: speedKmh, speedKmh, steer: 0, accel: 0, steerLeft: false, steerRight: false });
  },
  onDriveTelemetry: (telemetry) => {
    updateDriveHudTelemetry(telemetry);
  },
  onHotspotsProjected: (projectedList) => {
    for (const item of projectedList) {
      const el = hotspotElements.get(item.id);
      if (!el) continue;
      if (!item.visible) {
        el.style.display = 'none';
      } else {
        el.style.display = 'grid';
        el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0)`;
        el.dataset.occluded = item.occluded ? 'true' : 'false';
      }
    }
  }
});

function buildConfiguratorUI() {
  configSwatches.innerHTML = '';
  for (const pack of AMI_PACKS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn';
    btn.dataset.packId = pack.id;
    const shortName = pack.name.replace(/^My Ami\s+/i, '').replace(/^Ami\s+/i, '');
    btn.innerHTML = `
      <span class="swatch-duo" style="background: linear-gradient(135deg, ${pack.swatchPrimary} 52%, ${pack.swatchAccent} 52%);"></span>
      <span class="swatch-label">${shortName}</span>
    `;
    btn.addEventListener('click', () => {
      experience.setPack(pack.id);
    });
    configSwatches.appendChild(btn);
  }

  // Camera angle presets in configurator & free view HUD (pure automotive SVG icons)
  const PRESET_ICONS = {
    hero: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16V11.2L7.5 6.5h8L19 10l1.5 1.5V16H4z"/><path d="M12.5 6.5V16M4 11.4h16"/><circle cx="7.5" cy="17" r="2.1"/><circle cx="16.5" cy="17" r="2.1"/></svg>`,
    front: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5.5" width="14" height="11.5" rx="2.5"/><path d="M5 11h14M10.5 8.5L12 7.2l1.5 1.3"/><circle cx="8.2" cy="14" r="1.1"/><circle cx="15.8" cy="14" r="1.1"/><path d="M6.5 17v2.2M17.5 17v2.2"/></svg>`,
    side: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 16v-4.2L6.2 6.5h11.6l2.7 5.3V16h-2.1m-10.8 0H5.6m3.9 0h5"/><path d="M5.2 11.8h13.6M12 6.5v9.5"/><circle cx="7.5" cy="16.2" r="2.2"/><circle cx="16.5" cy="16.2" r="2.2"/></svg>`,
    rear: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5.5" width="14" height="11.5" rx="2.5"/><path d="M5 10.5h14"/><circle cx="8.2" cy="13.8" r="1" fill="currentColor"/><circle cx="15.8" cy="13.8" r="1" fill="currentColor"/><path d="M6.5 17v2.2M17.5 17v2.2"/></svg>`,
    cockpit: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.3"/><path d="M12 14.3v6M9.8 11.2L3.8 9.5M14.2 11.2l6-1.7"/></svg>`,
    top: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="3.5" width="11" height="17" rx="3"/><rect x="8.5" y="7" width="7" height="10" rx="1"/><path d="M5 7h1.5M17.5 7H19M5 17h1.5M17.5 17H19"/></svg>`
  };

  presetsBar.innerHTML = '';
  configAnglePills.innerHTML = '';

  Object.entries(CAMERA_PRESETS).forEach(([key, spec], idx) => {
    const iconSvg = PRESET_ICONS[key] || PRESET_ICONS.hero;

    const hudBtn = document.createElement('button');
    hudBtn.type = 'button';
    hudBtn.className = `preset-pill cam-icon-btn ${idx === 0 ? 'active' : ''}`;
    hudBtn.dataset.tooltip = spec.label;
    hudBtn.setAttribute('aria-label', spec.label);
    hudBtn.innerHTML = iconSvg;
    hudBtn.addEventListener('click', () => {
      presetsBar.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));
      hudBtn.classList.add('active');
      if (key === 'cockpit') {
        experience.setCockpitMode(true);
      } else {
        experience.flyToCamera(spec);
      }
    });
    presetsBar.appendChild(hudBtn);

    const cfgBtn = document.createElement('button');
    cfgBtn.type = 'button';
    cfgBtn.className = 'mini-cam-btn cam-icon-btn cam-tooltip-top';
    cfgBtn.dataset.tooltip = spec.label;
    cfgBtn.setAttribute('aria-label', spec.label);
    cfgBtn.innerHTML = iconSvg;
    cfgBtn.addEventListener('click', () => {
      if (key === 'cockpit') {
        experience.setCockpitMode(true);
      } else {
        experience.flyToCamera(spec);
      }
    });
    configAnglePills.appendChild(cfgBtn);
  });

  // 3D Hotspots DOM markers
  hotspotsLayer.innerHTML = '';
  for (const hs of HOTSPOTS) {
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'hotspot-pin';
    pin.title = hs.title;
    pin.textContent = '+';
    pin.addEventListener('click', () => openHotspot(hs));
    hotspotsLayer.appendChild(pin);
    hotspotElements.set(hs.id, pin);
  }

  updateConfiguratorUI(AMI_PACKS[0]);
}

function updateConfiguratorUI(pack) {
  configPackName.textContent = pack.name;
  configPackTagline.textContent = pack.tagline;
  configPackBadge.textContent = pack.badge;
  configPackPrice.textContent = pack.price;
  configPackLease.textContent = `or ${pack.lease}`;

  configSwatches.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.packId === pack.id);
  });
}

function openHotspot(hs) {
  activeHotspot = hs;
  hotspotSub.textContent = hs.subtitle;
  hotspotTitle.textContent = hs.title;
  hotspotDesc.textContent = hs.description;
  hotspotAction.textContent = hs.actionLabel;
  hotspotCard.classList.remove('hidden');

  if (hs.action === 'openCockpit') {
    experience.toggleDoors(true);
  }
  experience.flyToCamera(hs.camera);
}

hotspotAction.addEventListener('click', () => {
  if (!activeHotspot) return;
  switch (activeHotspot.action) {
    case 'toggleDoors':
      experience.toggleDoors();
      break;
    case 'toggleWindows':
      experience.toggleWindows();
      break;
    case 'toggleLights':
      experience.toggleLights();
      break;
    case 'toggleBlueprint':
      experience.toggleBlueprint();
      break;
    case 'openCockpit':
      hotspotCard.classList.add('hidden');
      experience.setCockpitMode(true);
      break;
    default:
      experience.flyToCamera(activeHotspot.camera);
  }
});

hotspotClose.addEventListener('click', () => {
  hotspotCard.classList.add('hidden');
  activeHotspot = null;
});

function setFreeModeUI(enabled) {
  document.body.classList.toggle('free-mode-active', enabled);
  freeViewHud.classList.toggle('hidden', !enabled);
  freeViewHud.setAttribute('aria-hidden', String(!enabled));
  freeModeLabel.textContent = enabled ? 'Close 360°' : '360° View';
  if (!enabled) {
    hotspotCard.classList.add('hidden');
  }
  experience.setFreeMode(enabled);
}

btnFreeMode.addEventListener('click', () => {
  setFreeModeUI(!experience.freeMode);
});

document.querySelectorAll('[data-trigger-free]').forEach((btn) => {
  btn.addEventListener('click', () => setFreeModeUI(true));
});

document.querySelectorAll('[data-trigger-drive]').forEach((btn) => {
  btn.addEventListener('click', () => experience.toggleRolling(true));
});

document.querySelectorAll('[data-trigger-cockpit]').forEach((btn) => {
  btn.addEventListener('click', () => experience.setCockpitMode(true));
});

const COCKPIT_GAZES = {
  forward: { yaw: -0.05, pitch: -0.15, fov: 64 },
  gps: { yaw: -0.52, pitch: -0.24, fov: 56 },
  roof: { yaw: -0.04, pitch: 0.62, fov: 68 },
  dnr: { yaw: 0.64, pitch: -0.44, fov: 58 }
};

if (cockpitGazeBar) {
  cockpitGazeBar.querySelectorAll('[data-gaze]').forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      cockpitGazeBar.querySelectorAll('[data-gaze]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const gazeIdx = btn.dataset.gazeIdx ?? idx;
      cockpitGazeBar.style.setProperty('--active-idx', String(gazeIdx));
      const g = COCKPIT_GAZES[btn.dataset.gaze];
      if (g) experience.setCockpitGaze(g.yaw, g.pitch, g.fov);
    });
  });
}

if (btnExitCockpit) {
  btnExitCockpit.addEventListener('click', () => experience.setCockpitMode(false));
}

// 60 FPS Need for Speed Telemetry, Ceremonial Sweep & G-Force Sway State
const DRIVE_CAM_ORDER = ['street', 'chase', 'side', 'cockpit'];
let activeDriveCamKey = 'street';
let ignitionSweepStartMs = 0;
let phaseHideTimer = null;
let lastHudGear = 'D';
let hudSwayX = 0;
let hudSwayY = 0;
let smoothArcSpeed = 0;

function setActiveDriveCamPill(camKey) {
  activeDriveCamKey = camKey;
  const idx = Math.max(0, DRIVE_CAM_ORDER.indexOf(camKey));
  driveCamPills.style.setProperty('--active-idx', String(idx));
  driveCamPills.querySelectorAll('.drive-cam-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.driveCam === camKey);
  });
}

function handleDrivePhaseTransition(envMode) {
  if (phaseHideTimer) {
    clearTimeout(phaseHideTimer);
    phaseHideTimer = null;
  }
  if (!drivePhaseText) return;

  if (envMode === 'EXITING_GARAGE') {
    drivePhaseText.textContent = 'LEAVING THE WORKSHOP';
    drivePhaseText.classList.add('is-visible');
  } else if (envMode === 'CITY_CRUISE') {
    drivePhaseText.textContent = 'CITY DRIVE';
    drivePhaseText.classList.add('is-visible');
    phaseHideTimer = setTimeout(() => {
      drivePhaseText.classList.remove('is-visible');
    }, 1500);
  } else if (envMode === 'ENTERING_GARAGE') {
    drivePhaseText.textContent = 'BACK TO THE WORKSHOP';
    drivePhaseText.classList.add('is-visible');
  } else {
    drivePhaseText.classList.remove('is-visible');
  }
}

function updateDriveHudTelemetry({ envMode, speedFloat = 0, speedKmh = 0, steer = 0, accel = 0, steerLeft = false, steerRight = false }) {
  // 1. 3-digit ghost-zero digital speed readout (000 -> 045)
  const clampedInt = Math.max(0, Math.min(45, Math.round(speedFloat)));
  if (driveSpeedGhost && driveSpeedVal) {
    if (clampedInt === 0) {
      driveSpeedGhost.textContent = '00';
      driveSpeedVal.textContent = '0';
    } else if (clampedInt < 10) {
      driveSpeedGhost.textContent = '00';
      driveSpeedVal.textContent = String(clampedInt);
    } else {
      driveSpeedGhost.textContent = '0';
      driveSpeedVal.textContent = String(clampedInt);
    }
  }

  // 2. Smooth 60 FPS radial arc sweep + ceremonial 680ms ignition check
  smoothArcSpeed += (speedFloat - smoothArcSpeed) * 0.24;
  let arcPct = Math.max(0, Math.min(1, smoothArcSpeed / 45));
  const sinceIgnition = performance.now() - ignitionSweepStartMs;
  if (ignitionSweepStartMs > 0 && sinceIgnition < 720) {
    const t = sinceIgnition / 720;
    if (t < 0.46) {
      arcPct = Math.sin((t / 0.46) * (Math.PI * 0.5));
    } else {
      const settle = (t - 0.46) / 0.54;
      const ease = 1 - Math.pow(1 - settle, 3);
      arcPct = 1 + (arcPct - 1) * ease;
    }
  }
  if (hudSpeedArc) {
    hudSpeedArc.style.strokeDashoffset = (100 - arcPct * 100).toFixed(2);
  }

  // 3. Kinetic gear indicator ('D' vs 'N' when coming to a stop in garage)
  const targetGear = (envMode === 'ENTERING_GARAGE' && clampedInt <= 2) ? 'N' : 'D';
  if (hudGearBadge && targetGear !== lastHudGear) {
    lastHudGear = targetGear;
    hudGearBadge.textContent = targetGear;
    hudGearBadge.classList.toggle('is-neutral', targetGear === 'N');
    hudGearBadge.classList.remove('shift-pulse');
    void hudGearBadge.offsetWidth;
    hudGearBadge.classList.add('shift-pulse');
  }

  // 4. Lateral steering micro-bar & live G-force HUD float
  if (hudSteerBar) {
    const center = 88 - Math.max(-1, Math.min(1, steer)) * 18;
    hudSteerBar.setAttribute('x1', (center - 6).toFixed(1));
    hudSteerBar.setAttribute('x2', (center + 6).toFixed(1));
  }

  const goalSwayX = Math.max(-8, Math.min(8, -steer * 7.5));
  const goalSwayY = Math.max(-4, Math.min(4, accel * 0.55));
  hudSwayX += (goalSwayX - hudSwayX) * 0.16;
  hudSwayY += (goalSwayY - hudSwayY) * 0.16;
  if (drivingHud) {
    drivingHud.style.setProperty('--hud-sway-x', `${hudSwayX.toFixed(2)}px`);
    drivingHud.style.setProperty('--hud-sway-y', `${hudSwayY.toFixed(2)}px`);
  }

  // 5. Live tactile keycap highlight for keyboard & pointer steering
  if (btnSteerLeft) btnSteerLeft.classList.toggle('is-pressed', Boolean(steerLeft));
  if (btnSteerRight) btnSteerRight.classList.toggle('is-pressed', Boolean(steerRight));
}

const DRIVE_CAMERAS = {
  street: { pos: [1.85, 1.34, -4.85], target: [0.0, 1.16, 3.2], fov: 46 },
  chase: { pos: [0.0, 1.38, -5.05], target: [0.0, 1.18, 3.8], fov: 47 },
  side: { pos: [3.65, 1.18, 4.05], target: [0.0, 1.06, 0.0], fov: 43 },
  cockpit: { pos: [2.05, 1.54, -0.45], target: [-0.05, 1.16, 0.85], fov: 44 }
};

function selectDriveCamera(camKey) {
  setActiveDriveCamPill(camKey);
  if (camKey === 'cockpit') {
    experience.setCockpitMode(true);
  } else {
    const spec = DRIVE_CAMERAS[camKey];
    if (spec) experience.flyToCamera(spec);
  }
}

driveCamPills.querySelectorAll('[data-drive-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectDriveCamera(btn.dataset.driveCam);
  });
});

if (btnCycleCam) {
  btnCycleCam.addEventListener('click', () => {
    const nextIdx = (DRIVE_CAM_ORDER.indexOf(activeDriveCamKey) + 1) % DRIVE_CAM_ORDER.length;
    selectDriveCamera(DRIVE_CAM_ORDER[nextIdx]);
  });
}

function bindHoldButton(btn, steerVal) {
  const start = (e) => {
    e.preventDefault();
    experience.setExternalSteerInput(steerVal);
  };
  const stop = () => experience.setExternalSteerInput(0);
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
}

bindHoldButton(btnSteerLeft, -1);
bindHoldButton(btnSteerRight, 1);

btnReturnGarage.addEventListener('click', () => {
  experience.toggleRolling(false);
});

// 3 Photorealistic Lighting Moods: Golden Hour -> Plein Jour -> Nuit Pluvieuse
const MOOD_CYCLE = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'night', label: 'Rainy Night' },
  { id: 'day', label: 'Daylight' }
];
let moodIndex = 0;

btnTheme.addEventListener('click', () => {
  moodIndex = (moodIndex + 1) % MOOD_CYCLE.length;
  const next = MOOD_CYCLE[moodIndex];
  document.documentElement.setAttribute('data-theme', next.id);
  themeLabel.textContent = next.label;
  experience.setLightingMood(next.id);
});

// Mechanical Dock Controls
if (ctrlCockpit) {
  ctrlCockpit.addEventListener('click', () => experience.setCockpitMode(!experience.cockpitMode));
}
ctrlDoors.addEventListener('click', () => experience.toggleDoors());
ctrlWindows.addEventListener('click', () => experience.toggleWindows());
ctrlLights.addEventListener('click', () => experience.toggleLights());
ctrlRolling.addEventListener('click', () => experience.toggleRolling());
ctrlBlueprint.addEventListener('click', () => experience.toggleBlueprint());

ctrlPhoto.addEventListener('click', () => {
  const dataUrl = experience.captureScreenshot();
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `citroen-ami-${experience.state.packId}.png`;
  a.click();
});

chkWheelcaps.addEventListener('change', (e) => {
  experience.setWheelCaps(e.target.checked);
});

// Inline chapter action buttons
document.querySelectorAll('[data-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.action;
    if (act === 'doors') experience.toggleDoors();
    if (act === 'windows') experience.toggleWindows();
    if (act === 'blueprint') experience.toggleBlueprint();
  });
});

// Top Chapter Nav Jump
navPills.forEach((pill) => {
  pill.addEventListener('click', () => {
    const idx = Number(pill.dataset.chapter);
    if (experience.freeMode) setFreeModeUI(false);
    const targetSec = storySections[idx];
    if (targetSec) {
      targetSec.scrollIntoView({ behavior: 'smooth' });
    }
  });
});

if (btnReplayIntro) {
  btnReplayIntro.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (experience) {
      experience.playMostWantedIntro();
      restartMusic();
    }
  });
}

if (btnSkipIntro) {
  btnSkipIntro.addEventListener('click', () => {
    if (experience) experience.skipMostWantedIntro();
  });
}

// Specs Modal
btnSpecsModal.addEventListener('click', () => specsModal.classList.remove('hidden'));
specsClose.addEventListener('click', () => specsModal.classList.add('hidden'));
specsBackdrop.addEventListener('click', () => specsModal.classList.add('hidden'));
window.addEventListener('keydown', (e) => {
  if (experience && experience.intro && experience.intro.active && (e.code === 'Space' || e.key === 'Escape' || e.key === 'Enter')) {
    e.preventDefault();
    experience.skipMostWantedIntro();
    return;
  }

  if (e.code === 'KeyC' && experience && experience.worldEnv.mode === 'CITY_CRUISE') {
    const nextIdx = (DRIVE_CAM_ORDER.indexOf(activeDriveCamKey) + 1) % DRIVE_CAM_ORDER.length;
    selectDriveCamera(DRIVE_CAM_ORDER[nextIdx]);
    if (btnCycleCam) {
      btnCycleCam.classList.add('is-pressed');
      setTimeout(() => btnCycleCam.classList.remove('is-pressed'), 140);
    }
  }

  if (e.key === 'Escape') {
    if (!specsModal.classList.contains('hidden')) {
      specsModal.classList.add('hidden');
      return;
    }
    if (experience && experience.freeMode && !hotspotCard.classList.contains('hidden')) {
      hotspotCard.classList.add('hidden');
      return;
    }
    if (experience && experience.worldEnv.isDrivingOrTransitioning()) {
      experience.toggleRolling(false);
      return;
    }
    if (experience && experience.cockpitMode) {
      experience.setCockpitMode(false);
    }
  }
});

// Continuous Scroll Progress Calculation across Chapters
function computeScrollProgress() {
  if (experience.freeMode) return;

  const scrollY = window.scrollY;
  const vh = window.innerHeight || 1;

  // Map scroll position smoothly across section centers
  let continuousIndex = 0;
  for (let i = 0; i < storySections.length - 1; i++) {
    const topA = storySections[i].offsetTop;
    const topB = storySections[i + 1].offsetTop;
    const span = Math.max(1, topB - topA);
    if (scrollY >= topA && scrollY <= topB) {
      continuousIndex = i + (scrollY - topA) / span;
      break;
    } else if (scrollY > topB) {
      continuousIndex = i + 1;
    }
  }

  const delta = continuousIndex - lastScrollProgress;
  lastScrollProgress = continuousIndex;
  experience.setScrollProgress(continuousIndex, delta);

  // Highlight active chapter pill
  const activeIdx = Math.min(CHAPTERS.length - 1, Math.round(continuousIndex));
  navPills.forEach((p, idx) => p.classList.toggle('active', idx === activeIdx));
}

window.addEventListener('scroll', computeScrollProgress, { passive: true });
window.addEventListener('resize', computeScrollProgress);

buildConfiguratorUI();
experience.start();
experience.loadModel('./models/citroen-ami.glb');
