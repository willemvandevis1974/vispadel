import GameLayout from './GameLayout.js';
import ChargeIndicator from './ChargeIndicator.js';

export default class UI {
  #game; #settings; #elements = new Map();
  #switchingDialog = false; #returnToMenu = false;
  #noticeTimer; #resizeObserver;
  #layoutMode;
  #description = {
    precise: 'Short timing window, close racket reach, and manual aim. No landing marker.',
    balanced: 'A modest timing window, forgiving reach, and gentle help keeping shots in.'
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
    game.input.bindTouch(this.#get('touch-stick'), { hit: this.#get('touch-hit') });
  }
  #get(id) { return this.#elements.get(id); }
  #layout() {
    const canvas = this.#get('court'), shell = this.#get('game-shell');
    const layout = GameLayout.measure(canvas.clientWidth, canvas.clientHeight, GameLayout.deviceOptions());
    const mode = layout.phone ? layout.portrait ? 'phone-portrait' : 'phone-landscape' : 'desktop';
    if (this.#layoutMode && this.#layoutMode !== mode) this.#game.input.reset();
    this.#layoutMode = mode;
    for (const [name, value] of Object.entries({
      'hud-left': layout.left.x, 'hud-left-width': layout.left.width,
      'hud-right': layout.right.x, 'hud-right-width': layout.right.width, 'hud-padding': layout.padding,
      'court-center-x': layout.viewport.x + layout.viewport.width / 2,
      'court-center-y': layout.viewport.y + layout.viewport.height / 2,
      'point-toast-width': Math.min(360, layout.viewport.width - 24)
    })) shell.style.setProperty(`--${name}`, `${value}px`);
    shell.classList.toggle('side-rails', layout.sideRails);
    shell.classList.toggle('hud-compact', layout.compact);
    shell.classList.toggle('phone-layout', layout.phone);
    shell.classList.toggle('phone-portrait', Boolean(layout.portrait));
    if (layout.phone) for (const [name, value] of Object.entries({
      'phone-controls-top': layout.controls.y, 'phone-controls-height': layout.controls.height,
      'phone-controls-left': layout.controls.x, 'phone-controls-width': layout.controls.width
    })) shell.style.setProperty(`--${name}`, `${value}px`);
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
    for (const id of ['menu-button', 'phone-menu']) this.#get(id).addEventListener('click', () => { this.#game.pause(); this.#openMenu(); });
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
    this.#get('ai-difficulty').addEventListener('change', event => this.#settings.set('aiDifficulty', event.target.value));
    this.#get('ball-speed').addEventListener('input', event => this.#settings.set('ballSpeed', Number(event.target.value) / 100));
    this.#get('body-hits').addEventListener('change', event => this.#settings.set('bodyHits', event.target.value === 'on'));
    this.#get('court-view').addEventListener('change', event => this.#settings.set('keepNear', event.target.value === 'near'));
    this.#get('volume-setting').addEventListener('input', event => {
      this.#settings.set('volume', Number(event.target.value) / 100);
      if (Number(event.target.value) > 0) this.#settings.set('sound', true);
    });
    this.#get('menu-sound').addEventListener('change', event => this.#settings.set('sound', event.target.value === 'on'));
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
    const difficulty = this.#settings.get('aiDifficulty');
    this.#get('ai-difficulty').value = difficulty;
    this.#get('ball-speed').value = this.#settings.get('ballSpeed') * 100;
    this.#text('ball-speed-value', `${this.#settings.get('ballSpeed').toFixed(2)}×`);
    this.#text('ai-difficulty-description', ({ easy: 'More short lobs and loose returns, with wider placement errors.',
      medium: 'Occasional short lobs and loose returns create chances to attack.',
      hard: 'Tighter placement and fewer loose returns, with occasional mistakes.' }[difficulty]) + ' Applies immediately to all AI fish.');
    for (const id of ['welcome-assistance','menu-assistance']) this.#get(id).value = assistance;
    document.querySelectorAll('input[name="mode"]').forEach(input => input.checked = input.value === this.#settings.get('mode'));
    this.#get('menu-mode').value = this.#settings.get('mode');
    const bodyHits = this.#settings.get('bodyHits');
    this.#get('body-hits').value = bodyHits ? 'on' : 'off';
    this.#text('guide-body-hits', bodyHits ? 'Fin and tail-edge passes are forgiving, but a direct body hit still loses the point.' : 'Body-hit faults are off: the ball passes through every fish. Racket contacts still count.');
    this.#text('guide-body-rule', bodyHits ? 'A body touch loses the point.' : 'Body touches are ignored while body-hit faults are off.');
    for (const id of ['welcome-side', 'menu-side']) this.#get(id).value = this.#settings.get('playerSide');
    this.#get('volume-setting').value = this.#settings.get('volume') * 100;
    this.#text('assistance-description', this.#description[assistance]);
    const muted = !this.#settings.get('sound');
    this.#get('menu-sound').value = muted ? 'off' : 'on';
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
    const phone = game.phoneLayout;
    this.#get('court-view').value = game.keepTeamNear ? 'near' : 'ends';
    this.#get('court-view').disabled = phone;
    this.#text('court-view-description', phone ? 'On phones your team always stays near, so joystick directions stay consistent.' : 'Keep your team on the close side of the screen, with movement and aiming following the view.');
    this.#text('guide-movement', phone ? 'Use the left joystick to move. Hold HIT to stop; the joystick then aims. Your team stays at the bottom.' : 'Move into position first. Space stops you; directions then aim the shot. Toward and away are relative to the net, even after changing ends.');
    this.#text('guide-space', phone ? 'Hold HIT to stop and prepare. Aim up to attack, down to defend, or center the joystick for neutral. Left/right aims across the court. Release HIT to swing.' : 'Press to stop and prepare your shot. Hold toward the net for attack, away for defense, or neither for neutral, including directions already held. Left/right aims across the court. Release Space to swing.');
    const endDirections = game.keepTeamNear ? 'Your team stays near: Up/W stays toward the net and Down/S stays away from it after changes of ends.' : 'Up/W is toward the net from the starting end. These directions reverse after changing ends.';
    this.#text('guide-shot-preparation', phone ? 'Move beside the ball before holding HIT. While holding, push the joystick up for attack, down for defense, or center it for neutral. Sideways aims across the court. Hold for power and release to swing; a high ball with upward aim and a hold over 0.42 seconds becomes a smash. Your fish stays still through the swing buffer, then movement resumes. For a serve, use the joystick to choose placement and flight height, then hold SERVE for power. Release to serve early, or it serves automatically at full power.' : `${endDirections} Aim toward the net to attack and away to defend, including diagonals and keys already held when Space is pressed. Sideways alone or no direction selects neutral. Hold Space for power; watch the arrow and colored charge ring. A high ball with a forward aim and a hold over 0.42 seconds becomes a smash. Movement resumes after contact or a missed swing.`);
    this.#text('guide-player-name', `${players[0].name}, the orange fish`);
    this.#text('guide-partner-name', `${players[1].name}, the gold fish,`);
    this.#get('court').setAttribute('aria-label', `Underwater padel court. You are ${players[0].name}, the orange fish with the lime ring. ${phone ? 'Move with the joystick. Hold HIT to stop and aim; release to swing.' : 'Move with WASD or arrows. Press Space to stop, then aim toward the net to attack, away to defend, or neither for neutral. Release Space to swing.'}`);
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
    this.#text('phone-score-points', `${score.pointText(0)} : ${score.pointText(1)}`);
    this.#text('phone-score-detail', arcade ? 'ARCADE' : `G ${score.games.join('–')} · S ${score.sets.join('–')}`);
    this.#get('phone-score').setAttribute('aria-label', this.#get('score-wrap').getAttribute('aria-label'));
    const message = game.message;
    this.#show('point-toast', Boolean(message) && game.phase === 'point' && !game.paused);
    if (message) {
      this.#text('point-title', message.title); this.#text('point-detail', message.detail);
      const points = `${score.pointText(0)} : ${score.pointText(1)}`;
      this.#text('point-score', `YOU ${points} THEM${arcade ? '' : ` · Games ${score.games.join('–')} · Sets ${score.sets.join('–')}`}`);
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
      this.#text('hint-detail', human ? 'LEFT/RIGHT aim · Toward net: flat · Away: high · Hold SPACE · Release to serve, or auto at full power' : `${game.players[game.rules.receiver].name} receives · Get ready`);
    } else if (showRallyTip) {
      this.#text('hint-main', game.rules.lastTeam === 0 ? 'Move up together. Read the return.' : 'Get beside the ball. Release to swing.');
      this.#text('hint-detail', 'SPACE to stop · Then aim: toward net = attack, away = defense · Release to swing');
    }
    const human = game.players.find(player => player.controller.kind === 'human');
    const end = human ? score.end(human.team) : -1;
    const screenEnd = end * game.viewSign;
    this.#text('direction-help', serving ? `${screenEnd === -1 ? '↑/W flat · ↓/S high' : '↓/S flat · ↑/W high'}\n←/→ aim · hold for power` :
      `SPACE stops · then aim\n${screenEnd === -1 ? '↑/W attack · ↓/S defend' : '↓/S attack · ↑/W defend'}\nNeither: neutral · hold for power`);
    const charge = ChargeIndicator.state(game), status = this.#get('shot-charge-status');
    status.hidden = !charge;
    status.setAttribute('aria-label', charge?.label ?? 'Shot charge');
    status.setAttribute('aria-valuenow', String(Math.round((charge?.charge ?? 0) * 100)));
    status.setAttribute('aria-valuetext', charge ? `${charge.label}${charge.shotLabel ? ` · ${charge.shotLabel}` : ''} · ${Math.round(charge.charge * 100)}% · ${charge.hint}` : '');
    status.dataset.intent = charge?.type ?? 'neutral';
    status.dataset.ready = String(Boolean(charge?.ready || charge?.ruloReady));
    status.dataset.overhit = String(Boolean(charge?.overhit));
    const hit = this.#get('touch-hit');
    hit.disabled = game.paused || !['serve', 'rally'].includes(game.phase) || (serving && (server.controller.kind !== 'human' || game.serveToss >= 0));
    if (hit.disabled && game.input.touchActive) game.input.reset();
    hit.style.setProperty('--shot-charge', `${(charge?.charge ?? 0) * 360}deg`);
    hit.style.setProperty('--shot-color', charge?.color ?? '#deef91');
    hit.classList.toggle('charging', Boolean(charge));
    this.#text('touch-hit-label', serving ? 'SERVE' : 'HIT');
    this.#text('touch-hit-intent', charge?.shotLabel ?? charge?.label ?? (serving ? 'HOLD FOR POWER' : 'HOLD TO AIM'));
    hit.setAttribute('aria-label', charge ? `${charge.label}${charge.shotLabel ? `, ${charge.shotLabel}` : ''}, ${Math.round(charge.charge * 100)} percent. Release to swing.` : 'Hold to stop and aim. Release to hit.');
    this.#text('touch-stick-label', game.input.preparing ? 'AIM' : serving ? 'PLACE SERVE' : 'MOVE');
    this.#text('touch-instruction', serving ? 'Left/right: placement. Up: flat. Down: high. Hold SERVE for power.' : game.input.preparing ? 'Up: attack. Down: defense. Center: neutral. Release HIT to swing.' : 'Move into position. Hold HIT, aim, release.');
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
