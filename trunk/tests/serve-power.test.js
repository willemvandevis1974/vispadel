import test from 'node:test';
import assert from 'node:assert/strict';
import ServePlanner from '../js/ServePlanner.js';

test('serve power preserves horizontal direction through the entire charge range', () => {
  for (const end of [-1, 1]) for (const box of [-1, 1]) {
    for (const assistance of ['precise', 'balanced']) for (const placement of [0, .3, .8, 1]) {
      const serve = new ServePlanner(); serve.reset(box * 2.65, end, assistance);
      serve.update((placement - .5) * -box, 1 / .85);
      const start = { x: serve.stance.x - box * .3, y: end * 8.05, z: .657 };
      for (const loft of [-end, 0, end]) {
        serve.setLoft(loft); serve.setPower(0, assistance);
        const initial = serve.velocity(start), heading = initial.x / initial.y;
        for (let step = 1; step <= 100; step++) {
          serve.setPower(step / 100, assistance);
          const velocity = serve.velocity(start);
          assert.ok(Math.abs(velocity.x / velocity.y - heading) < 1e-10,
            JSON.stringify({ end, box, assistance, placement, loft, charge: step / 100 }));
        }
      }
    }
  }
});

test('serve landing distance increases evenly across the safe-charge boundary and up to full power', () => {
  for (const end of [-1, 1]) for (const assistance of ['precise', 'balanced']) {
    const serve = new ServePlanner(); serve.reset(2.65, end, assistance);
    const start = { x: serve.stance.x - .3, y: end * 8.05, z: .657 };
    for (const loft of [-end, 0, end]) {
      serve.setLoft(loft); serve.setPower(0, assistance);
      let previous = serve.preview(start).landing, firstIncrement;
      for (let step = 1; step <= 100; step++) {
        serve.setPower(step / 100, assistance);
        const landing = serve.preview(start).landing;
        const increment = Math.hypot(landing.x - previous.x, landing.y - previous.y);
        firstIncrement ??= increment;
        assert.ok(Math.abs(increment / firstIncrement - 1) < .001,
          JSON.stringify({ end, assistance, loft, charge: step / 100, increment, firstIncrement }));
        previous = landing;
      }
    }
  }
});
