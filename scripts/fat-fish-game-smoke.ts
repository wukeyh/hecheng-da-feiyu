import {
  continueAfterGoal,
  createGame,
  finishGame,
  fishRadius,
  MAX_LEVEL,
  snapshotGame,
  updateGame,
} from '../src/lib/fat-fish-game'

const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

const game = createGame()
game.status = 'playing'

for (let level = 0; level < MAX_LEVEL; level += 1) {
  game.status = 'playing'
  game.goalPromptVisible = false
  game.settlingMs = 0
  const radius = fishRadius(level)
  game.fish = [
    { id: 1000 + level * 2, level, x: 180 - radius * 0.2, y: 320, vx: 0, vy: 0, rotation: 0 },
    { id: 1001 + level * 2, level, x: 180 + radius * 0.2, y: 320, vx: 0, vy: 0, rotation: 0 },
  ]
  updateGame(game, 0)
  assert(game.fish.some((fish) => fish.level === level + 1), `missing merged level ${level + 2}`)
  if (level + 1 < MAX_LEVEL) assert(game.status === 'playing', 'game paused before final level')
}

const reached = snapshotGame(game)
assert(reached.maxLevel === MAX_LEVEL, 'maximum level was not reached')
assert(reached.merges === MAX_LEVEL, 'merge count is incorrect')
assert(game.goalPromptVisible && game.status === 'paused', 'goal prompt was not shown')
assert(continueAfterGoal(game) && game.status === 'playing', 'continue challenge failed')
const scoreBeforeFinish = game.score
assert(finishGame(game) && game.status === 'gameover', 'manual settlement failed')
assert(game.score === scoreBeforeFinish, 'manual settlement changed score')

const reset = createGame()
assert(reset.score === 0 && reset.merges === 0 && !reset.goalReached, 'restart state is not clean')

console.log(JSON.stringify({
  ok: true,
  maxLevel: reached.maxLevel,
  merges: reached.merges,
  score: scoreBeforeFinish,
  gameOverReason: game.gameOverReason,
}))
