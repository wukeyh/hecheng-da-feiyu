import { COMBO_WINDOW_MS, DANGER_GRACE_MS, DROP_WEIGHT_PHASES, FISH_LEVELS, MAX_LEVEL, SETTLING_WINDOW_MS, clampFishLevel } from './fat-fish-config'

export { MAX_LEVEL } from './fat-fish-config'
export type GameStatus = 'ready' | 'playing' | 'paused' | 'gameover'
export type GameOverReason = 'danger-line' | 'manual' | null

export type Fish = {
  id: number
  level: number
  x: number
  y: number
  vx: number
  vy: number
  rotation: number
}

export type GameModel = {
  fish: Fish[]
  currentLevel: number
  nextLevel: number
  score: number
  maxLevel: number
  combo: number
  dangerMs: number
  settlingMs: number
  lastMergeAt: number
  timeMs: number
  totalDrops: number
  merges: number
  maxCombo: number
  mergeScore: number
  comboBonus: number
  gameOverReason: GameOverReason
  goalReached: boolean
  goalPromptVisible: boolean
  aimX: number
  status: GameStatus
  effectText: string
  effectUntil: number
  mergeFlashMs: number
  mergeLevel: number
  mergeX: number
  mergeY: number
}

export type GameSnapshot = Pick<GameModel, 'score' | 'maxLevel' | 'combo' | 'maxCombo' | 'mergeScore' | 'comboBonus' | 'totalDrops' | 'merges' | 'timeMs' | 'gameOverReason' | 'goalReached' | 'goalPromptVisible' | 'status' | 'currentLevel' | 'nextLevel' | 'dangerMs' | 'settlingMs' | 'effectText'>

export const LOGICAL_WIDTH = 360
// The interest-card face is a compact square-ish viewport. Keeping a dedicated
// logical height prevents the 360x500 landing-page board from being vertically
// squeezed by the card host.
export const CARD_LOGICAL_HEIGHT = 360
export const LOGICAL_HEIGHT = CARD_LOGICAL_HEIGHT
export const TANK = { left: 8, top: 8, right: 352, bottom: 352 }
export const DANGER_LINE = 70
const FISH_RADIUS = FISH_LEVELS.map((level) => level.radius)
let nextFishId = 1

export const fishName = (level: number) => FISH_LEVELS[clampFishLevel(level)].name
export const fishRadius = (level: number) => FISH_LEVELS[clampFishLevel(level)].radius
export const fishColor = (level: number) => FISH_LEVELS[clampFishLevel(level)].color
export const fishAccent = (level: number) => FISH_LEVELS[clampFishLevel(level)].accent
export const fishScore = (level: number) => FISH_LEVELS[clampFishLevel(level)].score
// Sprite frames are drawn at 2.8 times the physics diameter.
export const FISH_VISUAL_RADIUS_SCALE = 1.4
export const fishVisualRadius = (level: number) => fishRadius(level) * FISH_VISUAL_RADIUS_SCALE


const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

const randomNextLevel = (elapsedMs: number) => {
  const phase = Math.min(DROP_WEIGHT_PHASES.length - 1, Math.floor(elapsedMs / 30000))
  const roll = Math.random()
  const weights = DROP_WEIGHT_PHASES[phase]
  let cumulative = 0
  for (let level = 0; level < weights.length; level += 1) {
    cumulative += weights[level]
    if (roll < cumulative) return level
  }
  return 0
}

export const createGame = (highScore = 0): GameModel => ({
  fish: [], currentLevel: 0, nextLevel: randomNextLevel(0), score: 0, maxLevel: 0, combo: 0,
  dangerMs: 0, settlingMs: 0, lastMergeAt: -99999, timeMs: 0, totalDrops: 0, merges: 0,
  maxCombo: 0, mergeScore: 0, comboBonus: 0, gameOverReason: null, goalReached: false, goalPromptVisible: false,
  aimX: (TANK.left + TANK.right) / 2, status: 'ready', effectText: '拖动瞄准，松手投放', effectUntil: 0,
  mergeFlashMs: 0, mergeLevel: 0, mergeX: LOGICAL_WIDTH / 2, mergeY: LOGICAL_HEIGHT / 2,
})

export const snapshotGame = (game: GameModel): GameSnapshot => ({
  score: game.score, maxLevel: game.maxLevel, combo: game.combo, maxCombo: game.maxCombo,
  mergeScore: game.mergeScore, comboBonus: game.comboBonus, totalDrops: game.totalDrops, merges: game.merges,
  timeMs: game.timeMs, gameOverReason: game.gameOverReason, goalReached: game.goalReached, goalPromptVisible: game.goalPromptVisible,
  status: game.status, currentLevel: game.currentLevel, nextLevel: game.nextLevel, dangerMs: game.dangerMs,
  settlingMs: game.settlingMs, effectText: game.timeMs < game.effectUntil ? game.effectText : '',
})

export const canDrop = (game: GameModel) => game.status !== 'gameover' && game.status !== 'paused' && game.settlingMs <= 0

export const continueAfterGoal = (game: GameModel) => {
  if (!game.goalPromptVisible) return false
  game.goalPromptVisible = false
  game.status = 'playing'
  game.effectText = '继续挑战'
  game.effectUntil = game.timeMs + 900
  return true
}

export const finishGame = (game: GameModel) => {
  if (game.status === 'gameover') return false
  game.goalPromptVisible = false
  game.gameOverReason = 'manual'
  game.status = 'gameover'
  game.effectText = '本局结算'
  game.effectUntil = game.timeMs + 1200
  return true
}

export const setAim = (game: GameModel, x: number) => {
  const radius = fishVisualRadius(game.currentLevel)
  game.aimX = clamp(x, TANK.left + radius, TANK.right - radius)
}

export const dropCurrentFish = (game: GameModel) => {
  if (!canDrop(game)) return false
  const radius = fishVisualRadius(game.currentLevel)
  game.fish.push({ id: nextFishId++, level: game.currentLevel, x: clamp(game.aimX, TANK.left + radius, TANK.right - radius), y: TANK.top + radius + 5, vx: 0, vy: 20, rotation: 0 })
  game.status = 'playing'
  game.settlingMs = SETTLING_WINDOW_MS
  game.totalDrops += 1
  game.currentLevel = game.nextLevel
  game.nextLevel = randomNextLevel(game.timeMs)
  game.effectText = '落水！'
  game.effectUntil = game.timeMs + 500
  return true
}

const separateFish = (a: Fish, b: Fish, overlap: number, nx: number, ny: number) => {
  const total = a.level + b.level + 2
  const aShare = (b.level + 1) / total
  const bShare = (a.level + 1) / total
  a.x -= nx * overlap * aShare
  a.y -= ny * overlap * aShare
  b.x += nx * overlap * bShare
  b.y += ny * overlap * bShare
  const relativeVelocity = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (relativeVelocity > 0) return
  const impulse = relativeVelocity * 0.42
  a.vx -= impulse * nx
  a.vy -= impulse * ny
  b.vx += impulse * nx
  b.vy += impulse * ny
}

const resolveBoundary = (fish: Fish) => {
  const radius = fishVisualRadius(fish.level)
  if (fish.x - radius < TANK.left) { fish.x = TANK.left + radius; fish.vx = Math.abs(fish.vx) * 0.48 }
  if (fish.x + radius > TANK.right) { fish.x = TANK.right - radius; fish.vx = -Math.abs(fish.vx) * 0.48 }
  if (fish.y - radius < TANK.top) {
    fish.y = TANK.top + radius
    fish.vy = Math.abs(fish.vy) * 0.25
  }
  if (fish.y + radius > TANK.bottom) {
    fish.y = TANK.bottom - radius
    fish.vy = -Math.abs(fish.vy) * 0.25
    fish.vx *= 0.88
    if (Math.abs(fish.vy) < 15) fish.vy = 0
  }
}

const mergePair = (game: GameModel, a: Fish, b: Fish) => {
  const level = Math.min(MAX_LEVEL, a.level + 1)
  const radius = fishVisualRadius(level)
  const merged: Fish = {
    id: nextFishId++, level,
    x: clamp((a.x + b.x) / 2, TANK.left + radius, TANK.right - radius),
    y: clamp((a.y + b.y) / 2, TANK.top + radius, TANK.bottom - radius),
    vx: (a.vx + b.vx) * 0.35, vy: -150, rotation: (a.rotation + b.rotation) / 2,
  }
  game.fish = game.fish.filter((fish) => fish.id !== a.id && fish.id !== b.id)
  game.fish.push(merged)
  game.merges += 1
  game.maxLevel = Math.max(game.maxLevel, level)
  game.combo = game.timeMs - game.lastMergeAt < COMBO_WINDOW_MS ? game.combo + 1 : 1
  game.maxCombo = Math.max(game.maxCombo, game.combo)
  game.lastMergeAt = game.timeMs
  const baseScore = fishScore(level)
  game.mergeScore += baseScore
  game.comboBonus += baseScore * Math.max(0, game.combo - 1)
  game.score += baseScore * game.combo
  if (level === MAX_LEVEL && !game.goalReached) {
    game.goalReached = true
    game.goalPromptVisible = true
    game.status = 'paused'
  }
  game.effectText = level === MAX_LEVEL ? '大肥鱼诞生！' : game.combo > 1 ? '连锁 ×' + game.combo : fishName(level) + ' 合成成功'
  game.effectUntil = game.timeMs + 950
  game.mergeFlashMs = level === MAX_LEVEL ? 1150 : 620
  game.mergeLevel = level
  game.mergeX = merged.x
  game.mergeY = merged.y
}

const resolveCollisions = (game: GameModel) => {
  const mergePairs: Array<[Fish, Fish]> = []
  const usedInMerge = new Set<number>()
  for (let i = 0; i < game.fish.length; i += 1) {
    const a = game.fish[i]
    for (let j = i + 1; j < game.fish.length; j += 1) {
      const b = game.fish[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.sqrt(dx * dx + dy * dy) || 0.001
      const radiusSum = fishRadius(a.level) + fishRadius(b.level)
      if (distance >= radiusSum) continue
      const nx = dx / distance
      const ny = dy / distance
      const overlap = radiusSum - distance
      if (a.level === b.level && a.level < MAX_LEVEL && !usedInMerge.has(a.id) && !usedInMerge.has(b.id)) {
        mergePairs.push([a, b])
        usedInMerge.add(a.id)
        usedInMerge.add(b.id)
      } else {
        separateFish(a, b, overlap, nx, ny)
      }
    }
  }
  mergePairs.slice(0, 4).forEach(([a, b]) => mergePair(game, a, b))
}

export const updateGame = (game: GameModel, deltaMs: number) => {
  if (game.status === 'gameover' || game.status === 'paused') return
  const dtMs = Math.min(32, Math.max(0, deltaMs))
  const dt = dtMs / 1000
  game.timeMs += dtMs
  if (game.combo > 0 && game.timeMs - game.lastMergeAt >= COMBO_WINDOW_MS) game.combo = 0
  game.mergeFlashMs = Math.max(0, game.mergeFlashMs - dtMs)
  game.settlingMs = Math.max(0, game.settlingMs - dtMs)
  game.fish.forEach((fish) => {
    fish.vy += 760 * dt
    fish.vx *= Math.pow(0.995, dtMs / 16)
    fish.vy *= Math.pow(0.999, dtMs / 16)
    fish.x += fish.vx * dt
    fish.y += fish.vy * dt
    fish.rotation += fish.vx * dt * 0.008
    resolveBoundary(fish)
  })
  resolveCollisions(game)
  game.fish.forEach((fish) => resolveBoundary(fish))
  if (game.goalPromptVisible) return
  const inDanger = game.settlingMs <= 0 && game.fish.some((fish) => {
    const settled = fish.vy > -40 && Math.abs(fish.vy) < 42
    return settled && fish.y - fishVisualRadius(fish.level) <= DANGER_LINE
  })
  game.dangerMs = inDanger ? game.dangerMs + dtMs : Math.max(0, game.dangerMs - dtMs * 1.6)
  if (inDanger && game.dangerMs >= DANGER_GRACE_MS && game.fish.length > 0) {
    game.gameOverReason = 'danger-line'
    game.status = 'gameover'
    game.effectText = '成长场满了'
    game.effectUntil = game.timeMs + 1800
  }
}

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) => {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

const drawFish = (ctx: CanvasRenderingContext2D, fish: Fish, alpha = 1, sprite: any = null) => {
  const radius = fishRadius(fish.level)
  const levelSprite = Array.isArray(sprite) ? sprite[fish.level] : null
  if (levelSprite) {
    const size = radius * 2.8
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(fish.x, fish.y)
    ctx.rotate(fish.rotation)
    ctx.drawImage(levelSprite, -size / 2, -size / 2, size, size)
    ctx.restore()
    return
  }
  if (sprite && !Array.isArray(sprite)) {
    const columns = 4
    const rows = 2
    const column = fish.level % columns
    const row = Math.floor(fish.level / columns)
    const sourceX = Math.floor(column * sprite.width / columns)
    const sourceY = Math.floor(row * sprite.height / rows)
    const sourceRight = Math.floor((column + 1) * sprite.width / columns)
    const sourceBottom = Math.floor((row + 1) * sprite.height / rows)
    const size = radius * 2.8
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(fish.x, fish.y)
    ctx.rotate(fish.rotation)
    ctx.drawImage(sprite, sourceX, sourceY, sourceRight - sourceX, sourceBottom - sourceY, -size / 2, -size / 2, size, size)
    ctx.restore()
    return
  }
  const color = fishColor(fish.level)
  const accent = fishAccent(fish.level)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(fish.x, fish.y)
  ctx.rotate(fish.rotation)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-radius * 0.68, 0)
  ctx.lineTo(-radius * 1.16, -radius * 0.64)
  ctx.lineTo(-radius * 1.16, radius * 0.64)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(0, 0, radius, radius * 0.78, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.ellipse(radius * 0.16, radius * 0.2, radius * 0.54, radius * 0.28, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.42)'
  ctx.beginPath()
  ctx.ellipse(-radius * 0.24, -radius * 0.31, radius * 0.22, radius * 0.12, -0.45, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.arc(radius * 0.48, -radius * 0.2, Math.max(2.8, radius * 0.12), 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#173B5C'
  ctx.beginPath()
  ctx.arc(radius * 0.51, -radius * 0.19, Math.max(1.2, radius * 0.055), 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(9,42,58,0.28)'
  ctx.lineWidth = Math.max(1, radius * 0.035)
  ctx.beginPath()
  ctx.arc(radius * 0.06, 0, radius * 0.72, -0.35, 0.7)
  ctx.stroke()
  if (fish.level >= 4) {
    ctx.strokeStyle = 'rgba(255,255,255,0.44)'
    ctx.lineWidth = Math.max(1.5, radius * 0.045)
    ctx.beginPath()
    ctx.arc(-radius * 0.08, 0, radius * 0.62, 2.6, 3.8)
    ctx.stroke()
  }
  if (fish.level === MAX_LEVEL) {
    ctx.fillStyle = '#FFD166'
    ctx.beginPath()
    ctx.arc(-radius * 0.15, -radius * 0.94, radius * 0.1, 0, Math.PI * 2)
    ctx.arc(radius * 0.18, -radius * 0.98, radius * 0.1, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#FFD166'
    ctx.lineWidth = Math.max(1.5, radius * 0.04)
    ctx.beginPath()
    ctx.arc(0, -radius * 0.68, radius * 0.34, Math.PI, 0)
    ctx.stroke()
  }
  ctx.restore()
}

const drawMergeEffect = (ctx: CanvasRenderingContext2D, game: GameModel) => {
  if (game.mergeFlashMs <= 0) return
  const duration = game.mergeLevel === MAX_LEVEL ? 1150 : 620
  const progress = Math.min(1, 1 - game.mergeFlashMs / duration)
  const pulse = Math.sin(progress * Math.PI)
  const radius = fishRadius(game.mergeLevel)
  const effectRadius = radius * (1 + progress * 1.8)
  ctx.save()
  ctx.globalAlpha = Math.max(0, 1 - progress) * 0.9
  ctx.strokeStyle = game.mergeLevel === MAX_LEVEL ? '#FFD166' : '#B8F3E4'
  ctx.lineWidth = 2 + pulse * 3
  ctx.beginPath()
  ctx.arc(game.mergeX, game.mergeY, effectRadius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = game.mergeLevel === MAX_LEVEL ? '#FFD166' : '#B8F3E4'
  for (let index = 0; index < 6; index += 1) {
    const angle = index * Math.PI / 3 + game.timeMs * 0.002
    const distance = radius * (1.1 + progress * 1.8)
    ctx.beginPath()
    ctx.arc(game.mergeX + Math.cos(angle) * distance, game.mergeY + Math.sin(angle) * distance, 2 + pulse * 2, 0, Math.PI * 2)
    ctx.fill()
  }
  if (game.mergeLevel >= MAX_LEVEL - 1) {
    ctx.strokeStyle = '#FFF3B0'
    ctx.lineWidth = 2
    for (let index = 0; index < 4; index += 1) {
      const angle = index * Math.PI / 2 + Math.PI / 4
      const distance = radius * (1.2 + progress * 1.4)
      const x = game.mergeX + Math.cos(angle) * distance
      const y = game.mergeY + Math.sin(angle) * distance
      ctx.beginPath()
      ctx.moveTo(x - 5, y)
      ctx.lineTo(x + 5, y)
      ctx.moveTo(x, y - 5)
      ctx.lineTo(x, y + 5)
      ctx.stroke()
    }
  }
  ctx.restore()
}
const drawBackground = (ctx: CanvasRenderingContext2D, game: GameModel, background: any = null) => {
  if (background) {
    ctx.drawImage(background, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
    ctx.fillStyle = 'rgba(255,247,234,0.10)'
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  } else {
    ctx.fillStyle = '#DDF6FF'
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  }
  ctx.fillStyle = 'rgba(255,247,234,0.74)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(LOGICAL_WIDTH, 0)
  ctx.lineTo(LOGICAL_WIDTH, 70)
  ctx.bezierCurveTo(280, 94, 224, 42, 170, 68)
  ctx.bezierCurveTo(112, 96, 64, 50, 0, 80)
  ctx.closePath()
  ctx.fill()
  for (let i = 0; i < 11; i += 1) {
    const x = 18 + ((i * 67) % 324)
    const y = 24 + ((i * 61 + game.timeMs * (0.004 + (i % 3) * 0.002)) % (LOGICAL_HEIGHT - 42))
    const r = 2 + (i % 3)
    ctx.strokeStyle = 'rgba(47,79,145,0.26)'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.stroke()
    if (i % 4 === 0) {
      ctx.fillStyle = '#FFD86A'
      ctx.beginPath()
      ctx.arc(x + 8, y - 5, 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

const drawShowcaseFish = (ctx: CanvasRenderingContext2D, sprite: any) => {
  const showcaseFish: Fish[] = [
    { id: -101, level: 0, x: 48, y: TANK.bottom - fishVisualRadius(0) - 8, vx: 0, vy: 0, rotation: -0.08 },
    { id: -102, level: 1, x: 98, y: TANK.bottom - fishVisualRadius(1) - 8, vx: 0, vy: 0, rotation: 0.04 },
    { id: -103, level: 7, x: 180, y: TANK.bottom - fishVisualRadius(7) - 8, vx: 0, vy: 0, rotation: 0 },
    { id: -104, level: 1, x: 262, y: TANK.bottom - fishVisualRadius(1) - 8, vx: 0, vy: 0, rotation: -0.04 },
    { id: -105, level: 0, x: 313, y: TANK.bottom - fishVisualRadius(0) - 8, vx: 0, vy: 0, rotation: 0.08 },
  ]
  showcaseFish.forEach((fish) => drawFish(ctx, fish, 0.98, sprite))
}

export const drawGame = (ctx: CanvasRenderingContext2D, game: GameModel, sprite: any = null, background: any = null) => {
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  drawBackground(ctx, game, background)
  roundRect(ctx, TANK.left, TANK.top, TANK.right - TANK.left, TANK.bottom - TANK.top, 26)
  ctx.fillStyle = 'rgba(255,247,234,0.68)'
  ctx.fill()
  ctx.strokeStyle = '#2F4F91'
  ctx.lineWidth = 3
  ctx.stroke()

  ctx.save()
  roundRect(ctx, TANK.left, TANK.top, TANK.right - TANK.left, TANK.bottom - TANK.top, 26)
  ctx.clip()
  ctx.fillStyle = 'rgba(189,238,255,0.58)'
  ctx.fillRect(TANK.left, TANK.top, TANK.right - TANK.left, 56)
  ctx.fillStyle = 'rgba(141,230,240,0.28)'
  ctx.beginPath()
  ctx.moveTo(TANK.left, TANK.top + 56)
  ctx.bezierCurveTo(TANK.left + 72, TANK.top + 46, TANK.left + 128, TANK.top + 68, TANK.left + 190, TANK.top + 54)
  ctx.bezierCurveTo(TANK.left + 244, TANK.top + 42, TANK.right - 42, TANK.top + 65, TANK.right, TANK.top + 52)
  ctx.lineTo(TANK.right, TANK.top)
  ctx.lineTo(TANK.left, TANK.top)
  ctx.closePath()
  ctx.fill()
  ctx.setLineDash([6, 6])
  ctx.strokeStyle = game.dangerMs > 0 ? '#FF5A5F' : '#FF9D91'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(TANK.left, DANGER_LINE)
  ctx.lineTo(TANK.right, DANGER_LINE)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = 'rgba(47,79,145,0.72)'
  ctx.font = '600 10px sans-serif'
  ctx.fillText('危险线', TANK.left + 10, DANGER_LINE - 7)

  const sortedFish = [...game.fish].sort((a, b) => a.y - b.y)
  sortedFish.forEach((fish) => drawFish(ctx, fish, 1, sprite))
  if (game.fish.length === 0 && game.totalDrops === 0) drawShowcaseFish(ctx, sprite)
  if (game.status !== 'gameover') {
    const preview: Fish = { id: -1, level: game.currentLevel, x: game.aimX, y: TANK.top + fishVisualRadius(game.currentLevel) + 5, vx: 0, vy: 0, rotation: 0 }
    drawFish(ctx, preview, game.settlingMs > 0 ? 0.36 : 0.95, sprite)
    ctx.setLineDash([4, 7])
    ctx.strokeStyle = 'rgba(255,157,145,0.72)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(game.aimX, TANK.top + 8)
    ctx.lineTo(game.aimX, TANK.bottom - 6)
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.fillStyle = 'rgba(102,215,231,0.36)'
  ctx.beginPath()
  ctx.moveTo(TANK.left, TANK.bottom - 24)
  ctx.lineTo(TANK.left + 34, TANK.bottom - 45)
  ctx.lineTo(TANK.left + 58, TANK.bottom - 21)
  ctx.lineTo(TANK.left + 92, TANK.bottom - 50)
  ctx.lineTo(TANK.left + 122, TANK.bottom - 20)
  ctx.lineTo(TANK.left + 155, TANK.bottom - 39)
  ctx.lineTo(TANK.left + 193, TANK.bottom - 18)
  ctx.lineTo(TANK.left + 240, TANK.bottom - 47)
  ctx.lineTo(TANK.right, TANK.bottom - 22)
  ctx.lineTo(TANK.right, TANK.bottom)
  ctx.lineTo(TANK.left, TANK.bottom)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(47,79,145,0.28)'
  ctx.beginPath()
  ctx.arc(TANK.left + 26, TANK.bottom - 22, 4, 0, Math.PI * 2)
  ctx.arc(TANK.left + 42, TANK.bottom - 28, 2.5, 0, Math.PI * 2)
  ctx.arc(TANK.right - 32, TANK.bottom - 20, 3.5, 0, Math.PI * 2)
  ctx.fill()
  drawMergeEffect(ctx, game)
  ctx.restore()

  if (game.effectUntil > game.timeMs && game.effectText) {
    const fade = Math.min(1, (game.effectUntil - game.timeMs) / 350)
    ctx.globalAlpha = fade
    ctx.fillStyle = game.combo > 1 ? '#E68B65' : '#2F4F91'
    ctx.font = '700 18px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(game.effectText, LOGICAL_WIDTH / 2, 58)
    ctx.textAlign = 'left'
    ctx.globalAlpha = 1
  }
}
