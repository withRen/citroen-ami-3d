// Interface « jeu de course 2005 » : titre tagué, menu principal en carrousel et invites clavier.
// Les actions passent par les boutons existants de la page, qui restent la source de vérité.

import { mountLogo } from './mwLogo.js?v=2';

const $ = (id) => document.getElementById(id);

// Silhouettes pleines, dessinées pour ce site
const CAR_FRONT = '<path d="M13 22l5-11q1-3 5-3h18q4 0 5 3l5 11 4 3q2 2 2 5v13h-6v5q0 2-2 2h-5q-2 0-2-2v-5H22v5q0 2-2 2h-5q-2 0-2-2v-5H7V30q0-3 2-5zm6 0h26l-4-9H23zm-5 8v6h10v-4zm36 0l-10 2v4h10z"/>';
const CAR_SIDE = '<path d="M5 40V30l7-3 9-12h23l10 12 7 3v10h-6a7 7 0 0 0-14 0H23a7 7 0 0 0-14 0zm18-13h9v-8h-5zm13 0h13l-7-8h-6z"/><circle cx="16" cy="41" r="5"/><circle cx="48" cy="41" r="5"/>';

const ICONS = {
  race: `<path d="M20 2l6 6 6-7 6 7 6-6-2 11H22z"/><g transform="translate(0 9)">${CAR_FRONT}</g>`,
  garage: `<path d="M4 24L32 6l28 18v4h-5v28h-6V30H15v26H9V28H4z"/><g transform="translate(14 26) scale(.56)">${CAR_FRONT}</g>`,
  view: CAR_SIDE,
  tour: '<path d="M32 4C20 4 12 13 12 24c0 14 20 36 20 36s20-22 20-36C52 13 44 4 32 4zm0 12a8 8 0 1 1 0 16 8 8 0 0 1 0-16z"/>',
  cockpit: '<path d="M32 8a24 24 0 1 0 0 48 24 24 0 0 0 0-48zm0 7c9 0 15 5 17 12l-11 3q-6-4-12 0l-11-3c2-7 8-12 17-12zM15 35l11 3 3 11c-7-1-12-7-14-14zm20 14l3-11 11-3c-2 7-7 13-14 14z"/>',
  doors: '<path d="M12 56V24L28 8h24v48zm8-30h25V15H31zm18 12v5h10v-5z"/>',
  windows: '<path d="M8 50l10-36h38v36zm8-6h34V20H23zm8-4l12-16h6L30 40z"/>',
  lights: '<path d="M30 12C14 12 6 22 6 32s8 20 24 20q8 0 8-20T30 12zM42 16h18v6H42zm3 13h15v6H45zm-3 13h18v6H42z"/>',
  size: '<path d="M4 14h6v14h8v-8l12 12-12 12v-8h-8v14H4zm56 0v36h-6V36h-8v8L34 32l12-12v8h8V14z"/>',
  specs: '<path d="M12 4h30l12 12v44H12zm8 20v5h26v-5zm0 11v5h26v-5zm0 11v5h17v-5z"/>',
  mood: '<circle cx="32" cy="32" r="13"/><path d="M29 2h6v12h-6zm0 48h6v12h-6zM2 29h12v6H2zm48 0h12v6H50zM9 13l4-4 9 9-4 4zm33 33l4-4 9 9-4 4zM9 51l9-9 4 4-9 9zm33-33l9-9 4 4-9 9z"/>',
  movie: '<path d="M6 22h52v34H6zm0-4l50-12 2 8-50 12zm12 16v14l14-7z"/>',
  photo: '<path d="M6 18h13l5-8h16l5 8h13v36H6zm26 5a13 13 0 1 0 0 26 13 13 0 0 0 0-26zm0 7a6 6 0 1 1 0 12 6 6 0 0 1 0-12z"/>'
};

const goTo = (id) => $(id)?.scrollIntoView({ behavior: 'smooth' });
const press = (id) => $(id)?.click();

// Visite guidée : passe au chapitre suivant et revient au début après le dernier
function nextChapter() {
  const sections = Array.from(document.querySelectorAll('.story-section'));
  const next = sections.find((s) => s.offsetTop > window.scrollY + 20) || sections[0];
  next.scrollIntoView({ behavior: 'smooth' });
}

const ITEMS = [
  { icon: 'race', label: 'Essai route', run: () => press('ctrl-rolling') },
  { icon: 'garage', label: 'Garage', run: () => goTo('chap-configurateur') },
  { icon: 'view', label: 'Vue 360°', run: () => press('btn-free-mode') },
  { icon: 'tour', label: 'Visite', run: nextChapter },
  { icon: 'cockpit', label: 'Cockpit', run: () => press('ctrl-cockpit') },
  { icon: 'doors', label: 'Portes', run: () => press('ctrl-doors') },
  { icon: 'windows', label: 'Vitres', run: () => press('ctrl-windows') },
  { icon: 'lights', label: 'Phares', run: () => press('ctrl-lights') },
  { icon: 'size', label: 'Dimensions', run: () => press('ctrl-blueprint') },
  { icon: 'specs', label: 'Fiche technique', run: () => press('btn-specs-modal') },
  { icon: 'mood', label: 'Ambiance', run: () => press('btn-theme-toggle') },
  { icon: 'movie', label: 'Cinématique', run: () => press('btn-replay-intro') },
  { icon: 'photo', label: 'Capture', run: () => press('ctrl-photo') }
];

const VISIBLE = 4;
let selected = 0;

const root = document.createElement('div');
root.className = 'mw-ui';
root.innerHTML = `
  <svg class="mw-logo" aria-hidden="true"></svg>

  <nav class="mw-menu" aria-label="Menu principal">
    <div class="mw-menu-title">menu principal</div>
    <div class="mw-menu-row">
      <button type="button" class="mw-arrow mw-prev" aria-label="Choix précédent">‹‹</button>
      <div class="mw-items"></div>
      <button type="button" class="mw-arrow mw-next" aria-label="Choix suivant">››</button>
    </div>
  </nav>

  <div class="mw-prompts">
    <div class="mw-profile">ami_driver</div>
    <button type="button" class="mw-prompt" data-prompt="back"><kbd>Échap</kbd>Retour</button>
    <button type="button" class="mw-prompt" data-prompt="specs"><kbd>1</kbd>Fiche technique</button>
    <span class="mw-prompt mw-prompt-keys"><kbd>←</kbd><kbd>→</kbd>Choisir</span>
    <span class="mw-prompt mw-prompt-keys"><kbd>Entrée</kbd>Valider</span>
  </div>
`;
document.body.appendChild(root);
mountLogo(root.querySelector('.mw-logo'));

const list = root.querySelector('.mw-items');

function render() {
  list.innerHTML = '';
  for (let k = 0; k < VISIBLE; k++) {
    const index = (selected + k) % ITEMS.length;
    const item = ITEMS[index];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mw-item mw-slot-${k}`;
    btn.setAttribute('aria-label', item.label);
    if (k === 0) btn.setAttribute('aria-current', 'true');
    btn.innerHTML = `<svg viewBox="0 0 64 64" fill="currentColor" fill-rule="evenodd" aria-hidden="true">${ICONS[item.icon]}</svg><span>${item.label}</span>`;
    btn.addEventListener('click', () => {
      selected = index;
      render();
      item.run();
    });
    list.appendChild(btn);
  }
}

function move(step) {
  selected = (selected + step + ITEMS.length) % ITEMS.length;
  render();
}

const specsOpen = () => !$('specs-modal').classList.contains('hidden');
const busy = () => ['driving-mode-active', 'intro-cinematic-active'].some((c) => document.body.classList.contains(c));

function goBack() {
  if (specsOpen()) press('specs-close');
  else if (document.body.classList.contains('cockpit-mode-active')) press('btn-exit-cockpit');
  else if (document.body.classList.contains('free-mode-active')) press('btn-free-mode');
  else window.scrollTo({ top: 0, behavior: 'smooth' });
}

root.querySelector('.mw-prev').addEventListener('click', () => move(-1));
root.querySelector('.mw-next').addEventListener('click', () => move(1));
root.querySelector('[data-prompt="back"]').addEventListener('click', goBack);
root.querySelector('[data-prompt="specs"]').addEventListener('click', () => press('btn-specs-modal'));

// Phase de capture : l'état est lu avant que main.js ne traite la même touche
window.addEventListener('keydown', (e) => {
  if (busy() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === 'Escape') {
    // main.js ferme déjà la fiche et le cockpit ; on complète pour la vue 360°
    const cardOpen = !$('hotspot-card').classList.contains('hidden');
    if (!specsOpen() && !cardOpen && document.body.classList.contains('free-mode-active')) press('btn-free-mode');
    return;
  }
  if (specsOpen()) return;

  if (e.key === 'ArrowLeft') move(-1);
  else if (e.key === 'ArrowRight') move(1);
  else if (e.code === 'Digit1' || e.code === 'Numpad1') press('btn-specs-modal');
  else if (e.key === 'Enter' && !e.target.closest('button, a, input')) ITEMS[selected].run();
}, true);

// Le titre n'occupe l'écran qu'à l'accueil
function syncTop() {
  document.body.classList.toggle('mw-at-top', window.scrollY < window.innerHeight * 0.4);
}
window.addEventListener('scroll', syncTop, { passive: true });
window.addEventListener('resize', syncTop);

render();
syncTop();
