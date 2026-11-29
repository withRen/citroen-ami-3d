export const AMI_PACKS = [
  {
    id: 'my-ami-orange',
    name: 'My Ami Orange',
    badge: 'Édition Signature',
    tagline: 'L’icône urbaine vitaminée aux gélules et enjoliveurs Orange vif.',
    price: '8 390 €',
    lease: 'dès 29,99 € / mois',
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
    name: 'My Ami Bleu',
    badge: '100% Ëlectrique',
    tagline: 'Accents Bleu Cobalt graphiques inspirés de l’univers ë-mobilité Citroën.',
    price: '8 390 €',
    lease: 'dès 29,99 € / mois',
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
    badge: 'Esprit Baroudeur',
    tagline: 'Teinte minérale Olive-Khaki taillée pour l’exploration urbaine.',
    price: '8 390 €',
    lease: 'dès 29,99 € / mois',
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
    badge: 'Haute Énergie',
    tagline: 'Contraste audacieux entre carrosserie Graphite et ponctuations Citron-Lime.',
    price: '8 990 €',
    lease: 'dès 34,99 € / mois',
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
    badge: 'Nouvelle Teinte',
    tagline: 'Robe chaude Night Sepia ambrée associée aux stickers acidulés Peps.',
    price: '8 590 €',
    lease: 'dès 32,99 € / mois',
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
    name: 'Ami Originale',
    badge: 'Essentielle',
    tagline: 'La pureté du design fonctionnel Bleu-Gris sur jantes acier 14 pouces.',
    price: '7 990 €',
    lease: 'dès 19,99 € / mois',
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
    label: 'Symétrie & Portes',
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
    label: 'Ultra-Compacité',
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
    label: 'Vie à Bord',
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
    label: 'Recharge 220V',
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
    label: 'Atelier My Ami',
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
  hero: { label: '3/4 Avant', pos: [3.45, 1.58, 3.65], target: [0.0, 0.94, 0.05], fov: 37 },
  front: { label: 'Face Avant', pos: [0.0, 1.24, 4.55], target: [0.0, 0.98, 0.0], fov: 34 },
  side: { label: 'Profil', pos: [4.65, 1.26, 0.0], target: [0.0, 0.98, 0.0], fov: 34 },
  rear: { label: 'Arrière', pos: [-2.65, 1.48, -3.95], target: [0.0, 0.96, 0.0], fov: 36 },
  cockpit: { label: 'Habitacle', pos: [2.15, 1.55, -0.52], target: [-0.08, 1.18, 0.36], fov: 43 },
  top: { label: 'Toit Panoramique', pos: [0.05, 4.85, 1.25], target: [0.0, 0.85, 0.0], fov: 38 }
};

export const HOTSPOTS = [
  {
    id: 'door-driver',
    position: [0.91, 1.06, -0.05],
    normal: [1, 0, 0],
    title: 'Portes Antagonistes Symétriques',
    subtitle: 'Ingénierie maline',
    description: 'Les deux portes sont strictement identiques : ouverture inversée à charnière arrière côté conducteur pour un accès dégagé, et classique côté passager.',
    actionLabel: 'Actionner les portes',
    action: 'toggleDoors',
    camera: { pos: [3.55, 1.48, -1.2], target: [0.25, 1.02, -0.05], fov: 37 }
  },
  {
    id: 'window-2cv',
    position: [0.83, 1.45, 0.08],
    normal: [1, 0.2, 0],
    title: 'Vitres Battantes Héritage 2CV',
    subtitle: 'Clin d’œil historique',
    description: 'Hommage direct à la mythique Citroën 2CV de 1948 : les demi-vitres latérales en verre trempé basculent vers le haut d’un geste simple.',
    actionLabel: 'Basculer les vitres',
    action: 'toggleWindows',
    camera: { pos: [2.65, 1.62, 0.65], target: [0.45, 1.36, 0.05], fov: 36 }
  },
  {
    id: 'led-front',
    position: [0.58, 1.04, 1.58],
    normal: [0.2, 0, 1],
    title: 'Signature LED Expressive',
    subtitle: 'Avant & Arrière identiques',
    description: 'Seule la couleur des optiques LED différencie la proue (blanc) de la poupe (rouge), réduisant drastiquement le nombre de pièces de carrosserie.',
    actionLabel: 'Commuter les feux LED',
    action: 'toggleLights',
    camera: { pos: [1.65, 1.28, 3.65], target: [0.15, 0.98, 1.1], fov: 35 }
  },
  {
    id: 'panoramic-roof',
    position: [0.0, 1.98, 0.02],
    normal: [0, 1, 0],
    title: 'Toit Vitré Panoramique',
    subtitle: 'Luminosité à 360°',
    description: 'De série sur toutes les versions, le toit panoramique s’associe au large pare-brise et à la lunette arrière pour représenter 50 % de la surface haute.',
    actionLabel: 'Vue zénithale',
    action: 'focusOnly',
    camera: { pos: [1.85, 3.65, 2.15], target: [0.0, 1.35, 0.0], fov: 38 }
  },
  {
    id: 'cockpit-dock',
    position: [0.18, 1.29, 0.36],
    normal: [0.4, 0.4, 0.6],
    title: 'Cockpit Digital & My Ami Play',
    subtitle: 'Connectivité intuitive',
    description: 'Compteur numérique monochrome sur la colonne, sélecteur D / N / R épuré et station d’accueil centrale transformant votre smartphone en tableau de bord.',
    actionLabel: 'Ouvrir & voir le cockpit',
    action: 'openCockpit',
    camera: { pos: [2.15, 1.56, -0.52], target: [-0.08, 1.18, 0.36], fov: 43 }
  },
  {
    id: 'wheels-turning',
    position: [0.82, 0.38, 1.13],
    normal: [1, 0.1, 0.4],
    title: 'Agilité Record : Ø 7,20 m',
    subtitle: 'Roues 14" aux 4 coins',
    description: 'Sans porte-à-faux, Citroën Ami affiche un diamètre de braquage de seulement 7,20 m pour faire demi-tour dans les ruelles les plus étroites.',
    actionLabel: 'Afficher le rayon 3D',
    action: 'toggleBlueprint',
    camera: { pos: [2.95, 2.25, 3.15], target: [0.0, 0.65, 0.25], fov: 39 }
  }
];
