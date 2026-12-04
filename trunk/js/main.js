import Settings from './Settings.js';
import Game from './Game.js';
import UI from './UI.js';
import PlayerController from './PlayerController.js';
import AIController from './AIController.js';
import KeyboardController from './KeyboardController.js';
import GamepadController from './GamepadController.js';
import RemoteController from './RemoteController.js';

const settings = new Settings();
const game = new Game(document.querySelector('#court'), settings, document.querySelector('#first-person-view'));
new UI(game, settings);

// A small, intentional host API. Controllers share the same command contract.
// Networking can feed RemoteController without reaching into physics or scoring.
window.deepCourt = Object.freeze({ game, settings,
  controllers: Object.freeze({ PlayerController, AIController, KeyboardController, GamepadController, RemoteController })
});
