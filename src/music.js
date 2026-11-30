// Musique de fond : démarre avec la cinématique d'entrée, tourne en boucle, touche M pour couper.
// Les navigateurs bloquent souvent le son sans geste de l'utilisateur : dans ce cas la musique
// démarre au premier clic ou à la première touche, calée sur le temps déjà écoulé de l'intro.

const music = new Audio('./audio/nine-thou.mp3');
music.loop = true;
music.preload = 'auto';
music.volume = 0.55;

let introStartedAt = null;
let pending = false;

function tryPlay() {
  return music.play().then(() => { pending = false; }, () => { pending = true; });
}

function onFirstGesture() {
  if (!pending) return;
  if (introStartedAt !== null) {
    const elapsed = (performance.now() - introStartedAt) / 1000;
    if (Number.isFinite(music.duration) && music.duration > 0) {
      music.currentTime = elapsed % music.duration;
    }
  }
  tryPlay();
}

['pointerdown', 'keydown', 'touchstart'].forEach((type) => {
  window.addEventListener(type, onFirstGesture, { capture: true, passive: true });
});

window.addEventListener('keydown', (e) => {
  if (pending || e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input, textarea')) return;
  music.muted = !music.muted;
});

export function startIntroMusic() {
  introStartedAt = performance.now();
  music.currentTime = 0;
  tryPlay();
}
