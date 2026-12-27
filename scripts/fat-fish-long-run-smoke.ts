import * as landingGame from '../src/lib/fat-fish-game'
import * as cardGame from '../opencard/src/lib/fat-fish-game'

type GameApi = typeof landingGame

const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

const isFiniteNumber = (value: number) => Number.isFinite(value)

const runScenario = (name: string, api: GameApi, viewportHeight?: number) => {
  const tank = viewportHeight === undefined ? api.TANK : api.tankForHeight(viewportHeight)
  const results: Array<{ run: number; drops: number; merges: number; maxLevel: number; status: string; score: number }> = []

  for (let run = 0; run < 3; run += 1) {
    const game = viewportHeight === undefined ? api.createGame() : api.createGame(0, viewportHeight)
    game.status = 'playing'
    let lastScore = 0
    let dropIndex = 0
    let gameOver = false

    for (let frame = 0; frame < 90 * 60; frame += 1) {
      if (game.status === 'paused' && game.goalPromptVisible) {
        assert(api.continueAfterGoal(game), `${name} failed to continue after goal on run ${run + 1}`)
      }
      if (game.status === 'gameover') {
        gameOver = true
        break
      }
      if (game.status !== 'paused' && game.settlingMs <= 0 && frame % 18 === 0) {
        const radius = api.fishVisualRadius(game.currentLevel)
        const minX = tank.left + radius
        const maxX = tank.right - radius
        const span = Math.max(0, maxX - minX)
        api.setAim(game, minX + ((dropIndex * 37 + run * 19) % Math.max(1, Math.floor(span + 1))))
        assert(api.dropCurrentFish(game), `${name} rejected a valid drop on run ${run + 1}`)
        dropIndex += 1
      }

      api.updateGame(game, 16)
      assert(game.score >= lastScore, `${name} score decreased on run ${run + 1}`)
      lastScore = game.score

      const ids = new Set<number>()
      for (const fish of game.fish) {
        assert(!ids.has(fish.id), `${name} duplicated fish id ${fish.id}`)
        ids.add(fish.id)
        assert(
          [fish.x, fish.y, fish.vx, fish.vy].every(isFiniteNumber),
          `${name} produced a non-finite fish on run ${run + 1}`,
        )
        const visualRadius = api.fishVisualRadius(fish.level)
        assert(fish.x - visualRadius >= tank.left - 0.01, `${name} crossed left boundary on run ${run + 1}`)
        assert(fish.x + visualRadius <= tank.right + 0.01, `${name} crossed right boundary on run ${run + 1}`)
        assert(fish.y - visualRadius >= tank.top - 0.01, `${name} crossed top boundary on run ${run + 1}`)
        assert(fish.y + visualRadius <= tank.bottom + 0.01, `${name} crossed bottom boundary on run ${run + 1}`)
      }
    }

    const reset = viewportHeight === undefined ? api.createGame() : api.createGame(0, viewportHeight)
    assert(reset.score === 0 && reset.totalDrops === 0 && reset.merges === 0, `${name} reset state was not clean`)
    results.push({ run: run + 1, drops: game.totalDrops, merges: game.merges, maxLevel: game.maxLevel, status: gameOver ? 'gameover' : game.status, score: game.score })
  }

  return results
}

const originalRandom = Math.random
let seed = 0x5eed1234
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 0x100000000
}

try {
  const results = {
    landing: runScenario('landing', landingGame, landingGame.LOGICAL_HEIGHT),
    opencard: runScenario('opencard', cardGame),
  }
  console.log(JSON.stringify({ ok: true, durationSeconds: 90, results }))
} finally {
  Math.random = originalRandom
}
