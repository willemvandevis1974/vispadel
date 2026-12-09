/** Physical and perceptual limits of each difficulty's computer-controlled fish. */
export default class AIProfile {
  static LEVELS = Object.freeze({
    easy: Object.freeze({
      maxSpeed: 2, setupTime: .30, fenceReaction: .16, observation: .14, horizon: 1.22,
      readAngle: .14, glass: 1, straightGlassOnly: true, windup: .65, attackPace: .86, attackCharge: .58,
      shortLob: .46, looseReturn: .32, depthSpread: 1, sideSpread: .7,
      pressured: .20, severe: .48, fence: .54, pressureTolerance: 1.16,
      improvisation: .62, aimPreference: 1.2, readReturn: false, setupValue: 0, bajadaSetup: .42
    }),
    medium: Object.freeze({
      maxSpeed: 2.5, setupTime: .18, fenceReaction: .11, observation: .09, horizon: 2,
      readAngle: .035, glass: 1, straightGlassOnly: false, windup: .46, attackPace: .94, attackCharge: .65,
      shortLob: .28, looseReturn: .17, depthSpread: .6, sideSpread: .4,
      pressured: .115, severe: .275, fence: .37, pressureTolerance: .90,
      improvisation: .36, aimPreference: 2, readReturn: false, setupValue: 0, bajadaSetup: .50
    }),
    hard: Object.freeze({
      maxSpeed: 3.4, setupTime: .08, fenceReaction: .07, observation: .058, horizon: 2.75,
      readAngle: .014, glass: 2, straightGlassOnly: false, windup: .30, attackPace: 1, attackCharge: .78,
      shortLob: .08, looseReturn: .04, depthSpread: .25, sideSpread: .18,
      pressured: .055, severe: .15, fence: .26, pressureTolerance: .66,
      improvisation: .19, aimPreference: 3, readReturn: true, setupValue: 0, bajadaSetup: .60
    }),
    extreme: Object.freeze({
      maxSpeed: 4.4, setupTime: .08, fenceReaction: .06, observation: .042, horizon: 3.2,
      readAngle: .007, glass: 3, straightGlassOnly: false, windup: .26, attackPace: 1, attackCharge: .78,
      shortLob: .045, looseReturn: .022, depthSpread: .15, sideSpread: .10,
      pressured: .035, severe: .105, fence: .21, pressureTolerance: .62,
      improvisation: .12, aimPreference: 4, readReturn: true, setupValue: .35, bajadaSetup: .70
    })
  });

  static forDifficulty(difficulty) {
    return Object.hasOwn(this.LEVELS, difficulty) ? this.LEVELS[difficulty] : this.LEVELS.easy;
  }
}
