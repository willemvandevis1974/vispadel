import { writeFileSync } from 'node:fs';
import { writeFishTurnSheets } from './generate-fish-turns.js';

// Original vector artwork. Kept as SVGs so every display resolution stays sharp.
const palettes = {
  pip: ['#ffad66', '#f16d4d', '#b94239', '#fff0cc', true],
  coral: ['#ffdf86', '#db9a48', '#98723c', '#fff5d5', false],
  finn: ['#8bddd6', '#3ba5b8', '#286379', '#e9fff0', false],
  pearl: ['#c9b5eb', '#8d79bf', '#55568e', '#fff0fa', true]
};
for (const [name, [light, body, dark, white, stripe]] of Object.entries(palettes)) {
  writeFileSync(new URL(`../resources/${name}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="190" viewBox="0 0 160 190">
  <defs>
    <radialGradient id="body" cx="67%" cy="29%" r="76%"><stop stop-color="${light}"/><stop offset=".56" stop-color="${body}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
    <linearGradient id="fin" x2=".9" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <linearGradient id="belly"><stop stop-color="${white}" stop-opacity=".05"/><stop offset="1" stop-color="${white}" stop-opacity=".64"/></linearGradient>
  </defs>
  <!-- The wide caudal fin forms two feet; there are no human limbs. -->
  <path d="M69 131 Q57 148 42 153 Q36 164 47 170 L76 162 L101 171 Q118 165 106 155 Q88 148 83 131Z" fill="url(#fin)" stroke="${dark}" stroke-width="2.5"/>
  <path d="M76 144 48 164 M78 146 58 166 M79 147 97 165 M82 147 105 163" fill="none" stroke="${white}" stroke-opacity=".4" stroke-width="1.3"/>
  <path d="M50 53 Q32 33 39 19 Q56 25 68 43Z" fill="url(#fin)" stroke="${dark}" stroke-width="2"/>
  <path d="M42 32 58 46 M40 24 63 43" stroke="${white}" stroke-opacity=".45" fill="none"/>
  <path d="M48 92 Q16 83 18 106 Q30 121 52 117Z" fill="url(#fin)" stroke="${dark}" stroke-width="2"/>
  <path d="M23 99 48 105 M23 107 45 109" stroke="${white}" stroke-opacity=".4"/>
  <path d="M42 76 C42 49 65 33 88 39 C113 42 123 62 120 88 C119 108 98 136 79 144 C60 140 40 109 42 76Z" fill="url(#body)" stroke="${dark}" stroke-width="2.5"/>
  <path d="M87 49 Q119 63 113 92 Q109 116 81 136 Q99 100 87 49Z" fill="url(#belly)"/>
  ${stripe ? `<path d="M56 52 Q71 72 54 102 L63 119 Q85 77 71 41Z" fill="${white}" opacity=".91"/><path d="M68 134 Q87 122 105 111 L111 101 Q86 111 63 124Z" fill="${white}" opacity=".8"/>` : `<path d="M57 55 Q76 71 56 97 M53 82 Q70 99 59 112 M66 114 Q79 121 70 135" fill="none" stroke="${dark}" stroke-opacity=".3" stroke-width="4"/>`}
  <path d="M90 91 Q75 108 88 119" fill="none" stroke="${dark}" stroke-opacity=".55" stroke-width="2.5" stroke-linecap="round"/>
  <ellipse cx="104" cy="68" rx="12.5" ry="14.5" fill="${white}" stroke="${dark}" stroke-width="1.5"/>
  <ellipse cx="109" cy="69" rx="6.6" ry="9.5" fill="#153b42"/>
  <ellipse cx="111" cy="65" rx="2.6" ry="3.3" fill="#fffdf2"/>
  <path d="M117 80 Q133 78 129 87 Q124 92 114 88" fill="${light}" stroke="${dark}" stroke-width="2"/>
  <path d="M120 84 128 84" stroke="${dark}" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M83 48 Q70 43 60 51" fill="none" stroke="${white}" stroke-width="3" stroke-linecap="round" opacity=".5"/>
  <g fill="${white}" opacity=".18"><ellipse cx="76" cy="87" rx="3" ry="4"/><ellipse cx="68" cy="98" rx="3" ry="4"/><ellipse cx="75" cy="111" rx="3" ry="4"/></g>
  <!-- Pectoral fin; the separate animated racket is held here. -->
  <path d="M89 100 Q104 88 115 101 Q108 116 92 115Z" fill="url(#fin)" stroke="${dark}" stroke-width="2"/>
  <path d="M96 103 110 101 M97 108 109 106" stroke="${white}" stroke-opacity=".4"/>
  </svg>`);
}
writeFileSync(new URL('../resources/icon.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="23" fill="#073c46"/><path d="M17 40 8 26V54Z" fill="#d7ef83"/><ellipse cx="39" cy="40" rx="24" ry="17" fill="#d7ef83"/><circle cx="50" cy="35" r="4" fill="#073c46"/><path d="M40 21 34 14 25 25" fill="#f69972"/><circle cx="65" cy="17" r="4" fill="none" stroke="#92d8ce" stroke-width="2"/><circle cx="70" cy="7" r="2" fill="#92d8ce"/></svg>`);
writeFishTurnSheets();
console.log('Created four fish sprites, their turning poses and the game icon.');
