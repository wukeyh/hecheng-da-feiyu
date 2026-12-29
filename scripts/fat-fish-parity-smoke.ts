import * as landingGame from '../src/lib/fat-fish-game'
import * as cardGame from '../opencard/src/lib/fat-fish-game'

type GameApi = {
  MAX_LEVEL: number
  fishRadius: (level: number) => number
  fishVisualRadius: (level: number) => number
  createGame: (...args: any[]) => any
  snapshotGame: (game: any) => any
  updateGame: (game: any, deltaMs: number) => void
  continueAfterGoal: (game: any) => boolean
  finishGame: (game: any) => boolean
}

const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

const sharedSnapshot = (api: GameApi, game: any) => {
  const snapshot = api.snapshotGame(game)
  return {
    score: snapshot.score,
    maxLevel: snapshot.maxLevel,
    merges: snapshot.merges,
    mergeScore: snapshot.mergeScore,
    comboBonus: snapshot.comboBonus,
    goalReached: snapshot.goalReached,
    goalPromptVisible: snapshot.goalPromptVisible,
    status: snapshot.status,
  }
}

const runMergeScenario = (name: string, api: GameApi) => {
  const game = api.createGame()
  game.status = 'playing'

  for (let level = 0; level < api.MAX_LEVEL; level += 1) {
    const radius = api.fishRadius(level)
    game.status = 'playing'
    game.goalPromptVisible = false
    game.settlingMs = 0
    game.fish = [
      { id: level * 2 + 1, level, x: 180 - radius * 0.2, y: 180, vx: 0, vy: 0, rotation: 0 },
      { id: level * 2 + 2, level, x: 180 + radius * 0.2, y: 180, vx: 0, vy: 0, rotation: 0 },
    ]
    api.updateGame(game, 0)
    const merged = game.fish.find((fish: any) => fish.level === level + 1)
    assert(merged, `${name} missed level ${level + 2} merge`)
    if (merged) {
      const visualRadius = api.fishVisualRadius(merged.level)
      assert(Number.isFinite(merged.x) && Number.isFinite(merged.y), `${name} produced a non-finite merge position`)
      assert(visualRadius > 0, `${name} produced an invalid visual radius`)
    }
  }

  const reached = sharedSnapshot(api, game)
  assert(reached.maxLevel === api.MAX_LEVEL, `${name} did not reach the maximum level`)
  assert(reached.merges === api.MAX_LEVEL, `${name} merge count drifted`)
  assert(reached.goalReached && reached.goalPromptVisible && reached.status === 'paused', `${name} goal state drifted`)
  assert(api.continueAfterGoal(game) && game.status === 'playing', `${name} could not continue after the goal`)
  const scoreBeforeFinish = game.score
  assert(api.finishGame(game) && game.status === 'gameover', `${name} manual finish failed`)
  assert(game.score === scoreBeforeFinish, `${name} manual finish changed the score`)
  assert(!api.continueAfterGoal(game), `${name} resumed after game over`)
  return reached
}

const landingSnapshot = runMergeScenario('landing', landingGame)
const cardSnapshot = runMergeScenario('opencard', cardGame)
assert(JSON.stringify(landingSnapshot) === JSON.stringify(cardSnapshot), 'shared merge rules diverged between landing and opencard')

const pausedLanding = landingGame.createGame()
pausedLanding.status = 'gameover'
pausedLanding.goalPromptVisible = true
assert(!landingGame.continueAfterGoal(pausedLanding), 'landing resumed from an invalid goal state')

const pausedCard = cardGame.createGame()
pausedCard.status = 'gameover'
pausedCard.goalPromptVisible = true
assert(!cardGame.continueAfterGoal(pausedCard), 'opencard resumed from an invalid goal state')

console.log(JSON.stringify({ ok: true, shared: landingSnapshot }))
