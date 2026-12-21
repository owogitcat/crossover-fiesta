// Registers every scene after Act 1 (middle and finale).
const mid = require('./scenes_mid.cjs');
const fin = require('./scenes_final.cjs');

function register(add, charRegion, T, BAR, ENVS, CS) {
  mid.register(add, charRegion, T, BAR, ENVS, CS);
  fin.registerFinal(add, charRegion, T, BAR);
}

module.exports = { register };
