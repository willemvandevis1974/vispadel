import MathUtils from './MathUtils.js';
import ShotIntent from './ShotIntent.js';
import ShotSelector from './ShotSelector.js';

/** Shot power next to the controlled fish, shared with its accessible description. */
export default class ChargeIndicator {
  static COLORS = Object.freeze({ attack: '#fdbd83', defense: '#a5dbe9', neutral: '#e4f38c', overhit: '#efa781' });

  static state(game) {
    if (!['serve', 'rally'].includes(game.phase) || game.paused) return null;
    const player = game.players.find(player => player.controller.kind === 'human');
    if (!player) return null;
    const end = game.score.end(player.team), intent = game.input.preview?.(end);
    if (!intent) return null;
    const serving = game.phase === 'serve';
    const serve = serving ? game.servePreview : null;
    if (serving && (serve?.server !== player.id || game.serveToss >= 0)) return null;
    const charge = MathUtils.clamp(intent.charge, 0, 1), type = serving ? 'serve' : intent.type;
    const overhit = serving && charge > serve.safeCharge;
    const threshold = serving ? serve.safeCharge : type === 'attack' ? ShotSelector.SMASH_CHARGE : null;
    const ball = game.ball, rules = game.rules;
    const ready = type === 'attack' && charge > ShotSelector.SMASH_CHARGE && ball.active && ball.age >= .18 &&
      ball.z >= ShotSelector.HIGH_CONTACT && ball.z <= ShotSelector.MAX_CONTACT_HEIGHT && !rules.wallRebound &&
      rules.lastTeam !== player.team && (!rules.service || (rules.landed && rules.receiver === player.id)) &&
      ball.y * end >= -.65 && MathUtils.distance(player, ball) <= ShotSelector.ASSISTANCE[game.settings.get('assistance')].reach;
    const wallDefense = !serving && ShotIntent.isWallReturn(player, intent, end);
    const label = serving ? (overhit ? 'OVERHIT RISK' : 'SERVE POWER') : wallDefense ? 'GLASS RETURN' : type.toUpperCase();
    const hint = serving ? `${serve.trajectoryLabel} serve` : ready ? 'Smash ready' :
      type === 'attack' && charge > ShotSelector.SMASH_CHARGE ? 'Smash power' :
      wallDefense ? 'Own glass' : type === 'defense' && charge > .3 ? 'Lob' : 'Release to swing';
    return { player, type, charge, threshold, ready, overhit, label, hint,
      color: overhit ? ChargeIndicator.COLORS.overhit : ChargeIndicator.COLORS[intent.type] };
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
      ctx.strokeStyle = state.ready ? '#fffde6' : '#eff1d9aa'; ctx.lineWidth = state.ready ? 3 : 2;
      if (state.ready) { ctx.shadowColor = '#fffde6'; ctx.shadowBlur = 9; }
      ctx.beginPath(); ctx.moveTo((rx - 4) * Math.cos(angle), (ry - 4) * Math.sin(angle));
      ctx.lineTo((rx + 4) * Math.cos(angle), (ry + 4) * Math.sin(angle)); ctx.stroke();
    }
    ctx.restore();
  }
}
