import {
  continueAfterGoal,
  createGame,
  finishGame,
  fishRadius,
  MAX_LEVEL,
  snapshotGame,
  updateGame,
} from '../opencard/src/lib/fat-fish-game'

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
    { id: 2000 + level * 2, level, x: 180 - radius * 0.2, y: 180, vx: 0, vy: 0, rotation: 0 },
    { id: 2001 + level * 2, level, x: 180 + radius * 0.2, y: 180, vx: 0, vy: 0, rotation: 0 },
  ]
  updateGame(game, 0)
  assert(game.fish.some((fish) => fish.level === level + 1), `missing opencard level ${level + 2}`)
}

const reached = snapshotGame(game)
assert(reached.maxLevel === MAX_LEVEL, 'opencard did not reach LV.10')
assert(reached.goalPromptVisible && game.status === 'paused', 'opencard goal prompt missing')
assert(continueAfterGoal(game) && game.status === 'playing', 'opencard continue failed')
assert(finishGame(game) && game.status === 'gameover', 'opencard finish failed')

console.log(JSON.stringify({
  ok: true,
  maxLevel: reached.maxLevel,
  merges: reached.merges,
  score: reached.score,
  gameOverReason: game.gameOverReason,
}))
