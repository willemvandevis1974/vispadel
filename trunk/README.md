# Deep Court

A browser-based, underwater doubles padel game. You play Pip, the orange fish who walks on his tail and holds a racket with his pectoral fin. Coral, the gold fish, is your AI partner. Finn and Pearl play the other side. Change **Your name** in the game menu to rename Pip immediately. The name is saved in your browser. Clear the field to restore Pip.

## Run

From this directory, with Node.js 20 or newer:

```sh
npm start
```

Open **http://127.0.0.1:8080**. No installation, build step, CDN, or runtime dependencies are needed. Use `PORT=8081 npm start` to choose another port. ES modules and audio loading require an HTTP server rather than opening `index.html` as a local file.

To test from a phone on the same Wi-Fi, run `npm run start:lan`. This listens on all network interfaces on port 8081 and prints the Mac's network address to open on your phone. The normal `npm start` remains local to the Mac on port 8080.

## Controls

| Input | Action |
| --- | --- |
| Enter | Start the game from the welcome screen |
| WASD or arrow keys | Walk; while preparing with Space, aim without moving |
| A/D or left/right before serving | Adjust serve placement from middle (T) to glass; the fish shifts its stance |
| Toward / away from the net before serving | Flatter, faster serve / higher, slower serve; directions reverse after changing ends |
| Tap / hold Space before serving | Tap for soft and short; hold for more pace and depth; excessive charge can fault |
| Press Space, then hold toward the net and release Space | Attack; a high contact after a hold over 0.42 seconds becomes a smash |
| Press Space, then hold away from the net and release Space | Defense; hold over 0.3 seconds for a lob |
| Space without forward/back aim, release | Neutral; controlled groundstroke / volley, or bandeja under a high ball |
| Chase a weak bounced ball toward your back glass, aim backward, and quickly tap Space | Backwall boast powered by your approach speed |
| Behind the service line, meet a ball within 60 cm of the sidewall and aim outward | Sidewall boast: forward-diagonal is flat, sideways neutral, backward-diagonal lobbed |
| Escape | Open or close the game menu |
| Menu | Player name, difficulty, court view, volume, start or leave a game, rules and strokes |
| F or top-right expand button | Toggle browser fullscreen |

The orange fish has a lime ground ring and a **YOU** label. At the start of each game and whenever the players change ends, a pulsing ring and arrow highlight your fish for four seconds, then fade away. The indicator starts when your fish moves to the new end. Walk into racket range; none of the assistance levels moves the player. Hit on release. Short input buffering becomes more generous with assistance. Touch devices get a movement joystick and one hold/release HIT button.

When your AI partner is touching or crowding you, holding Space or HIT to prepare a return makes it step aside and leave the shot to you. It stays clear through your swing, then resumes its normal positioning.

**Stop and aim** is the Space control behavior. Move into racket range, then press Space to stop immediately and prepare your shot. Direction keys now affect the hit without moving the fish. Held directions select the shot immediately, even when pressed before Space: Up/W attacks and Down/S defends from the starting end, including diagonals. These directions reverse after changing ends. Sideways alone or no direction selects neutral. Hold a direction and release Space to swing. The fish stays still through the short hit buffer, then movement resumes after contact or a missed swing. A colored arrow shows the aiming direction and shot intention.

Serving keeps its placement controls. Touch HIT uses the same stop-and-aim behavior; gamepad buttons keep their existing movement behavior.

The direction at release chooses the intention; left/right aims across the court, and sideways alone stays neutral. Toward/away is relative to the net, including after changing ends. Release the forward/back direction before Space for a neutral bandeja. A filling arc around your fish’s ground ring shows charge: orange for attack, blue for defense, and lime for neutral. The smash-power notch glows when a high ball is in reach and a smash is ready. A qualifying enclosure finish turns the arc mint and adds a **POR TRES** or **POR CUATRO** label; the touch button shows the same opportunity. The arc disappears on release. Holding adds power; neutral shots stay controlled at every charge and never become smashes or lobs. Gamepad attack/defense buttons remain direct choices. Space is the only keyboard hit button; aim backward for defense.

Choose **Difficulty** on the welcome screen or in the pause menu. It sets the opponents' AI level and the match rules. The choice is saved and applies immediately, including to a ball already in flight. **Partner AI level** also applies immediately and defaults to **Same as difficulty**. Set it to Easy, Medium, Hard, or Extreme to give your partner an independent skill level.

| Difficulty | Shot assistance | Swing window | AI | Ball speed | Body-hit faults |
| --- | --- | --- | --- | --- | --- |
| Easy (default) | Balanced | 200 ms | Easy | 1.00× | Off |
| Medium | Balanced | 160 ms | Medium | 1.10× | Off |
| Hard | Balanced | 120 ms | Hard | 1.20× | On |
| Extreme | Precise | 80 ms | Extreme | 1.30× | On |

The swing window is how long a released swing can wait for the ball to reach your racket during a rally.

AI top movement speeds are 2.0 m/s on Easy, 2.5 on Medium, 3.4 on Hard, and 4.4 on Extreme. Easy reads difficult rebounds later and puts less pace on hard-hit attacks. Higher levels judge the ball sooner and place their returns more consistently. The ball speed multiplier applies to both teams.

Select **Players → Watch 4 AIs** to spectate Arcade or Match from the overhead view. **Reef Club AI level** sets both Reef Club players, while **Difficulty** sets both Tidebreakers and the match rules. To switch between playing and watching from the pause menu, change **Players · next game** and select **Start new game**.

Switching tabs or hiding the game automatically pauses play. Losing keyboard focus while the game stays visible only clears held controls; it does not open the pause menu.

Choose **Your side** before starting: left or right, viewed facing the net. Your partner takes the other side, and the opposing AI also keeps fixed left/right roles. Serving still alternates between service boxes; the AI server then recovers to its assigned playing side. Changing the side setting during a match applies to the next game, preserving the receiving order.

On wider screens the score, rally count, and match hints sit to the left of the court. Menu, fullscreen, sound, and help form a single icon column on the right. The help panel explains the keyboard controls. Phones use a separate portrait-first layout that fills the space above the thumb controls with the court. The compact score and menu sit between the controls, with mute and volume inside the menu. Landscape phones put thumb controls beside the court. Both respect display cutouts and the home indicator.

Between rallies, the ball gets a locator ring while the court shows the call. The net, glass, fence or fish lights up at contact, and numbered floor rings mark both spots on a double bounce. For a missed service box, the target box and actual bounce are both marked. The score updates in the scoreboard.

The overhead view keeps your team on the close side of the screen in both Arcade and Match. The view turns when the players move to the new end. Keyboard, touch, and local gamepad movement and aiming follow the view, so Up/W stays toward the net.

**Menu → First person (experimental)** puts the camera at standing eye height. Switch views between plays or while paused in the middle of a rally. The same match resumes when you close the menu. Drag the court sideways between returns, then press **R** or double-tap the court to recenter. Movement follows your view. When aiming with Space or HIT held, up selects attack, down selects defense, and sideways alone or neutral input selects a neutral shot. Left and right aim as if you were facing the net. The power indicator is at the bottom of the view, and an arrow at the edge points to an off-screen ball. First person uses WebGL and the setting is saved in your browser.

The camera eases ahead of your assigned ball as it approaches the edge of the view. Automatic turns have speed and tilt limits. On a low bounce near you, the view stays up and points toward your predicted return. An edge cue shows when the ball is behind you. When your partner takes over, the view eases toward the court and glances toward them when they are beside or ahead of you.

On phones (a coarse primary pointer and a viewport with a shortest side of at most 600 CSS pixels), the portrait overhead camera looks more directly down the court with a steeper angle and tight edge margins, leaves room for high balls, and draws the ball at a minimum 8 CSS pixels across.

**Enter the court** starts in fullscreen on phones that support it. You can toggle it with the expand button beside **Menu** during play. On iPhone, use Safari’s **Add to Home Screen** and **Open as Web App** to play without browser toolbars.

To play by touch, use the left joystick to move beside the ball. In portrait, start anywhere in the bottom-left square. It is half the screen width in both directions. Keep dragging beyond that area, through swings and between points, until you lift your thumb. Hold **HIT** to stop immediately and aim with the joystick. Up attacks, down defends, and centering the joystick or aiming only sideways selects neutral. Hold for power and release HIT to swing. The fish stays planted through the swing buffer and then follows the held joystick again. The button shows the intention and charge, while the court keeps its arrow and power ring. The joystick has a central dead zone for easy neutral selection. Before a serve, use the joystick for placement and loft, then hold and release **SERVE** for power. Focus loss, pause and phone rotation cancel held input and buffered swings.

Serve placement persists when you release left/right. Forward/backward aim also selects the flight shape: toward the net makes a flatter, faster serve, away makes a higher, slower arc, and neither keeps the standard arc. The mapping reverses after changing ends and works with diagonal aim. At controlled power the selected landing stays the same; loft changes height and travel time. The trajectory preview shows the chosen shape, which locks with the release-time aim during the service motion. A tap gives a soft serve landing about 1.5–2 metres beyond the net. Holding Space increases pace and distance steadily along the selected direction, reaching about 6.8 metres deep at the safe-power mark. Charging does not rotate the serve, and the distance increase stays even through the risk band. A soft serve aimed fully wide can bounce in the correct box and then hit the side fence, which is a fault. Aim a little inward for a deep wide serve that bounces before reaching the glass; a fully wide powered serve can hit the enclosure before bouncing. Release to lock stance and power, bounce the ball, and serve underhand. Reaching full power automatically starts the serve even while Space or SERVE is held; releasing afterward does not trigger another swing. Opening the game menu while charging locks in the current power. When you resume, the serve continues from there. Excessive charge continues the same increase in distance and pace without correcting the landing back into the box. This can produce an outside-box serve or a glass-first fault. Fence contacts and outside-box landings both give a second serve on the first attempt; either fault on the second attempt loses the point. The player’s charge ring marks the safe-power limit and turns coral in the risk band, and the trajectory preview shows the actual first surface contact rather than guaranteeing an in-box bounce. The safe charge window is larger with more assistance. AI servers use the same power model and can occasionally overhit too. Preview indicators remain hidden for AI serves.

For a backwall boast (contrapared), chase a ball toward your back glass in the back third of the court (within 3.5 metres of the glass). After its first floor bounce, if the ball is farther back than you and its predicted glass rebound will fall short of comfortable racket reach before the second floor bounce, aim backward and quickly tap Space or touch HIT (at most 0.25 seconds). Space still stops you immediately. Your speed toward the wall just before stopping contributes to the shot power, so no long charge is needed. Release within racket reach before the glass rebound. The preview and arrow show **GLASS RETURN** during an eligible tap. A short double-pop sound identifies the boast at racket contact. A dying ball that would bounce twice before reaching glass also qualifies. Longer backward holds keep normal defensive shot selection, including lobs; they no longer select a boast just because you are near the glass.

AI fish consider the same running backwall save on 15% of incoming shots. The choice stays fixed through the flight and bounces. The normal racket reach and backwall-boast conditions apply. An emergency or a planned glass rebound can favor a standard reply.

Contact height, bounce timing, glass history, positioning, aiming, and charge select the stroke. The repertoire includes forehand, backhand, volley, half-volley, bandeja, víbora, smash, bajada, rulo, gancho, lob, chiquita, dejada, dormilona, and contrapared. The in-game **?** guide describes each combination.

While preparing a rally shot, the aiming arrow shows both the intention and expected stroke, such as **ATTACK · RULO** or **DEFENSE · LOB**. Touch HIT shows the stroke name too. The preview updates with the current ball height, bounce/glass history, aim and charge before the ball is in reach; the stroke can change as the ball arrives. The separate charge-ring glow and RULO / POR TRES / POR CUATRO labels still mark actual contact opportunities. Rendering the preview does not consume shot randomness or change gameplay.

For a **Rulo**, meet a high ball (at least 1.85 m) with forward-diagonal aim and a 0.24–0.42 second hold. About 0.3 seconds gives the soft topspin overhead; a longer hold becomes a full smash. The charge ring shows **RULO** when the ball is playable, and touch HIT shows the same cue. A Rulo uses a short, wide landing that can reach the opposing side fence after bouncing from midcourt (up to 5.5 m from the net), even when contact is a little off the sweet spot. The angle fades toward 7 m and on stretched contacts. The base flight to the bounce is 0.75 seconds, with extra time added where net clearance requires it.

For a **sidewall boast**, stand behind your service line and meet the ball within **60 cm** of the nearby sidewall, aiming firmly outward. Forward + outward makes a flat diagonal, sideways alone makes a neutral diagonal, and backward + outward makes a lobbed diagonal. All three hit your own side glass before crossing the net on a pronounced crosscourt angle, landing toward the opposite sideline and closer to the net than a regular deep return. This takes priority over a backwall boast when both gestures qualify. Charge supplies the power: around half a second gives the intended trajectory, while weak shots can hit the net or fall short. Charge while the ball approaches the wall and release when **SIDE GLASS** appears. The preview includes a reachable contact within the current difficulty’s swing window. An early release waits briefly for the ball to enter the 60 cm zone instead of immediately hitting an ordinary shot down the line. It does not extend the swing buffer or wait through a bounce or wall collision. Racket contact plays the backwall double-pop at a distinctly higher pitch. Contacts that cannot use the glass section keep ordinary shot selection.

Defensive taps can land just beyond the net even from the back court. Below 0.3 seconds of charge, a lighter touch shortens the landing and a longer hold restores the stroke's usual depth. Close-range drop shots stay short. Lobs and both boasts keep their separate power behavior.

Lobs gain extra distance above 60% charge. Full power is usable near your back glass, but from farther forward it can reach the far glass or fence before bouncing, or fly over the back wall, losing the point. Release earlier to keep a forward-position lob inside the court; assistance does not pull an overhit lob back in. A full backward diagonal uses the lob's full lateral aiming range, allowing a wide contact to reach deep into the opposite lane. Smaller analog inputs give proportionally less sideways placement; backward alone stays straight.

Lateral aim starts from the ball's contact line: no sideways input plays straight, and left/right aim moves the landing toward that sideline using the available court width. Aiming outward from a wide position keeps the shot down that side instead of pulling it toward the middle. Clean contacts give up to 15% more lateral aim. Space with Left or Right alone gives a wide neutral shot that can bounce into the far side glass at any charge, even if contact is a little off the sweet spot. For a side-fence shot, get within about 3.5 metres of the net, make good contact, and aim strongly sideways or diagonally. These shots use a wider, shorter landing so the rebound can reach the mesh instead of the deep corner glass. Good attacking cuts also request a 15–20% shorter flight, where net clearance permits. Placement and contact/position thresholds vary slightly per incoming shot. The shorter angle fades out with weaker sideways aim, stretched or rushed contact, and distance from the net (around 5 metres). Lobs keep their depth, and analog aim remains gradual.

A strong smash near the net can leave the court after its first legal bounce. The base requirements are within 2.2 metres of the net, contact at least 2.3 metres high, at least 70% charge, and good contact quality (0.80). Controlled players get the same 3.2-metre distance limit at every AI quality level; AI fish keep the ordinary 2.2-metre limit. Each incoming shot varies these thresholds slightly: net distance ±0.15 m, height ±0.08 m, charge ±3.5 percentage points, and quality ±0.03. Timing varies too. The sampled window stays fixed through the incoming flight and bounces, and the readiness indicator uses those same values. Aim straight ahead or slightly sideways for a por cuatro over the 4 m back wall. A small sideways input moves the exit along the back wall by up to 1.5 m, with less room near a corner. Aim farther sideways for a por tres over the 3 m side fence. The planner checks that a real trajectory can clear both the net and the intended enclosure; lower or deeper contacts may still need an ordinary smash. The ordinary floor rebound, spin decay and drag decide the exit, and a defender can return the ball before it leaves. The point announcement names the finish only when the ball actually clears the enclosure after a legal bounce. Weaker, lower, stretched, and more distant smashes keep their ordinary behavior.

Easy also broadens the controlled player's finish window to roughly 2–4 m of ball height: the minimum varies by ±0.08 m, and the ceiling by ±0.1 m per incoming shot. A charged attacking overhead inside the finish distance uses that higher ceiling; other contacts keep the ordinary 3.15 m limit. A premature release can wait briefly for a viable finish contact (about 0.18–0.26 seconds, always within the existing swing buffer). It does not move the fish or wait through a floor bounce, and movement, pause and input cancellation retain their normal behavior. If no qualifying contact is approaching, the ordinary swing proceeds immediately. Easy finishes use a 30% shorter first-bounce flight, retaining its per-shot variation. When needed, their first floor bounce redirects some forward rebound energy upward without adding energy; ordinary shots and other difficulties keep their original rebound. Live physics, prediction and the finish indicator share this behavior. These windows are checked with moving AI forehands and lobs, keyboard buffering and active defenders.

- **Balanced** gives you more racket reach and a suggested landing marker when the receiving team has a keyboard, touch, or gamepad player. The marker pulses once for high shots headed deep and is easier to see in Easy and Medium.
- **Precise** gives you closer racket reach and hides the landing marker on Extreme.

## Formats and rules

**Arcade** is an explicitly shortened format: first to 11 points, win by two; service changes every two points and every point after 10–10. Ends change every six points. It uses the same rally rules as Match.

**Match** uses advantage scoring, best of three sets, six-game sets with a two-game margin, and seven-point tie-breaks at 6–6. The four-player service order, alternating service boxes, designated receivers, tie-break service sequence, and changes of ends are automatic.

The court is 10 × 20 m, with 6.95 m service lines, a 0.88–0.92 m net, 3 m back glass with fence above, and side glass near the back corners. The middle side enclosure is mesh. Serves bounce before an underhand contact, go diagonally, and have two attempts. Serve lets retain the correct attempt. Glass-first shots, serve-to-fence faults, double floor bounces, consecutive team contacts, body touches, own-fence returns, and balls over the enclosure are adjudicated. Back-glass and side-glass contacts can follow each other in either order without consuming another floor bounce. Own-glass returns and reaching over for a ball that returns after a legal bounce remain possible. This arena has no authorized out-of-court play.

Rules reference: [International Padel Federation, Rules of Padel, application 1 January 2026](https://www.padelfip.com/wp-content/uploads/2025/12/FIP_Rules-of-Padel.pdf). Tournament administration such as injury breaks and conduct penalties is outside this game’s scope.

## Structure

Each game class lives in its own ES module and keeps internal state in JavaScript `#private` fields. State is changed through methods; snapshots return copies.

| Class | Responsibility |
| --- | --- |
| `Game` | Fixed 120 Hz simulation, match phases, orchestration, and host API |
| `FishNames` | Default name for each fish sprite |
| `GameLayout` | Shared court viewport and side information geometry |
| `CourtView` | Shared view orientation and conversion of local inputs to court coordinates |
| `Court` | Dimensions, service boxes, glass / fence geometry |
| `Ball`, `Player` | Entity state and controlled movement / contact operations |
| `BodyCollider` | Rounded fish body core, excluding decorative fins and tail edges |
| `PhysicsWorld` | 3D trajectories, water drag, net / wall / floor collisions, prediction |
| `FenceRebound` | 50% mesh deflections, preserving inward motion and limiting rebound energy |
| `InterceptionPlanner` | Reachable contacts and deliberate back-glass receiving tactics |
| `AIProfile`, `AIBallRead` | Difficulty traits and incoming forecasts from sampled ball positions |
| `AIRecoveryPlanner` | Shared team recovery based on reachable opposing overhead opportunities |
| `AIShotPressure` | Incoming pace, preparation time, stretching and movement pressure at AI contact |
| `RallyRules` | Rally and service adjudication, separate from physics |
| `Scoreboard` | Games, sets, tie-breaks, service rotation, changes of ends |
| `ShotSelector` | Contextual strokes, spin, aiming, timing quality, assistance |
| `AIShotVariation` | Difficulty-based placement scatter, underhit lobs and loose returns |
| `ShotContactError` | Shared contact demands, stable mishits and net/out risk |
| `ShotIntent` | Direction relative to the net and deliberate own-glass gesture, shared by inputs and preview |
| `ServePlanner` | Persistent placement, stance, directional loft, charge, overhit trajectories and first-contact previews |
| `WallReturnPlanner` | Two-leg own-glass returns that account for water drag and glass energy loss |
| `SidewallBoast` | 60 cm side-glass gesture, flat / neutral / lob trajectories and charge-dependent power |
| `PlayerController` | Base command contract |
| `KeyboardController`, `AIController`, `GamepadController`, `RemoteController` | Interchangeable input implementations |
| `InputManager` | Keyboard / touch state, hold/release timing, input clearing |
| `Camera`, `Renderer`, `ParticleSystem` | Perspective projection, canvas drawing, bubbles / contact effects |
| `BallRenderer` | Emphasized perspective size, spherical shading, short bubble wake, soft shadow and impact compression |
| `AudioManager` | Decoded MP3 gameplay sounds, muffling filter, stereo placement |
| `Settings`, `UI` | Validated persistence and accessible HTML controls / dialogs |

Rendering is 2D canvas with perspective projection of 3D positions. The ball grows more noticeably toward the camera, with spherical shading, a crisp edge, a short wake of translucent bubbles that rise and fade, and a soft ground shadow. Floor contacts disturb a little silt; wall contacts release brief bubble sprays and subtly compress the ball at impact. The size emphasis is visual; physical ball size and hit rules stay the same. The camera gently follows play while keeping the enclosure in frame. Ball motion uses exponential water drag, reduced effective gravity, surface-specific restitution, and separately modelled topspin / slice and sidespin. It is a stylized underwater adaptation rather than a fluid simulation.

## Additional player inputs

All four slots consume the same command shape:

```js
{ move: { x: 0, y: 0 }, aim: { x: 0, y: 0 },
  planted: false, // optional; stop immediately while preparing or buffering a hit
  shot: null /* or { type: 'attack' | 'neutral' | 'defense', charge: 0..1 } */ }
```

The `shot` is a single release event, not a held button. It may include its own `aim` vector captured at release; otherwise the command's top-level `aim` is used. Movement uses court coordinates: positive x is court-right, positive y points toward the far end. Analog magnitudes remain proportional; diagonal input is normalized. The keyboard resolves Space direction relative to the player's current end; other controllers can submit a shot type directly. Local controller context includes `viewSign` (1 or -1) for adapting screen directions. Remote commands continue to use court coordinates regardless of the local viewing option.

For example, in the browser console:

```js
const { game, controllers } = window.deepCourt;

// Replace your partner in slot 1 with a second human's gamepad (A attacks; B defends).
game.setController(1, new controllers.GamepadController(0));

// Replace opponent slot 2 with a transport-independent remote input.
const remote = new controllers.RemoteController();
game.setController(2, remote);
remote.submit({
  sequence: 1,
  move: { x: 0.4, y: -0.2 },
  aim: { x: -0.5, y: 0 },
  shot: { type: 'defense', charge: 0.6 }
});
```

`RemoteController` bounds inputs, rejects stale sequence numbers, emits each shot once, and stops movement after 300 ms without fresh commands. A network transport, lobby, server authority, synchronization, and latency compensation are **not implemented**. They can feed commands into this boundary later. Additional keyboard layouts should subclass `PlayerController` with their own key mapping rather than sharing the first player's input state.

AI estimates incoming velocity from observed ball positions. It adjusts its position while it reads the flight and uses a more precise interception point as the read improves. Easy anticipates a straightforward back-glass rebound and reads more complicated angles after the ball hits the glass. Stronger levels can plan for more glass contacts. The planner accounts for each fish’s current velocity, braking, acceleration and movement cap. A fish preparing for a glass return can move aside to let the inbound ball pass. The closest eligible AI usually attempts a legal ball once it enters racket reach, even while reading a new shot or rebound. A human partner already preparing nearby gets space to swing.

AI shot placement varies once per actual racket contact, using a seeded random stream independent of player aiming errors. Difficulty controls the frequency of underhit lobs and loose returns as well as ordinary lateral/depth scatter; rushed contacts increase the variation. Short lobs keep a real high trajectory but land nearer the middle, leaving reachable overheads. Loose returns sometimes pass close to an opponent's racket instead of always going deep or away from the player. The trajectory solver checks the intended arc. Shared contact errors are applied afterward, so the solver cannot repair a mishit into another safe return. All outcomes follow ordinary physics and rules; receiver and service rules are unchanged.

Incoming pace, time to set up, travel, braking and racket stretch affect the reply. A balanced defender can handle pace. A rushed defender has less power ready and can respond with a block, a lob, or a shot that loses lift or placement. The AI reassesses pressure at contact. Faster levels need less time to set up, and surface contacts keep the current shot’s preparation.

Against a deep lob, the AI can wait for a reachable bounce or glass rebound. A high rebound with enough swing room often draws a controlled bajada. A balanced defender can drive a high rebound harder when it sits well clear of the glass. Tight contacts still draw softer replies or a counter-lob, and a short lob offers a smash from a balanced stance. All difficulties use these choices, with stronger levels looking for a bajada more often. Shot choice and contact thresholds vary slightly from one lob to the next.

After their own shot, both AI teammates assess reachable high contacts on the opposing side. An attackable short lob makes them hold back or retreat together toward a defensive depth, instead of automatically charging the net. Deep shots and short low balls that do not offer a comfortable overhead still permit advancing. Recovery depth varies slightly per stroke and stays fixed through the flight, preventing repeated advance/retreat changes. The assessment uses the ball trajectory and opponents' positions, without reading the human's charging or aim inputs.

Attack power builds as the AI gets near its intended racket position. An overhead in reach can be played immediately with whatever power is ready. Stronger levels build that power faster. An unexpected mesh kick makes the next interception estimate less certain until the AI has observed the new direction.

After a first-serve fault, AI uses controlled second-serve power and a target toward the middle, with margin from the side fence and service line. Fence impacts play a distinct metallic rattle through the underwater audio filter. Each actual fence contact has a 50% chance of an uneven sideways or vertical kick, with no extra rebound energy. Glass remains predictable. Predictions do not sample future random kicks; the AI reacts when a fence impact changes the actual trajectory. A serve touching the fence still faults.

Racket-contact errors are shared by human, gamepad, remote and AI players. Low attacking contacts, stretched footwork, limited space beside glass and recent fence deflections raise the risk. A mishit loses lift, carries too far or leaves sideways; the live ball must actually hit the net, enclosure or floor for the point to end. Net failures report **Ball hit the net**, while a tape clip that crosses and bounces legally remains live. Clean defensive taps remain dependable. Balanced reduces human contact-error probability compared with Precise. Error rolls are seeded once per incoming stroke/player and cannot be rerolled by frames or previews.

The initial return-failure calibration targets are below. They are game-design targets for comparable contacts, not guarantees for every shot. Weak legal replies are counted separately, and unreachable balls still win through positioning and physics. The fence row measures legal shots that actually reach the mesh before interception; it overlaps the contact categories rather than adding a second penalty.

| Contact / scoring benchmark | Easy | Medium | Hard |
| --- | --- | --- | --- |
| Comfortable and prepared | 0–3% | 0–2% | 0–1% |
| Clearly pressured | 15–25% | 8–15% | 3–8% |
| Severely rushed, low or cramped | 35–55% | 18–35% | 10–20% |
| Fence shots: overall scoring target | ~30% | ~25% | ~20% |

`tests/return-errors.test.js` checks real outgoing trajectories across 1,000 seeds per contact/level, including actual net and enclosure losses. `tests/fence-returns.test.js` uses keyboard Rulos with active AI defenders at both ends and sides across 100 seeds per AI level. It holds ball speed at 1.00× and body-hit faults off to compare the AI levels, following the first return until a legal landing or a point.

The fish hold broad, round padel faces on short grips close to their bodies. Their larger faces give every assistance level extra racket reach. On Easy and Medium, the ball passes through players. On Hard and Extreme, a direct torso hit loses the point. Fin and tail-edge passes are allowed because contact uses a small rounded body core. Valid racket contacts always take priority, including buffered swings when the ball moves into range during a physics step. Player movement and swing timing remain manual.

## Checks

```sh
npm run check
npm test
```

The Node suite covers scoring, rule decisions, trajectory / collision behavior, contextual strokes, remote inputs, persistence, and deterministic full-game simulation. Browser checks are at `/tests/browser.html?scene=game`; `welcome`, `menu`, `guide`, and `simulation` are also supported. The browser fixture controls the animation clock, exercises real DOM inputs and dialogs, checks actual canvas pixels and MP3 decoding, and reports its JSON results to the console and development server. Its final `/__qa__` reporting request returns 204 with the supplied server. On a basic static server it returns 404 instead; the report remains readable in the console and server log.

For phone layout QA, use `/tests/browser.html?scene=mobile&phone=1&width=390&height=844&audio=skip`; repeat at 375×667, 430×932, and 844×390. `phone=1` emulates a coarse primary pointer in the fixture. Its checks include control target size, court clearance, on-screen controls and the phone guide. The Node mobile tests exercise independent fingers, neutral selection, proportional movement, release-time aim, real player buffering, safe-area camera bounds, serving, pause/rotation cancellation, and restoration of desktop preferences. Physical iPhone Safari and Android Chrome play-testing is still needed to assess thumb comfort and sustained rendering performance.

## Assets

All images and MP3s are in `resources/`. The fish, icon, and underwater sound effects are original procedural assets. There are no external artwork, font, or sound dependencies.

Defensive rally shots have a soft double bump, while attack shots, neutral shots, and serves use the standard racket sound. Smashes and boasts have their own cues. Hit volume follows swing power and outgoing ball speed. Bounces get louder as the ball hits the surface harder.

A rising chime marks a point for your team. A falling chime marks a point for the opponents.

Regenerate the SVG fish and icon with `node tools/generate-art.js`. Regenerate the MP3s with `python3 tools/generate-audio.py /path/to/libmp3lame`; append an asset name, such as `fence` or `smash`, to regenerate just that sound. That development utility requires an available LAME shared library. Neither generator is needed to run the game.
