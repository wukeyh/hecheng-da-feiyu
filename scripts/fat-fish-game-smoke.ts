import {
  continueAfterGoal,
  createGame,
  dropCurrentFish,
  finishGame,
  fishVisualRadius,
  fishRadius,
  LOGICAL_HEIGHT,
  MAX_LEVEL,
  setAim,
  snapshotGame,
  tankForHeight,
  updateGame,
} from '../src/lib/fat-fish-game'

const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

const game = createGame()
game.status = 'playing'
const tank = tankForHeight(LOGICAL_HEIGHT)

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
  const merged = game.fish.find((fish) => fish.level === level + 1)
  assert(merged, `missing merged level ${level + 2}`)
  if (merged) {
    const visualRadius = fishVisualRadius(merged.level)
    assert(merged.x - visualRadius >= tank.left - 0.001, `merged fish crossed left boundary at level ${level + 2}`)
    assert(merged.x + visualRadius <= tank.right + 0.001, `merged fish crossed right boundary at level ${level + 2}`)
    assert(merged.y - visualRadius >= tank.top - 0.001, `merged fish crossed top boundary at level ${level + 2}`)
    assert(merged.y + visualRadius <= tank.bottom + 0.001, `merged fish crossed bottom boundary at level ${level + 2}`)
  }
  if (level + 1 < MAX_LEVEL) assert(game.status === 'playing', 'game paused before final level')
}

const drop = createGame(0, LOGICAL_HEIGHT)
drop.status = 'playing'
drop.currentLevel = MAX_LEVEL
setAim(drop, -999)
assert(dropCurrentFish(drop), 'edge drop was rejected')
updateGame(drop, 0)
const dropped = drop.fish[0]
const droppedRadius = fishVisualRadius(dropped.level)
assert(dropped.x - droppedRadius >= tank.left - 0.001, 'dropped fish crossed left boundary')
assert(dropped.x + droppedRadius <= tank.right + 0.001, 'dropped fish crossed right boundary')
assert(dropped.y - droppedRadius >= tank.top - 0.001, 'dropped fish crossed top boundary')
assert(dropped.y + droppedRadius <= tank.bottom + 0.001, 'dropped fish crossed bottom boundary')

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
