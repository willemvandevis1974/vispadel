import GameLayout from './GameLayout.js';
import ChargeIndicator from './ChargeIndicator.js';

export default class UI {
  #game; #settings; #elements = new Map();
  #switchingDialog = false; #returnToMenu = false;
  #noticeTimer; #resizeObserver;
  #description = {
    precise: 'Short timing window, close racket reach, and manual aim. No landing marker.',
    balanced: 'A modest timing window, forgiving reach, and gentle help keeping shots in.',
    relaxed: 'A wider timing window, longer reach, and stronger aim help. You still walk to every ball.'
  };
  constructor(game, settings) {
    this.#game = game; this.#settings = settings;
    document.querySelectorAll('[id]').forEach(element => this.#elements.set(element.id, element));
    document.body.classList.add('welcoming');
    this.#resizeObserver = new ResizeObserver(() => this.#layout());
    this.#resizeObserver.observe(this.#get('court')); this.#layout();
    this.#bind(); this.#syncSettings(); this.#update();
    game.on('tick', () => this.#update());
    game.on('pause', paused => {
      if (paused && !this.#switchingDialog && !this.#get('guide-dialog').open) this.#openMenu();
      if (!paused && this.#get('menu-dialog').open) this.#get('menu-dialog').close();
    });
    settings.onChange(() => this.#syncSettings());
    game.input.bindTouch(this.#get('touch-stick'), { attack: this.#get('touch-attack'), defense: this.#get('touch-defense') });
  }
  #get(id) { return this.#elements.get(id); }
  #layout() {
    const canvas = this.#get('court'), shell = this.#get('game-shell');
    const layout = GameLayout.measure(canvas.clientWidth, canvas.clientHeight);
    for (const [name, value] of Object.entries({
      'hud-left': layout.left.x, 'hud-left-width': layout.left.width,
      'hud-right': layout.right.x, 'hud-right-width': layout.right.width, 'hud-padding': layout.padding
    })) shell.style.setProperty(`--${name}`, `${value}px`);
    shell.classList.toggle('side-rails', layout.sideRails);
    shell.classList.toggle('hud-compact', layout.compact);
  }
  #text(id, text) { const element = this.#get(id); if (element.textContent !== String(text)) element.textContent = text; }
  #show(id, visible) { this.#get(id).hidden = !visible; }
  #bind() {
    this.#get('play-button').addEventListener('click', () => this.#start());
    window.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && !['Enter', 'NumpadEnter'].includes(event.code)) return;
      if (event.repeat || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.#game.phase !== 'ready' || this.#get('menu-dialog').open || this.#get('guide-dialog').open) return;
      if (event.target?.closest?.('input, select, textarea, button, a, [contenteditable]')) return;
      event.preventDefault(); this.#start();
    });
    this.#get('again-button').addEventListener('click', () => this.#start());
    this.#get('restart-button').addEventListener('click', () => this.#start());
    this.#get('menu-button').addEventListener('click', () => { this.#game.pause(); this.#openMenu(); });
    this.#get('resume-button').addEventListener('click', () => this.#closeMenu());
    this.#get('menu-dialog').addEventListener('cancel', event => { event.preventDefault(); this.#closeMenu(); });
    this.#get('menu-dialog').addEventListener('close', () => {
      if (!this.#switchingDialog && !this.#get('guide-dialog').open && !this.#get('menu-dialog').open) { this.#game.resume(); this.#focusCourt(); }
    });
    for (const id of ['guide-button','welcome-guide','menu-guide']) this.#get(id).addEventListener('click', () => this.#openGuide());
    this.#get('guide-done').addEventListener('click', () => this.#closeGuide());
    this.#get('guide-dialog').addEventListener('cancel', event => { event.preventDefault(); this.#closeGuide(); });
    document.querySelector('[data-close="menu"]').addEventListener('click', () => this.#closeMenu());
    document.querySelector('[data-close="guide"]').addEventListener('click', () => this.#closeGuide());
    document.querySelectorAll('input[name="mode"]').forEach(input => input.addEventListener('change', () => this.#settings.set('mode', input.value)));
    this.#get('menu-mode').addEventListener('change', event => this.#settings.set('mode', event.target.value));
    for (const id of ['welcome-side', 'menu-side']) this.#get(id).addEventListener('change', event => this.#settings.set('playerSide', event.target.value));
    for (const id of ['welcome-assistance','menu-assistance']) this.#get(id).addEventListener('change', event => this.#settings.set('assistance', event.target.value));
    this.#get('camera-setting').addEventListener('change', event => this.#settings.set('camera', event.target.value));
    this.#get('court-view').addEventListener('change', event => this.#settings.set('keepNear', event.target.value === 'near'));
    this.#get('shot-controls').addEventListener('change', event => this.#settings.set('stopToAim', event.target.value === 'stop'));
    this.#get('volume-setting').addEventListener('input', event => {
      this.#settings.set('volume', Number(event.target.value) / 100);
      if (Number(event.target.value) > 0) this.#settings.set('sound', true);
    });
    this.#get('sound-button').addEventListener('click', event => {
      this.#settings.set('sound', !this.#settings.get('sound'));
      event.currentTarget.blur(); this.#focusCourt();
    });
    this.#get('fullscreen-button').addEventListener('click', () => this.#fullscreen());
    document.addEventListener('fullscreenchange', () => this.#get('fullscreen-button').setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'));
    if (!document.fullscreenEnabled) this.#get('fullscreen-button').title = 'Full screen may be unavailable in this browser';
  }
  #focusCourt() {
    if (this.#game.phase === 'ready' || this.#get('menu-dialog').open || this.#get('guide-dialog').open) return;
    this.#get('court').tabIndex = 0; this.#get('court').focus({ preventScroll: true });
  }
  #start() {
    this.#switchingDialog = true;
    for (const id of ['menu-dialog','guide-dialog']) if (this.#get(id).open) this.#get(id).close();
    this.#switchingDialog = false; this.#returnToMenu = false;
    this.#game.start(); this.#focusCourt(); this.#update();
  }
  #openMenu() {
    if (this.#get('menu-dialog').open || this.#get('guide-dialog').open) return;
    this.#text('menu-title', this.#game.phase === 'ready' ? 'Set your own tide.' : 'At your own tide.');
    const intro = this.#get('menu-dialog').querySelector('.dialog-intro');
    intro.textContent = this.#game.phase === 'ready' ? 'Make yourself at home in the lagoon.' : 'Your game is paused. The fish can wait.';
    this.#text('resume-button', this.#game.phase === 'ready' ? 'Back to the lagoon' : 'Back to the court');
    this.#get('menu-dialog').showModal();
  }
  #closeMenu() { this.#get('menu-dialog').close(); this.#game.resume(); this.#focusCourt(); }
  #openGuide() {
    this.#returnToMenu = this.#get('menu-dialog').open;
    this.#switchingDialog = true; this.#game.pause();
    if (this.#get('menu-dialog').open) this.#get('menu-dialog').close();
    this.#get('guide-dialog').showModal(); this.#switchingDialog = false;
  }
  #closeGuide() {
    this.#switchingDialog = true; this.#get('guide-dialog').close(); this.#switchingDialog = false;
    if (this.#returnToMenu) this.#openMenu();
    else { this.#game.resume(); this.#focusCourt(); }
    this.#returnToMenu = false;
  }
  async #fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.#get('game-shell').requestFullscreen();
      this.#focusCourt();
    } catch { this.#notice('Full screen is unavailable here. Open the game directly in a browser tab.'); }
    finally { this.#focusCourt(); }
  }
  #notice(message) {
    this.#text('system-message', message); this.#show('system-message', true);
    clearTimeout(this.#noticeTimer); this.#noticeTimer = setTimeout(() => this.#show('system-message', false), 4500);
  }
  #syncSettings() {
    const assistance = this.#settings.get('assistance');
    for (const id of ['welcome-assistance','menu-assistance']) this.#get(id).value = assistance;
    document.querySelectorAll('input[name="mode"]').forEach(input => input.checked = input.value === this.#settings.get('mode'));
    this.#get('menu-mode').value = this.#settings.get('mode'); this.#get('camera-setting').value = this.#settings.get('camera');
    this.#get('court-view').value = this.#settings.get('keepNear') ? 'near' : 'ends';
    const stopToAim = this.#settings.get('stopToAim');
    this.#get('shot-controls').value = stopToAim ? 'stop' : 'move';
    this.#text('shot-controls-description', stopToAim ? 'Space stops your fish. Then use directions to choose the hit and release Space to swing.' : 'Movement continues while charging. Your direction when Space is released chooses the hit.');
    this.#text('guide-movement', stopToAim ? 'Move into position first. Space stops you; directions then aim the shot. Toward and away are relative to the net, even after changing ends.' : 'Movement stays active while charging. Left/right aims across the court. Toward and away are relative to the net, even after changing ends.');
    this.#text('guide-space', stopToAim ? 'Press to stop and prepare your shot. Hold toward the net for attack, away for defense, or neither for neutral, including directions already held. Left/right aims across the court. Release Space to swing.' : 'Release while moving toward the net to attack, away to defend, or neither for neutral. Sideways alone is neutral. Hold for power; watch the intention preview while charging.');
    const endDirections = this.#settings.get('keepNear') ? 'Keep my team near is on: Up/W stays toward the net and Down/S stays away from it after changes of ends.' : 'Up/W is toward the net from the starting end. These directions reverse after changing ends.';
    this.#text('guide-shot-preparation', stopToAim ? `${endDirections} Aim toward the net to attack and away to defend, including diagonals and keys already held when Space is pressed. Sideways alone or no direction selects neutral. Hold Space for power; watch the arrow and colored charge ring. A high ball with a forward aim and a hold over 0.42 seconds becomes a smash. Movement resumes after contact or a missed swing.` : `${endDirections} The direction at the instant you release Space selects the shot. To retreat into position and then play a bandeja, release the forward/back movement key before releasing Space. A longer neutral hold adds controlled pace without turning the shot into a smash or lob.`);
    for (const id of ['welcome-side', 'menu-side']) this.#get(id).value = this.#settings.get('playerSide');
    this.#get('volume-setting').value = this.#settings.get('volume') * 100;
    this.#text('assistance-description', this.#description[assistance]);
    const muted = !this.#settings.get('sound');
    this.#get('sound-button').classList.toggle('muted', muted);
    this.#get('sound-button').setAttribute('aria-pressed', String(muted));
    this.#get('sound-button').setAttribute('aria-label', muted ? 'Enable sound' : 'Mute sound');
    this.#update();
  }
  #update() {
    const game = this.#game, score = game.score;
    const ready = game.phase === 'ready', finished = game.phase === 'finished';
    const arcade = ready ? this.#settings.get('mode') === 'arcade' : score.mode === 'arcade';
    const players = game.players;
    this.#text('guide-player-name', `${players[0].name}, the orange fish`);
    this.#text('guide-partner-name', `${players[1].name}, the gold fish,`);
    const stopToAim = this.#settings.get('stopToAim');
    this.#get('court').setAttribute('aria-label', `Underwater padel court. You are ${players[0].name}, the orange fish with the lime ring. Move with WASD or arrows. ${stopToAim ? 'Press Space to stop, then aim toward the net to attack, away to defend, or neither for neutral. Release Space to swing.' : 'Release Space with movement toward the net to attack, away to defend, or neither for neutral.'}`);
    document.body.classList.toggle('welcoming', ready);
    this.#show('welcome', ready); this.#show('court-label', ready); this.#show('landing-note', ready);
    this.#show('control-dock', !ready && !finished); this.#show('touch-controls', !ready && !finished);
    this.#get('score-wrap').classList.toggle('arcade', arcade);
    this.#text('score-mode', arcade ? 'ARCADE' : score.tieBreak ? 'TIE-BREAK' : 'MATCH');
    this.#text('score-format', arcade ? 'FIRST TO 11 · WIN BY 2' : 'BEST OF 3 · ADVANTAGE');
    for (const team of [0, 1]) {
      const roster = players.filter(player => player.team === team).map(player => `${player.name}${player.id === 0 ? ' (you)' : ''}`).join(' + ');
      this.#text(`roster-${team}`, roster);
      this.#get(`roster-${team}`).parentElement.title = roster;
      this.#text(`points-${team}`, score.pointText(team)); this.#text(`games-${team}`, score.games[team]); this.#text(`sets-${team}`, score.sets[team]);
      this.#get(`serve-${team}`).classList.toggle('active', game.players[score.server]?.team === team && !finished);
    }
    this.#get('score-wrap').setAttribute('aria-label', `Score. Reef Club ${score.pointText(0)}, Tidebreakers ${score.pointText(1)}. Games ${score.games.join(' to ')}. Sets ${score.sets.join(' to ')}.`);
    const message = game.message;
    this.#show('point-toast', Boolean(message) && !finished);
    if (message) {
      this.#text('point-title', message.title); this.#text('point-detail', message.detail);
      this.#get('point-toast').classList.toggle('loss', message.kind === 'loss');
    }
    const shot = game.lastShot;
    this.#show('shot-feedback', !ready && !finished && game.phase !== 'serve' && Boolean(shot) && game.time - shot.time < 2.6);
    if (shot) {
      this.#text('shot-family', `${shot.player.toUpperCase()} · ${shot.family.toUpperCase()}`);
      this.#text('shot-name', shot.name); this.#text('shot-quality', shot.quality > .8 ? 'Clean contact' : shot.quality > .6 ? 'On the stretch' : 'Rushed contact');
      this.#get('shot-feedback').classList.toggle('defense', shot.family === 'defense');
      this.#get('shot-feedback').classList.toggle('neutral', shot.family === 'neutral');
    }
    const serving = game.phase === 'serve', server = game.players[score.server];
    this.#get('play-hint').classList.toggle('serving', serving);
    const showRallyTip = game.phase === 'rally' && game.time < 22;
    this.#show('play-hint', !finished && !ready && (serving || showRallyTip));
    if (serving) {
      const human = server.controller.kind !== 'ai';
      this.#text('hint-main', human ? (game.serveToss >= 0 ? 'Bounce. Breathe. Serve.' : `${server.name}, your serve.`) : `${server.name} is serving.`);
      this.#text('hint-detail', human ? 'LEFT/RIGHT aim · Toward net: flat · Away: high · Hold SPACE, release to serve' : `${game.players[game.rules.receiver].name} receives · Get ready`);
    } else if (showRallyTip) {
      this.#text('hint-main', game.rules.lastTeam === 0 ? 'Move up together. Read the return.' : 'Get beside the ball. Release to swing.');
      this.#text('hint-detail', stopToAim ? 'SPACE to stop · Then aim: toward net = attack, away = defense · Release to swing' : 'SPACE: toward net = attack · away = defense · neither = neutral');
    }
    const human = game.players.find(player => player.controller.kind === 'human');
    const end = human ? score.end(human.team) : -1;
    const screenEnd = end * game.viewSign;
    this.#text('direction-help', serving ? `${screenEnd === -1 ? '↑/W flat · ↓/S high' : '↓/S flat · ↑/W high'}\n←/→ aim · hold for power` :
      `${stopToAim ? 'SPACE stops · then aim\n' : ''}${screenEnd === -1 ? '↑/W attack · ↓/S defend' : '↓/S attack · ↑/W defend'}\nNeither: neutral · hold for power`);
    const charge = ChargeIndicator.state(game), status = this.#get('shot-charge-status');
    status.hidden = !charge;
    status.setAttribute('aria-label', charge?.label ?? 'Shot charge');
    status.setAttribute('aria-valuenow', String(Math.round((charge?.charge ?? 0) * 100)));
    status.setAttribute('aria-valuetext', charge ? `${charge.label} · ${Math.round(charge.charge * 100)}% · ${charge.hint}` : '');
    status.dataset.intent = charge?.type ?? 'neutral';
    status.dataset.ready = String(Boolean(charge?.ready));
    status.dataset.overhit = String(Boolean(charge?.overhit));
    this.#text('rally-count', ready ? '1 HUMAN · 3 AI' : `${game.stats.rally} SHOT RALLY · ${this.#settings.get('assistance').toUpperCase()}`);
    this.#show('finish-panel', finished);
    if (finished) {
      this.#text('finish-title', message?.title || 'That’s a match.');
      const result = arcade ? `${score.points[0]}–${score.points[1]}` : score.history.map(set => set.join('–')).join('  /  ');
      const winners = players.filter(player => player.team === score.winner).map(player => player.name).join(' & ');
      this.#text('finish-detail', `${result} · ${winners} take the win. ${score.winner === 0 ? 'Well played.' : 'There’s always another tide.'}`);
      this.#text('finish-rallies', game.stats.rallies); this.#text('finish-rally', game.stats.bestRally); this.#text('finish-hits', game.stats.hits);
    }
  }
}
