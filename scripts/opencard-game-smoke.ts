import {
  continueAfterGoal,
  createGame,
  dropCurrentFish,
  finishGame,
  fishRadius,
  fishVisualRadius,
  MAX_LEVEL,
  setAim,
  snapshotGame,
  TANK,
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
  const merged = game.fish.find((fish) => fish.level === level + 1)
  assert(merged, `missing opencard level ${level + 2}`)
  if (merged) {
    const visualRadius = fishVisualRadius(merged.level)
    assert(merged.x - visualRadius >= TANK.left - 0.001, `opencard merged fish crossed left boundary at level ${level + 2}`)
    assert(merged.x + visualRadius <= TANK.right + 0.001, `opencard merged fish crossed right boundary at level ${level + 2}`)
    assert(merged.y - visualRadius >= TANK.top - 0.001, `opencard merged fish crossed top boundary at level ${level + 2}`)
    assert(merged.y + visualRadius <= TANK.bottom + 0.001, `opencard merged fish crossed bottom boundary at level ${level + 2}`)
  }
}

const drop = createGame()
drop.status = 'playing'
drop.currentLevel = MAX_LEVEL
setAim(drop, -999)
assert(dropCurrentFish(drop), 'opencard edge drop was rejected')
updateGame(drop, 0)
const dropped = drop.fish[0]
const droppedRadius = fishVisualRadius(dropped.level)
assert(dropped.x - droppedRadius >= TANK.left - 0.001, 'opencard dropped fish crossed left boundary')
assert(dropped.x + droppedRadius <= TANK.right + 0.001, 'opencard dropped fish crossed right boundary')
assert(dropped.y - droppedRadius >= TANK.top - 0.001, 'opencard dropped fish crossed top boundary')
assert(dropped.y + droppedRadius <= TANK.bottom + 0.001, 'opencard dropped fish crossed bottom boundary')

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
