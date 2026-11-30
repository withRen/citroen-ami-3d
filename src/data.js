export const AMI_PACKS = [
  {
    id: 'my-ami-orange',
    name: 'My Ami Orange',
    badge: 'Signature Edition',
    tagline: 'The zesty urban icon with bright Orange accents and wheel trims.',
    price: '€8,390',
    lease: 'from €29.99 / month',
    swatchPrimary: '#7B889B',
    swatchAccent: '#FF5E1A',
    uiAccent: '#FF5E1A',
    bodyRgb: [123, 136, 155],
    tintStrength: 0.0,
    accentRgb: [255, 98, 24],
    wheelCaps: true
  },
  {
    id: 'my-ami-bleu',
    name: 'My Ami Blue',
    badge: '100% Ëlectric',
    tagline: 'Graphic Cobalt Blue accents inspired by Citroën’s ë-mobility world.',
    price: '€8,390',
    lease: 'from €29.99 / month',
    swatchPrimary: '#788CA4',
    swatchAccent: '#0088DF',
    uiAccent: '#0088DF',
    bodyRgb: [120, 142, 168],
    tintStrength: 0.35,
    accentRgb: [0, 136, 223],
    wheelCaps: true
  },
  {
    id: 'my-ami-khaki',
    name: 'My Ami Khaki',
    badge: 'Adventurer Spirit',
    tagline: 'A mineral Olive-Khaki shade cut out for urban exploring.',
    price: '€8,390',
    lease: 'from €29.99 / month',
    swatchPrimary: '#6F7A63',
    swatchAccent: '#8CA84E',
    uiAccent: '#6F9236',
    bodyRgb: [112, 124, 99],
    tintStrength: 0.88,
    accentRgb: [142, 172, 74],
    wheelCaps: true
  },
  {
    id: 'my-ami-tonic',
    name: 'My Ami Tonic',
    badge: 'High Energy',
    tagline: 'A bold contrast between Graphite bodywork and Lemon-Lime highlights.',
    price: '€8,990',
    lease: 'from €34.99 / month',
    swatchPrimary: '#626B70',
    swatchAccent: '#C9DC14',
    uiAccent: '#9FB300',
    bodyRgb: [96, 106, 112],
    tintStrength: 0.82,
    accentRgb: [212, 230, 22],
    wheelCaps: true
  },
  {
    id: 'my-ami-peps',
    name: 'Ami Night Sepia',
    badge: 'New Colour',
    tagline: 'A warm amber Night Sepia finish paired with tangy Peps stickers.',
    price: '€8,590',
    lease: 'from €32.99 / month',
    swatchPrimary: '#715D52',
    swatchAccent: '#FF8A1F',
    uiAccent: '#EA6B12',
    bodyRgb: [116, 95, 83],
    tintStrength: 0.90,
    accentRgb: [255, 142, 30],
    wheelCaps: true
  },
  {
    id: 'ami-original',
    name: 'Ami Original',
    badge: 'Essential',
    tagline: 'Pure functional design in Blue-Grey on 14-inch steel wheels.',
    price: '€7,990',
    lease: 'from €19.99 / month',
    swatchPrimary: '#7B889B',
    swatchAccent: '#CBD5E1',
    uiAccent: '#475569',
    bodyRgb: [123, 136, 155],
    tintStrength: 0.0,
    accentRgb: [210, 218, 228],
    wheelCaps: false
  }
];

export const CHAPTERS = [
  {
    id: 'hero',
    index: '01',
    label: 'Introduction',
    layout: 'left',
    camera: {
      pos: [3.45, 1.58, 3.65],
      target: [0.0, 0.94, 0.12],
      fov: 36,
      viewOffsetX: -0.14
    },
    carState: {
      doorsOpen: false,
      windowsOpen: false,
      lightsOn: true,
      rolling: false,
      steerAmount: -0.32,
      showBlueprint: false
    }
  },
  {
    id: 'symetrie',
    index: '02',
    label: 'Symmetry & Doors',
    layout: 'right',
    camera: {
      pos: [4.25, 1.52, -1.55],
      target: [0.05, 1.0, -0.05],
      fov: 37,
      viewOffsetX: 0.14
    },
    carState: {
      doorsOpen: true,
      windowsOpen: true,
      lightsOn: true,
      rolling: false,
      steerAmount: 0.0,
      showBlueprint: false
    }
  },
  {
    id: 'agilite',
    index: '03',
    label: 'Ultra-Compact',
    layout: 'left',
    camera: {
      pos: [-3.65, 2.88, 3.55],
      target: [0.0, 0.78, 0.0],
      fov: 39,
      viewOffsetX: -0.13
    },
    carState: {
      doorsOpen: false,
      windowsOpen: false,
      lightsOn: true,
      rolling: false,
      steerAmount: 0.65,
      showBlueprint: true
    }
  },
  {
    id: 'habitacle',
    index: '04',
    label: 'Life on Board',
    layout: 'right',
    camera: {
      pos: [2.32, 1.56, -0.58],
      target: [-0.08, 1.16, 0.34],
      fov: 42,
      viewOffsetX: 0.12
    },
    carState: {
      doorsOpen: true,
      windowsOpen: true,
      lightsOn: true,
      rolling: false,
      steerAmount: -0.25,
      showBlueprint: false
    }
  },
  {
    id: 'energie',
    index: '05',
    label: '220V Charging',
    layout: 'left',
    camera: {
      pos: [-3.42, 1.44, -2.55],
      target: [0.0, 0.96, -0.15],
      fov: 36,
      viewOffsetX: -0.14
    },
    carState: {
      doorsOpen: false,
      windowsOpen: false,
      lightsOn: true,
      rolling: false,
      steerAmount: 0.2,
      showBlueprint: false
    }
  },
  {
    id: 'configurateur',
    index: '06',
    label: 'My Ami Workshop',
    layout: 'center-bottom',
    camera: {
      pos: [3.55, 1.66, 3.35],
      target: [0.0, 0.88, 0.0],
      fov: 38,
      viewOffsetX: 0.0
    },
    carState: {
      doorsOpen: false,
      windowsOpen: false,
      lightsOn: true,
      rolling: false,
      steerAmount: -0.3,
      showBlueprint: false
    }
  }
];

export const CAMERA_PRESETS = {
  hero: { label: '3/4 Front', pos: [3.45, 1.58, 3.65], target: [0.0, 0.94, 0.05], fov: 37 },
  front: { label: 'Front', pos: [0.0, 1.24, 4.55], target: [0.0, 0.98, 0.0], fov: 34 },
  side: { label: 'Side', pos: [4.65, 1.26, 0.0], target: [0.0, 0.98, 0.0], fov: 34 },
  rear: { label: 'Rear', pos: [-2.65, 1.48, -3.95], target: [0.0, 0.96, 0.0], fov: 36 },
  cockpit: { label: 'Interior', pos: [2.15, 1.55, -0.52], target: [-0.08, 1.18, 0.36], fov: 43 },
  top: { label: 'Panoramic Roof', pos: [0.05, 4.85, 1.25], target: [0.0, 0.85, 0.0], fov: 38 }
};

export const HOTSPOTS = [
  {
    id: 'door-driver',
    position: [0.91, 1.06, -0.05],
    normal: [1, 0, 0],
    title: 'Symmetrical Opposite-Hinged Doors',
    subtitle: 'Clever engineering',
    description: 'Both doors are exactly the same part: rear-hinged on the driver’s side for easy access, and conventionally hinged on the passenger side.',
    actionLabel: 'Operate the doors',
    action: 'toggleDoors',
    camera: { pos: [3.55, 1.48, -1.2], target: [0.25, 1.02, -0.05], fov: 37 }
  },
  {
    id: 'window-2cv',
    position: [0.83, 1.45, 0.08],
    normal: [1, 0.2, 0],
    title: '2CV-Heritage Flip-Up Windows',
    subtitle: 'A nod to history',
    description: 'A direct tribute to the legendary 1948 Citroën 2CV: the tempered-glass half side windows flip up in one simple motion.',
    actionLabel: 'Flip the windows',
    action: 'toggleWindows',
    camera: { pos: [2.65, 1.62, 0.65], target: [0.45, 1.36, 0.05], fov: 36 }
  },
  {
    id: 'led-front',
    position: [0.58, 1.04, 1.58],
    normal: [0.2, 0, 1],
    title: 'Expressive LED Signature',
    subtitle: 'Identical front & rear',
    description: 'Only the colour of the LED lamps tells the front (white) from the rear (red), drastically reducing the number of body parts.',
    actionLabel: 'Toggle the LED lights',
    action: 'toggleLights',
    camera: { pos: [1.65, 1.28, 3.65], target: [0.15, 0.98, 1.1], fov: 35 }
  },
  {
    id: 'panoramic-roof',
    position: [0.0, 1.98, 0.02],
    normal: [0, 1, 0],
    title: 'Panoramic Glass Roof',
    subtitle: '360° brightness',
    description: 'Standard on every version, the panoramic roof combines with the wide windscreen and rear window to make up 50% of the upper surface.',
    actionLabel: 'Top-down view',
    action: 'focusOnly',
    camera: { pos: [1.85, 3.65, 2.15], target: [0.0, 1.35, 0.0], fov: 38 }
  },
  {
    id: 'cockpit-dock',
    position: [0.18, 1.29, 0.36],
    normal: [0.4, 0.4, 0.6],
    title: 'Cockpit Digital & My Ami Play',
    subtitle: 'Intuitive connectivity',
    description: 'A monochrome digital display on the column, a clean D / N / R selector and a central dock that turns your smartphone into the dashboard.',
    actionLabel: 'Open & view the cockpit',
    action: 'openCockpit',
    camera: { pos: [2.15, 1.56, -0.52], target: [-0.08, 1.18, 0.36], fov: 43 }
  },
  {
    id: 'wheels-turning',
    position: [0.82, 0.38, 1.13],
    normal: [1, 0.1, 0.4],
    title: 'Record Agility: Ø 7.20 m',
    subtitle: '14" wheels at all 4 corners',
    description: 'With no overhangs, the Citroën Ami has a turning circle of just 7.20 m, enough to U-turn in the narrowest of streets.',
    actionLabel: 'Show the 3D radius',
    action: 'toggleBlueprint',
    camera: { pos: [2.95, 2.25, 3.15], target: [0.0, 0.65, 0.25], fov: 39 }
  }
];
