// Musique de fond : démarre dès l'ouverture de la page, avant le tracé du logo et la cinématique,
// tourne en boucle, touche M pour couper.
// Si le navigateur bloque le son sans geste de l'utilisateur, l'écran de chargement attend un clic
// ou une touche (« press start ») pour que la musique et l'animation partent ensemble.

const music = new Audio('./audio/nine-thou.mp3');
music.loop = true;
music.preload = 'auto';
music.volume = 0.55;

let waitingForGesture = false;

window.addEventListener('keydown', (e) => {
  if (waitingForGesture || e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input, textarea')) return;
  music.muted = !music.muted;
});

// onReady est appelé une seule fois : quand la musique joue, ou si elle ne peut pas jouer du tout
// (fichier absent…), pour ne jamais bloquer le site. onBlocked signale qu'il faut un geste.
export function initMusic({ onReady, onBlocked }) {
  let done = false;
  const ready = () => {
    if (done) return;
    done = true;
    onReady();
  };

  music.currentTime = 0;
  music.play().then(ready, (err) => {
    if (err && err.name !== 'NotAllowedError') {
      ready();
      return;
    }
    waitingForGesture = true;
    onBlocked();

    const events = ['pointerdown', 'keydown', 'touchstart'];
    const unlock = (e) => {
      if (e.type === 'keydown' && (e.repeat || e.ctrlKey || e.metaKey || e.altKey)) return;
      events.forEach((type) => window.removeEventListener(type, unlock, true));
      waitingForGesture = false;
      music.currentTime = 0;
      music.play().then(ready, ready);
    };
    events.forEach((type) => window.addEventListener(type, unlock, true));
  });
}

export function restartMusic() {
  music.currentTime = 0;
  music.play().catch(() => {});
}
