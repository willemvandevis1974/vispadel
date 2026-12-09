import GameLayout from './GameLayout.js';
import ChargeIndicator from './ChargeIndicator.js';
import Settings from './Settings.js';

export default class UI {
  #game; #settings; #elements = new Map();
  #switchingDialog = false; #returnToMenu = false;
  #noticeTimer; #resizeObserver;
  #layoutMode;
  constructor(game, settings) {
    this.#game = game; this.#settings = settings;
    document.querySelectorAll('[id]').forEach(element => this.#elements.set(element.id, element));
    document.body.classList.add('welcoming');
    this.#resizeObserver = new ResizeObserver(() => this.#layout());
    this.#resizeObserver.observe(this.#get('court')); this.#layout();
    this.#bind(); this.#syncSettings(); this.#update();
    game.on('tick', () => this.#update());
    game.on('menu', () => this.#openMenu());
    game.on('pause', paused => {
      if (paused && !this.#switchingDialog && !this.#get('guide-dialog').open) this.#openMenu();
      if (!paused && this.#get('menu-dialog').open) this.#get('menu-dialog').close();
    });
    game.on('leave', () => {
      for (const id of ['menu-dialog', 'guide-dialog']) if (this.#get(id).open) this.#get(id).close();
      this.#returnToMenu = false;
      this.#get('play-button').focus({ preventScroll: true });
    });
    settings.onChange(() => this.#syncSettings());
    game.input.bindTouch(this.#get('touch-stick'), { hit: this.#get('touch-hit') }, this.#get('touch-move'));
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
      'hud-right': layout.right.x, 'hud-right-width': layout.right.width, 'hud-padding': layout.padding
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
    for (const id of ['leave-button', 'finish-leave-button']) this.#get(id).addEventListener('click', () => this.#game.leave());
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
    const playerName = this.#get('menu-player-name');
    playerName.maxLength = Settings.PLAYER_NAME_LIMIT;
    playerName.addEventListener('input', () => this.#settings.set('playerName', playerName.value));
    playerName.addEventListener('blur', () => { playerName.value = this.#settings.get('playerName'); });
    for (const [name, setting] of Object.entries({
      side: 'playerSide', difficulty: 'difficulty', 'partner-difficulty': 'partnerDifficulty', participation: 'participation'
    })) {
      for (const prefix of ['welcome', 'menu']) {
        this.#get(`${prefix}-${name}`).addEventListener('change', event => this.#settings.set(setting, event.target.value));
      }
    }
    this.#get('first-person-setting').addEventListener('change', event => this.#settings.set('firstPerson', event.target.value === 'on'));
    this.#get('volume-setting').addEventListener('input', event => {
      this.#settings.set('volume', Number(event.target.value) / 100);
      if (Number(event.target.value) > 0) this.#settings.set('sound', true);
    });
    this.#get('menu-sound').addEventListener('change', event => this.#settings.set('sound', event.target.value === 'on'));
    this.#get('sound-button').addEventListener('click', event => {
      this.#settings.set('sound', !this.#settings.get('sound'));
      event.currentTarget.blur(); this.#focusCourt();
    });
    const fullscreenButton = this.#get('fullscreen-button'), phoneFullscreen = this.#get('phone-fullscreen');
    const syncFullscreen = () => {
      const label = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
      for (const button of [fullscreenButton, phoneFullscreen]) {
        button.setAttribute('aria-label', label);
        button.title = label;
      }
      if (document.fullscreenEnabled) fullscreenButton.title = `${label} (F)`;
    };
    for (const button of [fullscreenButton, phoneFullscreen]) button.addEventListener('click', () => this.#fullscreen());
    window.addEventListener('keydown', event => {
      if (event.key?.toLowerCase() !== 'f' || event.repeat || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target?.isContentEditable || event.target?.closest?.('input, select, textarea')) return;
      event.preventDefault();
      void this.#fullscreen();
    });
    document.addEventListener('fullscreenchange', syncFullscreen);
    syncFullscreen();
    phoneFullscreen.hidden = !document.fullscreenEnabled;
    if (document.fullscreenEnabled) {
      fullscreenButton.setAttribute('aria-keyshortcuts', 'F');
    } else {
      fullscreenButton.dataset.unavailable = '';
      fullscreenButton.title = 'Full screen may be unavailable in this browser';
    }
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
    if (this.#layoutMode !== 'desktop') void this.#fullscreen({ automatic: true });
  }
  #openMenu() {
    if (this.#get('menu-dialog').open || this.#get('guide-dialog').open) return;
    const ready = this.#game.phase === 'ready';
    this.#text('menu-title', ready ? 'Set your own tide.' : 'At your own tide.');
    const intro = this.#get('menu-dialog').querySelector('.dialog-intro');
    intro.textContent = ready ? 'Make yourself at home in the lagoon.' : 'Your game is paused. The fish can wait.';
    this.#text('resume-button', ready ? 'Back to the lagoon' : 'Back to the court');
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
  async #fullscreen({ automatic = false } = {}) {
    if (automatic && (!document.fullscreenEnabled || document.fullscreenElement)) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.#get('game-shell').requestFullscreen({ navigationUI: 'hide' });
    } catch {
      if (!automatic) this.#notice('Full screen is unavailable in this browser window.');
    } finally {
      if (!automatic) this.#focusCourt();
    }
  }
  #notice(message) {
    this.#text('system-message', message); this.#show('system-message', true);
    clearTimeout(this.#noticeTimer); this.#noticeTimer = setTimeout(() => this.#show('system-message', false), 4500);
  }
  #syncSettings() {
    const difficulty = this.#settings.get('difficulty');
    const { assistance, swingBuffer, aiDifficulty, ballSpeed, bodyHits } = this.#settings.preset;
    const participation = this.#settings.get('participation'), watchNext = participation === 'watch';
    for (const prefix of ['welcome', 'menu']) {
      this.#get(`${prefix}-difficulty`).value = difficulty;
      this.#get(`${prefix}-partner-difficulty`).value = this.#settings.get('partnerDifficulty');
      this.#get(`${prefix}-participation`).value = participation;
      this.#get(`${prefix}-side`).value = this.#settings.get('playerSide');
      this.#show(`${prefix}-side-row`, !watchNext);
    }
    this.#text('welcome-partner-label', watchNext ? 'Reef Club AI level' : 'Partner AI level');
    this.#text('menu-partner-label', watchNext ? 'REEF CLUB AI LEVEL' : 'PARTNER AI LEVEL');
    this.#text('play-label', watchNext ? 'Watch the game' : 'Enter the court');
    const timing = watchNext ? '' : ` · Swing window ${Math.round(swingBuffer * 1000)} ms`;
    this.#text('difficulty-description', `${assistance === 'precise' ? 'Precise' : 'Balanced'} assistance${timing} · ${aiDifficulty} AI${watchNext ? ' for Tidebreakers' : ''} · ${ballSpeed.toFixed(2)}× ball speed · Body hits ${bodyHits ? 'on' : 'off'}`);
    document.querySelectorAll('input[name="mode"]').forEach(input => input.checked = input.value === this.#settings.get('mode'));
    this.#get('menu-mode').value = this.#settings.get('mode');
    const playerName = this.#get('menu-player-name');
    if (document.activeElement !== playerName) playerName.value = this.#settings.get('playerName');
    this.#text('guide-body-hits', bodyHits ? 'Fin and tail-edge passes are forgiving, but a direct body hit still loses the point.' : 'Body-hit faults are off: the ball passes through every fish. Racket contacts still count.');
    this.#text('guide-body-rule', bodyHits ? 'A body touch loses the point.' : 'Body touches are ignored while body-hit faults are off.');
    this.#get('volume-setting').value = this.#settings.get('volume') * 100;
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
    const spectating = game.spectating;
    const firstPerson = game.firstPerson, available = game.firstPersonAvailable;
    const firstPersonSetting = this.#get('first-person-setting');
    firstPersonSetting.value = (spectating ? this.#settings.get('firstPerson') : firstPerson) ? 'on' : 'off';
    firstPersonSetting.disabled = !available || spectating;
    this.#get('game-shell').classList.toggle('first-person-active', firstPerson && !ready);
    this.#get('game-shell').classList.toggle('spectating', spectating);
    const viewHelp = firstPerson
      ? `Movement follows your view. Drag sideways between returns. ${phone ? 'Double-tap the court' : 'Press R'} to center.`
      : 'Play at your fish\'s eye level.';
    this.#text('first-person-description', spectating ? 'Watch mode uses the overhead view.' :
      available ? viewHelp : 'First person needs WebGL. The overhead view is active.');
    this.#text('guide-movement', firstPerson ? 'The camera follows your ball. Drag sideways between returns. Up moves in the direction you are looking. Shot aim uses left and right as seen facing the net.'
      : phone ? 'Use the left joystick to move. Hold HIT to stop; the joystick then aims. Your team stays at the bottom.'
        : 'Move into position first. Space stops you; directions then aim the shot. Toward and away are relative to the net, even after changing ends.');
    this.#text('guide-space', phone ? 'Hold HIT to stop and prepare. Aim up to attack, down to defend, or center the joystick for neutral. Left/right aims across the court. Release HIT to swing.' : 'Press Space to stop and prepare. Up/W selects attack, Down/S selects defense, and sideways alone or no direction selects neutral. Left/right aims across the court. Release Space to swing.');
    const endDirections = firstPerson ? 'Up/W selects attack and Down/S selects defense even when the camera turns toward the back glass.'
      : 'Your team stays near after changes of ends. Aim toward the net to attack and away to defend.';
    const powerCue = firstPerson ? 'Watch the power bar at the bottom of the view.' : 'Watch the arrow and colored charge ring.';
    this.#text('guide-shot-preparation', phone ? 'Move beside the ball before holding HIT. While holding, push the joystick up for attack, down for defense, or center it for neutral. Sideways aims across the court. Hold for power and release to swing. A high ball with upward aim and a hold over 0.42 seconds becomes a smash. Your fish stays still through the swing buffer, then movement resumes. For a serve, use the joystick to choose placement and flight height, then hold SERVE for power. Release to serve early, or it serves automatically at full power.' : `${endDirections} You can use diagonals and directions already held when Space is pressed. Hold Space for power. ${powerCue} A high ball with an attack aim and a hold over 0.42 seconds becomes a smash. Movement resumes after contact or a missed swing.`);
    this.#text('guide-player-name', `${players[0].name}, the orange fish`);
    this.#text('guide-partner-name', `${players[1].name}, the gold fish,`);
    const perspective = firstPerson ? `You play ${players[0].name} in first person. Movement follows the view. The camera tracks your ball. Drag sideways between returns.`
      : `You are ${players[0].name}, the orange fish with the lime ring.`;
    this.#get('court').setAttribute('aria-label', spectating ? 'Underwater padel court. Watching Reef Club and Tidebreakers play.' :
      `Underwater padel court. ${perspective} ${phone ? 'Move with the joystick. Hold HIT to stop and aim. Release to swing.' : 'Move with WASD or arrows. Press Space to stop and aim. Up selects attack and Down selects defense. Release Space to swing.'}`);
    document.body.classList.toggle('welcoming', ready);
    this.#show('welcome', ready); this.#show('court-label', ready); this.#show('landing-note', ready);
    this.#show('leave-button', !ready);
    this.#show('touch-controls', !ready && (spectating ? phone : !finished));
    this.#show('touch-move', !spectating);
    this.#show('touch-hits', !spectating);
    this.#get('score-wrap').classList.toggle('arcade', arcade);
    this.#text('score-mode', arcade ? 'ARCADE' : score.tieBreak ? 'TIE-BREAK' : 'MATCH');
    this.#text('score-format', arcade ? 'FIRST TO 11 · WIN BY 2' : 'BEST OF 3 · ADVANTAGE');
    for (const team of [0, 1]) {
      const roster = players.filter(player => player.team === team).map(player => `${player.name}${player.id === 0 && !spectating ? ' (you)' : ''}`).join(' + ');
      this.#text(`roster-${team}`, roster);
      this.#get(`roster-${team}`).parentElement.title = roster;
      this.#text(`points-${team}`, score.pointText(team)); this.#text(`games-${team}`, score.games[team]); this.#text(`sets-${team}`, score.sets[team]);
      this.#get(`serve-${team}`).classList.toggle('active', game.players[score.server]?.team === team && !finished);
    }
    this.#get('score-wrap').setAttribute('aria-label', `Score. Reef Club ${score.pointText(0)}, Tidebreakers ${score.pointText(1)}. Games ${score.games.join(' to ')}. Sets ${score.sets.join(' to ')}.`);
    this.#text('phone-score-label', spectating ? 'REEF · TIDE' : 'YOU · THEM');
    this.#text('phone-score-points', `${score.pointText(0)} : ${score.pointText(1)}`);
    this.#text('phone-score-detail', arcade ? 'ARCADE' : `G ${score.games.join('–')} · S ${score.sets.join('–')}`);
    this.#get('phone-score').setAttribute('aria-label', this.#get('score-wrap').getAttribute('aria-label'));
    const message = game.message;
    const announcement = message && (game.phase === 'point' || finished)
      ? `${message.title} ${message.detail}. ${this.#get('score-wrap').getAttribute('aria-label')}` : '';
    this.#text('rally-status', announcement);
    const shot = game.lastShot;
    this.#show('shot-feedback', game.phase === 'rally' && Boolean(shot) && game.time - shot.time < 2.6);
    if (shot) {
      this.#text('shot-family', `${players[shot.playerId].name.toUpperCase()} · ${shot.family.toUpperCase()}`);
      this.#text('shot-name', shot.name); this.#text('shot-quality', shot.quality > .8 ? 'Clean contact' : shot.quality > .6 ? 'On the stretch' : 'Rushed contact');
      this.#get('shot-feedback').classList.toggle('defense', shot.family === 'defense');
      this.#get('shot-feedback').classList.toggle('neutral', shot.family === 'neutral');
    }
    const serving = game.phase === 'serve', server = game.players[score.server];
    this.#get('play-hint').classList.toggle('serving', serving);
    const showRallyTip = !spectating && game.phase === 'rally' && game.time < 22;
    this.#show('play-hint', !finished && !ready && (serving || showRallyTip));
    if (serving) {
      const human = server.controller.kind !== 'ai';
      const prompt = human ? (game.serveToss >= 0 ? 'Bounce. Breathe. Serve.' : `${server.name}, your serve.`) : `${server.name} is serving.`;
      this.#text('hint-main', game.serveAttempt === 2 ? `Second serve · ${prompt}` : prompt);
      this.#text('hint-detail', human ? 'Choose placement and loft. Full charge serves automatically.' :
        `${game.players[game.rules.receiver].name} receives${spectating ? '' : ' · Get ready'}`);
    } else if (showRallyTip) {
      this.#text('hint-main', game.rules.lastTeam === 0 ? 'Move up together. Read the return.' : 'Get beside the ball. Release to swing.');
      this.#text('hint-detail', firstPerson ? `Hold ${phone ? 'HIT' : 'Space'} to aim. Up attacks, down defends.` : 'Aim toward the net to attack, or away to defend.');
    }
    const hit = this.#get('touch-hit');
    hit.disabled = spectating || game.paused || !['serve', 'rally'].includes(game.phase) || (serving && (server.controller.kind !== 'human' || game.serveToss >= 0));
    if (hit.disabled) game.input.cancelTouchShots();
    const charge = ChargeIndicator.state(game), status = this.#get('shot-charge-status');
    status.hidden = !charge;
    status.setAttribute('aria-label', charge?.label ?? 'Shot charge');
    status.setAttribute('aria-valuenow', String(Math.round((charge?.charge ?? 0) * 100)));
    status.setAttribute('aria-valuetext', charge ? `${charge.label}${charge.shotLabel ? ` · ${charge.shotLabel}` : ''} · ${Math.round(charge.charge * 100)}% · ${charge.hint}` : '');
    status.dataset.intent = charge?.type ?? 'neutral';
    status.dataset.ready = String(Boolean(charge?.ready || charge?.ruloReady));
    status.dataset.overhit = String(Boolean(charge?.overhit));
    hit.style.setProperty('--shot-charge', `${(charge?.charge ?? 0) * 360}deg`);
    hit.style.setProperty('--shot-color', charge?.color ?? '#deef91');
    hit.classList.toggle('charging', Boolean(charge));
    this.#text('touch-hit-label', serving ? (game.serveAttempt === 2 ? '2ND SERVE' : 'SERVE') : 'HIT');
    this.#text('touch-hit-intent', charge?.shotLabel ?? charge?.label ?? (serving ? 'HOLD FOR POWER' : 'HOLD TO AIM'));
    hit.setAttribute('aria-label', charge ? `${charge.label}${charge.shotLabel ? `, ${charge.shotLabel}` : ''}, ${Math.round(charge.charge * 100)} percent. Release to swing.` : 'Hold to stop and aim. Release to hit.');
    this.#text('touch-stick-label', game.input.preparing ? 'AIM' : serving ? 'PLACE SERVE' : 'MOVE');
    this.#text('touch-instruction', serving ? 'Left/right: placement. Up: flat. Down: high. Hold SERVE for power.' : game.input.preparing ? 'Up: attack. Down: defense. Center: neutral. Release HIT to swing.' : 'Move into position. Hold HIT, aim, release.');
    this.#text('rally-count', `${game.stats.rally} SHOT RALLY · ${spectating ? 'WATCHING' : this.#settings.get('difficulty').toUpperCase()}`);
    this.#show('finish-panel', finished && !game.rallyCall?.remaining);
    if (finished) {
      this.#text('finish-title', message?.title || 'That’s a match.');
      const result = arcade ? `${score.points[0]}–${score.points[1]}` : score.history.map(set => set.join('–')).join('  /  ');
      const winners = players.filter(player => player.team === score.winner).map(player => player.name).join(' & ');
      const aside = spectating ? '' : score.winner === 0 ? ' Well played.' : ' There’s always another tide.';
      this.#text('finish-detail', `${result} · ${winners} take the win.${aside}`);
      this.#text('finish-rallies', game.stats.rallies); this.#text('finish-rally', game.stats.bestRally); this.#text('finish-hits', game.stats.hits);
    }
  }
}
