// Écran « fiche véhicule » façon jeu de course : jauges de performance et barre d'invites.

const modal = document.getElementById('specs-modal');
const sheet = modal.querySelector('.specs-sheet');
const closeBtn = document.getElementById('specs-close');

// Jauges illustratives sur 10 crans ; la valeur réelle est écrite à côté quand elle existe
const STATS = [
  { name: 'Top speed', value: '45 km/h', level: 2 },
  { name: 'Power', value: '6 kW', level: 2 },
  { name: 'Handling', value: 'Ø 7.20 m', level: 9 },
  { name: 'Lightness', value: '471 kg', level: 9 },
  { name: 'Range', value: '75 km', level: 3 }
];

const panel = document.createElement('div');
panel.className = 'mw-perf';
panel.innerHTML = `
  <h3>Performances</h3>
  ${STATS.map((stat, row) => `
    <div class="mw-stat">
      <span class="mw-stat-name">${stat.name}</span>
      <strong class="mw-stat-value">${stat.value}</strong>
      <span class="mw-stat-bar" aria-hidden="true">${Array.from({ length: 10 }, (_, i) =>
        `<i class="${i < stat.level ? 'lit' : ''}" style="--d:${row * 70 + i * 35}ms"></i>`).join('')}</span>
    </div>`).join('')}
  <p class="mw-perf-note">Gauges are indicative</p>
`;
sheet.appendChild(panel);

closeBtn.innerHTML = '<kbd>Esc</kbd><span>Back</span>';
