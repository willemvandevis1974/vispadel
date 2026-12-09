import MathUtils from './MathUtils.js';
import BackwallBoast from './BackwallBoast.js';
import SidewallBoast from './SidewallBoast.js';
import ShotSelector from './ShotSelector.js';

/** Shot power next to the controlled fish, shared with its accessible description. */
export default class ChargeIndicator {
  static COLORS = Object.freeze({ attack: '#fdbd83', defense: '#a5dbe9', neutral: '#e4f38c', overhit: '#efa781' });

  static state(game) {
    if (!['serve', 'rally'].includes(game.phase) || game.paused) return null;
    const player = game.players.find(player => player.controller.kind === 'human');
    if (!player) return null;
    const end = game.score.end(player.team), intent = player.controller.preview?.(end) ?? game.input.preview?.(end);
    if (!intent) return null;
    const serving = game.phase === 'serve';
    const serve = serving ? game.servePreview : null;
    if (serving && (serve?.server !== player.id || game.serveToss >= 0)) return null;
    const { assistance, swingBuffer, aiDifficulty } = game.settings.preset;
    const sidewall = !serving && ShotSelector.sidewallStatus(player, game.ball, game.rules, intent, end, assistance, swingBuffer);
    const charge = MathUtils.clamp(intent.charge, 0, 1), type = serving ? 'serve' : sidewall ? sidewall.family : intent.type;
    const overhit = serving && charge > serve.safeCharge;
    let threshold = serving ? serve.safeCharge : type === 'attack' ? ShotSelector.SMASH_CHARGE : null;
    const ball = game.ball, rules = game.rules;
    const heightLimit = ShotSelector.contactHeightLimit(player, ball, rules, intent, end, 23, aiDifficulty);
    const overheadReady = !serving && !sidewall && type === 'attack' && ball.active && ball.age >= .18 &&
      ball.z >= ShotSelector.HIGH_CONTACT && ball.z <= heightLimit && !rules.wallRebound &&
      rules.lastTeam !== player.team && (!rules.service || (rules.landed && rules.receiver === player.id)) &&
      ball.y * end >= -.65 && MathUtils.distance(player, ball) <= ShotSelector.ASSISTANCE[assistance].reach;
    const ready = overheadReady && charge > ShotSelector.SMASH_CHARGE;
    const rulo = !serving && !sidewall && !rules.wallRebound && ShotSelector.ruloIntent(intent);
    const ruloReady = overheadReady && rulo;
    if (rulo) threshold = ShotSelector.RULO.charge;
    const wallDefense = !serving && !sidewall && BackwallBoast.power(player, ball, rules, intent, end) !== null;
    const finish = !serving && ready ? ShotSelector.finishStatus(player, ball, rules, intent, end, 23, aiDifficulty) : null;
    const finishReady = Boolean(finish?.ready);
    // Preview the stroke throughout preparation, even before the ball is in
    // reach. Readiness remains a separate check at the actual contact window.
    const stroke = serving ? null : sidewall ? 'Sidewall boast' : wallDefense ? 'Contrapared' :
      ShotSelector.stroke(player, ball, rules, intent).name;
    const shotLabel = serving || sidewall || wallDefense ? null : finishReady ? finish.kind.toUpperCase() : stroke.toUpperCase();
    if (finishReady) threshold = finish.threshold;
    if (sidewall) threshold = SidewallBoast.FULL_POWER_CHARGE;
    const label = serving ? (overhit ? 'OVERHIT RISK' : 'SERVE POWER') : sidewall ? 'SIDE GLASS' : wallDefense ? 'GLASS RETURN' : type.toUpperCase();
    const hint = serving ? `${serve.trajectoryLabel} serve` : sidewall ? `${sidewall.trajectory} diagonal · Charge for distance` :
      finishReady ? `${finish.kind} ready` : ruloReady ? 'Rulo ready' : ready ? 'Smash ready' :
      rulo ? 'Rulo · Release for soft overhead' :
      type === 'attack' && charge > ShotSelector.SMASH_CHARGE ? 'Smash power' :
      wallDefense ? 'Quick release · Own glass' : type === 'defense' && charge > .3 ? 'Lob' : 'Release to swing';
    return { player, type, charge, threshold, ready, ruloReady, finishReady, finishKind: finishReady ? finish.kind : null, overhit, label, hint, stroke, shotLabel,
      color: overhit ? ChargeIndicator.COLORS.overhit : finishReady ? '#7cf4ce' : ChargeIndicator.COLORS[serving ? intent.type : type] };
  }

  static draw(ctx, camera, state) {
    if (!state) return;
    const p = camera.project(state.player.x, state.player.y, .05);
    const rx = MathUtils.clamp(p.scale * .64, 17, 44), ry = rx * .48;
    const start = -Math.PI / 2, turn = Math.PI * 2;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-.1); ctx.lineCap = 'round';
    ctx.lineWidth = 7; ctx.strokeStyle = '#022e3be6';
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, turn); ctx.stroke();
    if (state.type === 'serve') {
      ctx.lineWidth = 4; ctx.strokeStyle = '#efa78155';
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, start + state.threshold * turn, start + turn); ctx.stroke();
    }
    ctx.lineWidth = 4; ctx.strokeStyle = state.color;
    if (state.charge > 0) {
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, start, start + state.charge * turn); ctx.stroke();
    }
    if (state.threshold !== null) {
      const angle = start + state.threshold * turn;
      const ready = state.ready || state.ruloReady;
      ctx.strokeStyle = ready ? '#fffde6' : '#eff1d9aa'; ctx.lineWidth = ready ? 3 : 2;
      if (ready) { ctx.shadowColor = '#fffde6'; ctx.shadowBlur = 9; }
      ctx.beginPath(); ctx.moveTo((rx - 4) * Math.cos(angle), (ry - 4) * Math.sin(angle));
      ctx.lineTo((rx + 4) * Math.cos(angle), (ry + 4) * Math.sin(angle)); ctx.stroke();
    }
    if (state.finishReady || state.ruloReady) {
      ctx.shadowColor = '#022e3b'; ctx.shadowBlur = 4;
      ctx.fillStyle = state.color; ctx.textAlign = 'center'; ctx.font = '700 11px system-ui';
      ctx.fillText(state.ruloReady ? 'RULO' : state.finishKind.toUpperCase(), 0, -ry - 11);
    }
    ctx.restore();
  }
}
