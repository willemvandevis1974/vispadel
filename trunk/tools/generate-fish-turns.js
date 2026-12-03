import { writeFileSync } from 'node:fs';

const width = 160, height = 190, intervals = 8;

const paints = {
  pip: {
    body: ['#ffe2a8', '#ffa56b', '#e9694d', '#a13740'],
    fin: ['#ffd898', '#f69456', '#ab4143'],
    tail: ['#df8a61', '#843c49'],
    muzzle: ['#ffcc91', '#e9835d'],
    dark: '#7d3942', outline: '#a44b43', light: '#fff3ce', soft: '#ffc597',
    stripe: '#fff1cb'
  },
  coral: {
    body: ['#fff0b0', '#ffcf74', '#d99945', '#8e5938'],
    fin: ['#ffe7a4', '#eaba62', '#a77744'],
    tail: ['#d5a862', '#8e683b'],
    muzzle: ['#ffe3a2', '#d8a359'],
    dark: '#754936', outline: '#966838', light: '#fff6d0', soft: '#eed18d'
  },
  finn: {
    body: ['#b5efce', '#69cebd', '#3299aa', '#1c4d68'],
    fin: ['#b0ecd1', '#60bfae', '#287386'],
    tail: ['#67b6b8', '#286377'],
    muzzle: ['#ade9d4', '#60abb3'],
    dark: '#174957', outline: '#265c69', light: '#d5ffdc', soft: '#a2e3cf'
  },
  pearl: {
    body: ['#f3dffc', '#c4a8e7', '#8d77c5', '#4b4c85'],
    fin: ['#e5cef7', '#ac90d9', '#635490'],
    tail: ['#ad98cf', '#514a80'],
    muzzle: ['#e0c9f3', '#a18cc4'],
    dark: '#4c3f6b', outline: '#645184', light: '#fff1ff', soft: '#cfb9e8',
    stripe: '#f5e4ff'
  }
};

// Every view shares the same foot position and light from above. Move the
// features by different amounts to show the turn without cross-fading eyes.
function pose(turn, paint) {
  const toward = Math.max(0, turn), away = Math.max(0, -turn);
  const brow = 105 - 12 * toward - 4 * away;
  const muzzle = 123 - 18 * toward - 9 * away;
  const eyeWidth = 12 - 2 * toward - 5 * away;
  const fin = 94 - 6 * toward + 3 * away;
  return `
    <path d="M72 130 C66 145 48 147 40 158 C35 166 48 175 60 170 L78 163 L100 172 C112 172 119 165 111 157 C103 149 88 146 84 130Z" fill="url(#tail)" stroke="${paint.dark}" stroke-width="2"/>
    <path d="M76 145 Q68 155 49 164 M79 147 Q87 156 104 165" fill="none" stroke="${paint.soft}" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
    <g transform="translate(${7 * toward - 6 * away} 0)">
      <path d="M57 55 Q28 47 35 23 C39 16 59 29 71 45Z" fill="url(#fin)" stroke="${paint.outline}" stroke-width="1.7"/>
      <path d="M41 25 Q42 37 58 47 M47 28 Q50 36 61 43" fill="none" stroke="${paint.light}" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>
    </g>
    <path d="M51 92 C31 82 ${18 + 15 * toward - 4 * away} 88 ${19 + 15 * toward - 4 * away} 104 Q33 124 54 114Z" fill="url(#tail)" stroke="${paint.outline}" stroke-width="1.7"/>
    <path d="M${25 + 14 * toward - 4 * away} 98 Q37 98 50 108" fill="none" stroke="${paint.soft}" stroke-opacity=".42" stroke-width="2"/>
    <path d="M49 57 C60 38 84 32 ${brow} 44 C${muzzle + 4} 51 ${muzzle + 5} 73 ${muzzle} 88 C${muzzle - 2} 108 105 129 84 144 C75 150 62 142 52 128 C34 105 33 78 49 57Z" fill="url(#body)" stroke="${paint.outline}" stroke-width="1.8"/>
    <path d="M${brow - 5} 65 C${muzzle + 5} 70 ${muzzle} 98 108 116 Q98 132 83 141 C94 121 ${brow - 21} 91 ${brow - 5} 65Z" fill="url(#belly)" opacity="${.69 - .47 * away}"/>
    <path d="M47 70 Q54 55 68 51" fill="none" stroke="${paint.light}" stroke-width="2.3" stroke-linecap="round" opacity=".55"/>
    <path d="M${brow - 14 - 5 * toward} 86 Q${brow - 26 - 5 * toward} 100 ${brow - 18 - 5 * toward} 112" fill="none" stroke="${paint.outline}" stroke-opacity=".78" stroke-width="2.6" stroke-linecap="round"/>
    ${paint.stripe ? `<g fill="url(#markings)" transform="translate(${-6 * toward + 3 * away} 0)">
      <path d="M66 43 Q74 39 80 40 C69 55 65 71 67 85 C68 96 65 108 59 116 L53 106 C57 94 56 85 56 77 C56 65 60 51 66 43Z"/>
      <path d="M67 130 Q82 125 98 114 L108 108 Q102 122 95 129 Q86 137 77 140Z"/>
    </g>` : `<g fill="${paint.light}" opacity=".42">
      <ellipse cx="${66 - 4 * toward}" cy="74" rx="3.5" ry="2.2" transform="rotate(-20 66 74)"/>
      <ellipse cx="60" cy="84" rx="2.8" ry="2"/>
      <ellipse cx="69" cy="87" rx="2.2" ry="1.6"/>
    </g>`}
    <g opacity="${toward}">
      <ellipse cx="${muzzle + toward}" cy="64" rx="${5.5 * toward}" ry="8.5" fill="url(#eye)" stroke="${paint.outline}" stroke-width="1.4"/>
      <ellipse cx="${muzzle + 2.5 * toward}" cy="65" rx="${2.5 * toward}" ry="5" fill="#153642"/>
    </g>
    <ellipse cx="${brow - 2}" cy="65" rx="${eyeWidth}" ry="13.7" fill="url(#eye)" stroke="${paint.outline}" stroke-width="1.5"/>
    <ellipse cx="${brow + 1}" cy="66" rx="${eyeWidth * .52}" ry="8.5" fill="#153642"/>
    <ellipse cx="${brow}" cy="62.5" rx="2.4" ry="2.8" fill="#fffdeb"/>
    <path d="M${muzzle - 9} 80 Q${muzzle + 9} 75 ${muzzle + 8} 84 Q${muzzle + 5} 92 ${muzzle - 10} 88" fill="url(#muzzle)" stroke="${paint.outline}" stroke-width="1.6"/>
    <path d="M${muzzle - 5} 85 Q${muzzle + 1} 87 ${muzzle + 5} 83" fill="none" stroke="${paint.dark}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M${fin - 5} 102 Q${fin + 11} 102 ${fin + 19} 113 Q${fin + 5} 127 ${fin - 9} 120Z" fill="${paint.dark}" opacity=".55"/>
    <path d="M${fin - 5} 102 Q${fin + 9} 93 ${fin + 19} 106 Q${fin + 10} 121 ${fin - 7} 116 Q${fin - 11} 110 ${fin - 5} 102Z" fill="url(#fin)" stroke="${paint.outline}" stroke-width="1.6"/>
    <path d="M${fin - 4} 107 Q${fin + 4} 103 ${fin + 12} 107 M${fin - 4} 112 Q${fin + 4} 111 ${fin + 10} 110" fill="none" stroke="${paint.light}" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round"/>
  `;
}

const sheetWidth = (intervals + 1) * width;
export function writeFishTurnSheets() {
  for (const [name, paint] of Object.entries(paints)) {
    const frames = Array.from({ length: intervals + 1 }, (_, index) =>
      `<g transform="translate(${index * width} 0)">${pose(2 * index / intervals - 1, paint)}</g>`).join('\n');

    writeFileSync(new URL(`../resources/${name}-turn.svg`, import.meta.url),
      `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}" height="${height}" viewBox="0 0 ${sheetWidth} ${height}">
      <defs>
        <radialGradient id="body" cx="45%" cy="20%" r="78%" gradientTransform="translate(0 -.04) scale(1 1.18)">
          <stop stop-color="${paint.body[0]}"/><stop offset=".32" stop-color="${paint.body[1]}"/><stop offset=".65" stop-color="${paint.body[2]}"/><stop offset="1" stop-color="${paint.body[3]}"/>
        </radialGradient>
        <linearGradient id="belly" x2=".12" y2="1"><stop stop-color="${paint.light}" stop-opacity=".08"/><stop offset=".54" stop-color="${paint.soft}"/><stop offset="1" stop-color="${paint.body[2]}" stop-opacity=".17"/></linearGradient>
        <linearGradient id="fin" x2=".24" y2="1"><stop stop-color="${paint.fin[0]}"/><stop offset=".45" stop-color="${paint.fin[1]}"/><stop offset="1" stop-color="${paint.fin[2]}"/></linearGradient>
        <linearGradient id="tail" x2=".15" y2="1"><stop stop-color="${paint.tail[0]}"/><stop offset="1" stop-color="${paint.tail[1]}"/></linearGradient>
        <linearGradient id="eye" x2=".35" y2="1"><stop stop-color="#fffaff"/><stop offset="1" stop-color="${paint.soft}"/></linearGradient>
        <linearGradient id="muzzle" x2=".2" y2="1"><stop stop-color="${paint.muzzle[0]}"/><stop offset="1" stop-color="${paint.muzzle[1]}"/></linearGradient>
        ${paint.stripe ? `<linearGradient id="markings" x2=".15" y2="1"><stop stop-color="${paint.stripe}" stop-opacity=".96"/><stop offset="1" stop-color="${paint.soft}" stop-opacity=".64"/></linearGradient>` : ''}
      </defs>
      ${frames}
    </svg>\n`);
  }
}
