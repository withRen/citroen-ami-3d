// Titre tagué : chaque lettre est posée, inclinée et cernée séparément pour qu'elles s'imbriquent,
// avec une ombre en relief, des flèches latérales et des coulures.

const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (parent) parent.appendChild(node);
  return node;
}

// [lettre, échelle, rotation en degrés, décalage vertical]
const LETTERS = [
  ['A', 1.42, -10, 8], ['M', 1.12, 5, -4], ['i', 0.98, -6, 6], [' '],
  ['É', 1.06, 7, -2], ['L', 1.2, -8, 10], ['E', 0.9, 6, -6], ['C', 1.08, -5, 4],
  ['T', 1.22, 8, -8], ['R', 0.96, -7, 8], ['i', 1.04, 5, -4], ['Q', 1.1, -6, 2],
  ['U', 1.08, 3, 2], ['E', 1.38, -9, 0]
];

const BASE_SIZE = 150;
const TARGET_WIDTH = 790;

function buildTag(group) {
  group.textContent = '';
  const shadow = el('g', { class: 'mw-tag-shadow' }, group);
  const front = el('g', {}, group);
  let cursor = 0;

  for (const [char, scale = 1, angle = 0, dy = 0] of LETTERS) {
    if (char === ' ') {
      cursor += 34;
      continue;
    }
    const size = BASE_SIZE * scale;
    const letter = el('g', {}, front);
    const outline = el('text', { class: 'mw-tag-outline', 'font-size': size }, letter);
    outline.textContent = char;
    const width = outline.getComputedTextLength() || size * 0.55;
    const place = `translate(${cursor + width / 2} ${dy}) rotate(${angle}) skewX(-9)`;
    letter.setAttribute('transform', place);

    // Trois couches : cerne noir, graisse blanche, remplissage
    for (const cls of ['mw-tag-body', 'mw-tag-fill']) {
      el('text', { class: cls, 'font-size': size }, letter).textContent = char;
    }
    const ghost = el('text', { class: 'mw-tag-outline', 'font-size': size, transform: `translate(9 11) ${place}` }, shadow);
    ghost.textContent = char;

    // Q et U ont besoin d'air pour ne pas se lire « q l »
    cursor += width * 0.96 + (char === 'Q' ? 20 : char === 'U' ? 14 : 0);
  }

  // Ajuste le mot à la largeur voulue et le centre sur le titre
  const scaleX = TARGET_WIDTH / Math.max(1, cursor);
  group.setAttribute('transform', `translate(${450 - TARGET_WIDTH / 2} 208) rotate(-1.6 ${TARGET_WIDTH / 2} 0) scale(${scaleX} ${Math.min(1.12, scaleX)})`);
}

export async function mountLogo(svg) {
  svg.setAttribute('viewBox', '0 0 900 300');
  svg.innerHTML = `
    <path class="mw-logo-splat" d="M452 4l16 22 12-18 4 22 24-8-16 20 18 8-28 6-8 18-12-18-26 10 12-22-20-10 24-4z"/>

    <g class="mw-logo-spikes">
      <path d="M92 150L6 196l50-4-30 44 66-34-10 30 46-46z"/>
      <path d="M806 112l88 22-44 8 40 40-62-20 16 36-54-48z"/>
      <path d="M96 226q150 34 330 20l-14 16 70-18 4 14q170 6 330-36l-24 28 92-52-104 10 22 8q-160 38-318 28l-8-12-52 16q-170 10-300-26z"/>
    </g>

    <g class="mw-logo-heading" transform="translate(450 90) skewX(-14)">
      <text text-anchor="middle" textLength="560" lengthAdjust="spacingAndGlyphs">NOUVELLE <tspan font-size="70">CITROËN</tspan></text>
    </g>

    <g class="mw-tag"></g>

    <path class="mw-logo-drips" d="M196 238v30q0 7 5 7t5-7v-28zM388 248v18q0 5 4 5t4-5v-18zM642 244v34q0 6 5 6t5-6v-36z"/>
  `;

  // La largeur des lettres n'est fiable qu'une fois la police chargée
  try {
    await document.fonts.load(`${BASE_SIZE}px "Sedgwick Ave Display"`, 'AMIÉLECTRQU');
  } catch { /* police de secours */ }
  buildTag(svg.querySelector('.mw-tag'));
}
