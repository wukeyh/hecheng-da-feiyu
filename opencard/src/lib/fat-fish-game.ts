import { COMBO_WINDOW_MS, DANGER_GRACE_MS, DROP_WEIGHT_PHASES, FISH_LEVELS, MAX_LEVEL, SETTLING_WINDOW_MS, clampFishLevel, comboMultiplierFor } from './fat-fish-config'

export { MAX_LEVEL } from './fat-fish-config'
export type GameStatus = 'ready' | 'playing' | 'paused' | 'gameover'
export type GameOverReason = 'danger-line' | 'manual' | null
export type EffectKind = 'none' | 'drop' | 'merge' | 'other'

export type Fish = {
  id: number
  level: number
  x: number
  y: number
  vx: number
  vy: number
  rotation: number
  spawnedAt?: number
}

export type GameModel = {
  fish: Fish[]
  currentLevel: number
  nextLevel: number
  score: number
  maxLevel: number
  combo: number
  dangerMs: number
  inDanger: boolean
  settlingMs: number
  lastMergeAt: number
  timeMs: number
  totalDrops: number
  merges: number
  maxCombo: number
  mergeScore: number
  comboBonus: number
  mergeGain: number
  gameOverReason: GameOverReason
  goalReached: boolean
  goalPromptVisible: boolean
  aimX: number
  status: GameStatus
  effectText: string
  effectUntil: number
  effectKind: EffectKind
  lastDropAt: number
  lastDropText: string
  mergeFlashMs: number
  mergeLevel: number
  mergeX: number
  mergeY: number
}

export type GameSnapshot = Pick<GameModel, 'score' | 'maxLevel' | 'combo' | 'maxCombo' | 'mergeScore' | 'comboBonus' | 'totalDrops' | 'merges' | 'timeMs' | 'gameOverReason' | 'goalReached' | 'goalPromptVisible' | 'status' | 'currentLevel' | 'nextLevel' | 'dangerMs' | 'inDanger' | 'settlingMs' | 'effectText' | 'effectKind'> & { comboRemainingMs: number }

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

type RenderOrderCache = { source: Fish[]; order: Fish[] }
const renderOrderCache = new WeakMap<GameModel, RenderOrderCache>()

// Fish positions change every frame, but their draw order usually does not.
// Reuse the previous order while it remains sorted and only allocate/sort when
// a fish crosses another one or the fish array changes after a drop/merge.
const getRenderOrder = (game: GameModel) => {
  const cached = renderOrderCache.get(game)
  if (cached && cached.source === game.fish && cached.order.length === game.fish.length) {
    let sorted = true
    for (let index = 1; index < cached.order.length; index += 1) {
      if (cached.order[index - 1].y > cached.order[index].y) {
        sorted = false
        break
      }
    }
    if (sorted) return cached.order
  }
  const order = game.fish.slice().sort((a, b) => a.y - b.y)
  renderOrderCache.set(game, { source: game.fish, order })
  return order
}


export const fishName = (level: number) => FISH_LEVELS[clampFishLevel(level)].name
export const fishRadius = (level: number) => FISH_LEVELS[clampFishLevel(level)].radius
export const fishColor = (level: number) => FISH_LEVELS[clampFishLevel(level)].color
export const fishAccent = (level: number) => FISH_LEVELS[clampFishLevel(level)].accent
export const fishScore = (level: number) => FISH_LEVELS[clampFishLevel(level)].score
// Sprite frames are drawn at 2.8 times the physics diameter.
export const FISH_VISUAL_RADIUS_SCALE = 1.4
export const fishVisualRadius = (level: number) => fishRadius(level) * FISH_VISUAL_RADIUS_SCALE


const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

const DROP_TEXT_POOLS = {
  danger: ['轻点放…', '小心水位！', '稳住水位'],
  max: ['海神入水！', '海神降临！'],
  heavy: ['重磅入水！', '大块头来啦！', '浪花好大！', '小心水花！'],
  mid: ['咕嘟咕嘟', '游起来～', '水花不小！', '中号下水！'],
  small: ['扑通！', '噗通——', '咕噜咕噜', '下水啦～', '水花四溅', '咕噜～'],
  edge: ['贴边入水～', '擦边落水！', '边边落水～'],
  rapid: ['连投！', '手感来了！', '手速不错！'],
  first: ['第一只下水啦', '开局扑通！', '小鲸崽就位'],
}
const DROP_TEXT_DURATION_MS = 450
const DROP_TEXT_RAPID_MS = 650
const DROP_TEXT_THROTTLE_MS = 450

const pickDropText = (pool: string[], previous: string) => {
  if (pool.length <= 1) return pool[0] || '落水！'
  let index = Math.floor(Math.random() * pool.length)
  if (pool[index] === previous) index = (index + 1) % pool.length
  return pool[index]
}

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
  dangerMs: 0, inDanger: false, settlingMs: 0, lastMergeAt: -99999, timeMs: 0, totalDrops: 0, merges: 0,
  maxCombo: 0, mergeScore: 0, comboBonus: 0, mergeGain: 0, gameOverReason: null, goalReached: false, goalPromptVisible: false,
  aimX: (TANK.left + TANK.right) / 2, status: 'ready', effectText: '点击落点，立即投放', effectUntil: 0,
  effectKind: 'none', lastDropAt: -99999, lastDropText: '',
  mergeFlashMs: 0, mergeLevel: 0, mergeX: LOGICAL_WIDTH / 2, mergeY: LOGICAL_HEIGHT / 2,
})

export const snapshotGame = (game: GameModel): GameSnapshot => ({
  score: game.score, maxLevel: game.maxLevel, combo: game.combo, maxCombo: game.maxCombo,
  mergeScore: game.mergeScore, comboBonus: game.comboBonus, totalDrops: game.totalDrops, merges: game.merges,
  timeMs: game.timeMs, gameOverReason: game.gameOverReason, goalReached: game.goalReached, goalPromptVisible: game.goalPromptVisible,
  status: game.status, currentLevel: game.currentLevel, nextLevel: game.nextLevel, dangerMs: game.dangerMs,
  inDanger: game.inDanger, comboRemainingMs: game.combo > 0 ? Math.max(0, COMBO_WINDOW_MS - Math.max(0, game.timeMs - game.lastMergeAt)) : 0,
  settlingMs: game.settlingMs, effectText: game.timeMs < game.effectUntil ? game.effectText : '',
  effectKind: game.timeMs < game.effectUntil ? game.effectKind : 'none',
})

export const canDrop = (game: GameModel) => game.status !== 'gameover' && game.status !== 'paused' && game.settlingMs <= 0

export const continueAfterGoal = (game: GameModel) => {
  if (!game.goalPromptVisible || game.status !== 'paused') return false
  game.goalPromptVisible = false
  game.status = 'playing'
  game.effectText = '继续挑战'
  game.effectUntil = game.timeMs + 900
  game.effectKind = 'other'
  return true
}

export const finishGame = (game: GameModel) => {
  if (game.status === 'gameover') return false
  game.goalPromptVisible = false
  game.gameOverReason = 'manual'
  game.status = 'gameover'
  game.effectText = '本局结算'
  game.effectUntil = game.timeMs + 1200
  game.effectKind = 'other'
  return true
}

export const setAim = (game: GameModel, x: number) => {
  const radius = fishVisualRadius(game.currentLevel)
  game.aimX = clamp(x, TANK.left + radius, TANK.right - radius)
}

export const dropCurrentFish = (game: GameModel) => {
  if (!canDrop(game)) return false
  const wasFirstDrop = game.totalDrops === 0
  if (wasFirstDrop) game.timeMs = 0
  const level = game.currentLevel
  const radius = fishVisualRadius(level)
  const dropX = clamp(game.aimX, TANK.left + radius, TANK.right - radius)
  game.fish.push({ id: nextFishId++, level, x: dropX, y: TANK.top + radius + 5, vx: 0, vy: 20, rotation: 0, spawnedAt: game.timeMs })
  game.status = 'playing'
  game.settlingMs = SETTLING_WINDOW_MS
  const previousDropAt = game.lastDropAt
  game.totalDrops += 1
  game.lastDropAt = game.timeMs
  game.currentLevel = game.nextLevel
  game.nextLevel = randomNextLevel(game.timeMs)
  const mergeActive = game.timeMs < game.effectUntil && game.effectKind === 'merge'
  const recentDrop = previousDropAt >= 0 && game.timeMs - previousDropAt < DROP_TEXT_THROTTLE_MS
  if (!mergeActive && !recentDrop) {
    let pool = DROP_TEXT_POOLS.small
    if (game.dangerMs > 0 || game.inDanger) pool = DROP_TEXT_POOLS.danger
    else if (level >= MAX_LEVEL) pool = DROP_TEXT_POOLS.max
    else if (level >= 6) pool = DROP_TEXT_POOLS.heavy
    else if (Math.min(dropX - TANK.left, TANK.right - dropX) <= radius + 10) pool = DROP_TEXT_POOLS.edge
    else if (previousDropAt >= 0 && game.timeMs - previousDropAt < DROP_TEXT_RAPID_MS) pool = DROP_TEXT_POOLS.rapid
    else if (wasFirstDrop) pool = DROP_TEXT_POOLS.first
    else if (level >= 3) pool = DROP_TEXT_POOLS.mid
    const text = pickDropText(pool, game.lastDropText)
    game.lastDropText = text
    game.effectText = text
    game.effectUntil = game.timeMs + DROP_TEXT_DURATION_MS
    game.effectKind = 'drop'
  }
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
  const comboMultiplier = comboMultiplierFor(game.combo)
  game.mergeScore += baseScore
  game.comboBonus += baseScore * (comboMultiplier - 1)
  game.mergeGain = baseScore * comboMultiplier
  game.score += baseScore * comboMultiplier
  if (level === MAX_LEVEL && !game.goalReached) {
    game.goalReached = true
    game.goalPromptVisible = true
    game.status = 'paused'
  }
  game.effectText = level === MAX_LEVEL
    ? '✧ 大肥鱼诞生 ✧'
    : game.combo > 1
      ? '✧ Combo ×' + game.combo + ' ✧'
      : '✧ ' + fishName(level) + ' 合成成功'
  game.effectUntil = game.timeMs + 950
  game.effectKind = 'merge'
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
  const inDanger = game.fish.some((fish) => {
    if (fish.spawnedAt !== undefined && game.timeMs - fish.spawnedAt < 80) return false
    const settled = fish.vy > -40 && Math.abs(fish.vy) < 42
    return settled && fish.y - fishVisualRadius(fish.level) <= DANGER_LINE
  })
  game.inDanger = inDanger
  game.dangerMs = inDanger ? game.dangerMs + dtMs : Math.max(0, game.dangerMs - dtMs * 1.6)
  if (inDanger && game.dangerMs >= DANGER_GRACE_MS && game.fish.length > 0) {
    game.gameOverReason = 'danger-line'
    game.status = 'gameover'
    game.effectText = '成长场满了'
    game.effectUntil = game.timeMs + 1800
    game.effectKind = 'other'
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

const drawMergeEffect = (ctx: CanvasRenderingContext2D, game: GameModel, textScale = 1) => {
  if (game.mergeFlashMs <= 0) return
  const duration = game.mergeLevel === MAX_LEVEL ? 1150 : 620
  const progress = Math.min(1, 1 - game.mergeFlashMs / duration)
  const pulse = Math.sin(progress * Math.PI)
  const radius = fishRadius(game.mergeLevel)
  const isMax = game.mergeLevel === MAX_LEVEL
  const effectRadius = radius * (1 + progress * 1.8)
  ctx.save()
  ctx.globalAlpha = Math.max(0, 1 - progress) * 0.9
  ctx.strokeStyle = isMax ? '#FFD166' : '#B8F3E4'
  ctx.lineWidth = 2 + pulse * 3
  ctx.beginPath()
  ctx.arc(game.mergeX, game.mergeY, effectRadius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = isMax ? '#FFD166' : '#B8F3E4'
  for (let index = 0; index < 6; index += 1) {
    const angle = index * Math.PI / 3 + game.timeMs * 0.002
    const distance = radius * (1.1 + progress * 1.8)
    ctx.beginPath()
    ctx.arc(game.mergeX + Math.cos(angle) * distance, game.mergeY + Math.sin(angle) * distance, 2 + pulse * 2, 0, Math.PI * 2)
    ctx.fill()
  }
  // 上升小气泡
  ctx.strokeStyle = isMax ? 'rgba(255,224,130,0.9)' : 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 1.4
  for (let index = 0; index < 4; index += 1) {
    const drift = Math.sin(index * 1.7 + game.timeMs * 0.004) * radius * 0.55
    const rise = radius * 0.4 + index * 6 + progress * radius * 1.5
    const bubbleRadius = 2.4 + (index % 2) * 1.4
    ctx.beginPath()
    ctx.arc(game.mergeX + drift, game.mergeY - rise, bubbleRadius, 0, Math.PI * 2)
    ctx.stroke()
  }
  // 十字星光
  if (game.mergeLevel >= 1) {
    ctx.strokeStyle = isMax ? '#FFF3B0' : 'rgba(255,255,255,0.85)'
    ctx.lineWidth = 1.6
    for (let index = 0; index < 4; index += 1) {
      const angle = index * Math.PI / 2 + Math.PI / 4 + index * 0.18
      const distance = radius * (1.2 + progress * 1.4)
      const x = game.mergeX + Math.cos(angle) * distance
      const y = game.mergeY + Math.sin(angle) * distance
      const arm = 3 + pulse * 2.5
      ctx.beginPath()
      ctx.moveTo(x - arm, y)
      ctx.lineTo(x + arm, y)
      ctx.moveTo(x, y - arm)
      ctx.lineTo(x, y + arm)
      ctx.stroke()
    }
  }
  if (game.mergeLevel >= MAX_LEVEL - 1) {
    ctx.strokeStyle = '#FFF3B0'
    ctx.lineWidth = 2
    for (let index = 0; index < 4; index += 1) {
      const angle = index * Math.PI / 2 + Math.PI / 4
      const distance = radius * (1.35 + progress * 1.5)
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
  // 合成得分飘字
  if (game.mergeGain > 0) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, 1.15 - progress)
    ctx.font = `800 ${Math.round(16 * textScale)}px sans-serif`
    ctx.textAlign = 'center'
    const gainText = `+${game.mergeGain}`
    const gainX = game.mergeX
    const gainY = game.mergeY - radius * 0.35 - 14 * textScale - progress * 30 * textScale
    ctx.lineWidth = 4 * textScale
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'
    ctx.strokeText(gainText, gainX, gainY)
    ctx.fillStyle = isMax ? '#E59A2F' : '#EC9851'
    ctx.fillText(gainText, gainX, gainY)
    ctx.restore()
  }
  ctx.restore()
}
const drawBackground = (ctx: CanvasRenderingContext2D, game: GameModel, background: any = null) => {
  if (background) {
    const sourceWidth = background.width || background.naturalWidth || 512
    const sourceHeight = background.height || background.naturalHeight || 512
    const targetRatio = LOGICAL_WIDTH / LOGICAL_HEIGHT
    const sourceRatio = sourceWidth / sourceHeight
    let sx = 0
    let sy = 0
    let sw = sourceWidth
    let sh = sourceHeight
    if (sourceRatio > targetRatio) {
      sw = sourceHeight * targetRatio
      sx = (sourceWidth - sw) / 2
    } else if (sourceRatio < targetRatio) {
      sh = sourceWidth / targetRatio
      sy = (sourceHeight - sh) / 2
    }
    ctx.drawImage(background, sx, sy, sw, sh, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
    ctx.fillStyle = 'rgba(255,247,234,0.10)'
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  } else {
    ctx.fillStyle = '#DDF6FF'
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  }
  // 顶部奶油色波浪（水箱外的背景过渡）
  ctx.fillStyle = 'rgba(255,247,234,0.78)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(LOGICAL_WIDTH, 0)
  ctx.lineTo(LOGICAL_WIDTH, 70)
  ctx.bezierCurveTo(294, 98, 232, 48, 176, 72)
  ctx.bezierCurveTo(116, 98, 58, 56, 0, 82)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.32)'
  ctx.beginPath()
  ctx.moveTo(0, 74)
  ctx.bezierCurveTo(58, 50, 116, 92, 176, 66)
  ctx.bezierCurveTo(232, 42, 294, 90, LOGICAL_WIDTH, 64)
  ctx.lineTo(LOGICAL_WIDTH, 72)
  ctx.bezierCurveTo(294, 98, 232, 50, 176, 74)
  ctx.bezierCurveTo(116, 100, 58, 56, 0, 80)
  ctx.closePath()
  ctx.fill()
  // 漂浮气泡：实心气泡与描边气泡交替
  for (let i = 0; i < 14; i += 1) {
    const x = 20 + ((i * 53) % 322)
    const y = 24 + ((i * 79 + game.timeMs * (0.004 + (i % 3) * 0.002)) % (LOGICAL_HEIGHT - 42))
    const r = 2.2 + (i % 3) * 1.5
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.42)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.beginPath()
      ctx.arc(x - r * 0.3, y - r * 0.32, Math.max(0.8, r * 0.28), 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.strokeStyle = 'rgba(47,79,145,0.22)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (i % 5 === 0) {
      ctx.fillStyle = 'rgba(255,216,106,0.85)'
      ctx.beginPath()
      ctx.arc(x + 8, y - 5, 2.2, 0, Math.PI * 2)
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

export const drawGame = (ctx: CanvasRenderingContext2D, game: GameModel, sprite: any = null, background: any = null, textScale = 1) => {
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
  drawBackground(ctx, game, background)
  roundRect(ctx, TANK.left, TANK.top, TANK.right - TANK.left, TANK.bottom - TANK.top, 26)
  ctx.fillStyle = 'rgba(255,247,234,0.68)'
  ctx.fill()
  ctx.strokeStyle = '#2F4F91'
  ctx.lineWidth = 3
  ctx.stroke()
  roundRect(ctx, TANK.left + 2.5, TANK.top + 2.5, TANK.right - TANK.left - 5, TANK.bottom - TANK.top - 5, 24)
  ctx.strokeStyle = 'rgba(255,255,255,0.38)'
  ctx.lineWidth = 1.2
  ctx.stroke()

  ctx.save()
  roundRect(ctx, TANK.left, TANK.top, TANK.right - TANK.left, TANK.bottom - TANK.top, 26)
  ctx.clip()
  // 水面：渐变水层 + 前后两层浪 + 高光
  const waterGradient = ctx.createLinearGradient(0, TANK.top, 0, TANK.top + 62)
  waterGradient.addColorStop(0, 'rgba(203,244,255,0.9)')
  waterGradient.addColorStop(1, 'rgba(151,232,244,0.34)')
  ctx.fillStyle = waterGradient
  ctx.fillRect(TANK.left, TANK.top, TANK.right - TANK.left, 58)
  ctx.fillStyle = 'rgba(255,255,255,0.32)'
  ctx.beginPath()
  ctx.moveTo(TANK.left, TANK.top + 50)
  ctx.bezierCurveTo(TANK.left + 54, TANK.top + 38, TANK.left + 104, TANK.top + 58, TANK.left + 160, TANK.top + 48)
  ctx.bezierCurveTo(TANK.left + 214, TANK.top + 38, TANK.right - 56, TANK.top + 58, TANK.right, TANK.top + 46)
  ctx.lineTo(TANK.right, TANK.top)
  ctx.lineTo(TANK.left, TANK.top)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(126,220,240,0.3)'
  ctx.beginPath()
  ctx.moveTo(TANK.left, TANK.top + 60)
  ctx.bezierCurveTo(TANK.left + 72, TANK.top + 48, TANK.left + 128, TANK.top + 70, TANK.left + 190, TANK.top + 56)
  ctx.bezierCurveTo(TANK.left + 244, TANK.top + 44, TANK.right - 42, TANK.top + 66, TANK.right, TANK.top + 54)
  ctx.lineTo(TANK.right, TANK.top)
  ctx.lineTo(TANK.left, TANK.top)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(TANK.left + 2, TANK.top + 59)
  ctx.bezierCurveTo(TANK.left + 72, TANK.top + 48, TANK.left + 128, TANK.top + 69, TANK.left + 190, TANK.top + 55)
  ctx.bezierCurveTo(TANK.left + 244, TANK.top + 43, TANK.right - 42, TANK.top + 65, TANK.right - 2, TANK.top + 53)
  ctx.stroke()

  // 危险线：两端渐隐虚线 + 胶囊标签；危险累积时呼吸发光
  const dangerPulse = game.dangerMs > 0 ? 0.5 + 0.5 * Math.sin(game.timeMs * 0.014) : 0
  if (game.dangerMs > 0) {
    const dangerGlow = ctx.createLinearGradient(0, DANGER_LINE - 30, 0, DANGER_LINE + 16)
    dangerGlow.addColorStop(0, 'rgba(255,90,95,0)')
    dangerGlow.addColorStop(0.62, `rgba(255,90,95,${(0.10 + dangerPulse * 0.16).toFixed(3)})`)
    dangerGlow.addColorStop(1, 'rgba(255,90,95,0)')
    ctx.fillStyle = dangerGlow
    ctx.fillRect(TANK.left, DANGER_LINE - 30, TANK.right - TANK.left, 46)
  }
  const dangerColor = game.dangerMs > 0 ? '255,90,95' : '255,157,145'
  const dangerGradient = ctx.createLinearGradient(TANK.left, 0, TANK.right, 0)
  dangerGradient.addColorStop(0, `rgba(${dangerColor},0.06)`)
  dangerGradient.addColorStop(0.14, `rgba(${dangerColor},0.88)`)
  dangerGradient.addColorStop(0.86, `rgba(${dangerColor},0.88)`)
  dangerGradient.addColorStop(1, `rgba(${dangerColor},0.06)`)
  ctx.setLineDash([7, 6])
  ctx.strokeStyle = dangerGradient
  ctx.lineWidth = 2 + dangerPulse * 1.4
  ctx.beginPath()
  ctx.moveTo(TANK.left, DANGER_LINE)
  ctx.lineTo(TANK.right, DANGER_LINE)
  ctx.stroke()
  ctx.setLineDash([])
  // 画布在矮槽高下会按正方形容器等比缩小，标签按 textScale 反向补偿，保持屏幕上的可读字号。
  ctx.font = `800 ${Math.round(11 * textScale)}px sans-serif`
  const dangerLabel = '危险线'
  const dangerLabelWidth = ctx.measureText(dangerLabel).width
  const pillX = TANK.left + 10
  const pillHeight = 22 * textScale
  const pillY = DANGER_LINE - 6 * textScale - pillHeight
  const pillWidth = dangerLabelWidth + 14 * textScale
  roundRect(ctx, pillX, pillY, pillWidth, pillHeight, 10 * textScale)
  ctx.fillStyle = game.dangerMs > 0 ? 'rgba(255,236,235,0.95)' : 'rgba(255,251,244,0.94)'
  ctx.fill()
  ctx.strokeStyle = game.dangerMs > 0 ? 'rgba(255,90,95,0.45)' : 'rgba(47,79,145,0.16)'
  ctx.lineWidth = textScale
  ctx.stroke()
  ctx.fillStyle = game.dangerMs > 0 ? '#FF5A5F' : '#2F4F91'
  ctx.fillText(dangerLabel, pillX + 7 * textScale, pillY + pillHeight * 0.72)

  // 水底：后层浪、前层浪、石子与气泡都放在鱼下层
  ctx.fillStyle = 'rgba(148,228,242,0.2)'
  ctx.beginPath()
  ctx.moveTo(TANK.left, TANK.bottom - 22)
  ctx.lineTo(TANK.left + 40, TANK.bottom - 34)
  ctx.lineTo(TANK.left + 74, TANK.bottom - 22)
  ctx.lineTo(TANK.left + 118, TANK.bottom - 36)
  ctx.lineTo(TANK.left + 164, TANK.bottom - 21)
  ctx.lineTo(TANK.left + 214, TANK.bottom - 35)
  ctx.lineTo(TANK.right - 34, TANK.bottom - 22)
  ctx.lineTo(TANK.right, TANK.bottom - 30)
  ctx.lineTo(TANK.right, TANK.bottom)
  ctx.lineTo(TANK.left, TANK.bottom)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(102,215,231,0.26)'
  ctx.beginPath()
  ctx.moveTo(TANK.left, TANK.bottom - 16)
  ctx.lineTo(TANK.left + 34, TANK.bottom - 28)
  ctx.lineTo(TANK.left + 58, TANK.bottom - 15)
  ctx.lineTo(TANK.left + 92, TANK.bottom - 30)
  ctx.lineTo(TANK.left + 122, TANK.bottom - 14)
  ctx.lineTo(TANK.left + 155, TANK.bottom - 26)
  ctx.lineTo(TANK.left + 193, TANK.bottom - 13)
  ctx.lineTo(TANK.left + 240, TANK.bottom - 29)
  ctx.lineTo(TANK.right, TANK.bottom - 16)
  ctx.lineTo(TANK.right, TANK.bottom)
  ctx.lineTo(TANK.left, TANK.bottom)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(47,79,145,0.22)'
  ctx.beginPath()
  ctx.arc(TANK.left + 26, TANK.bottom - 14, 4, 0, Math.PI * 2)
  ctx.arc(TANK.left + 42, TANK.bottom - 20, 2.5, 0, Math.PI * 2)
  ctx.arc(TANK.right - 32, TANK.bottom - 13, 3.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.72)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(TANK.left + 84, TANK.bottom - 12, 3, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(TANK.left + 98, TANK.bottom - 22, 1.8, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(TANK.right - 78, TANK.bottom - 14, 2.6, 0, Math.PI * 2)
  ctx.stroke()
  const sortedFish = getRenderOrder(game)
  sortedFish.forEach((fish) => drawFish(ctx, fish, 1, sprite))
  if (game.fish.length === 0 && game.totalDrops === 0) drawShowcaseFish(ctx, sprite)
  if (game.status !== 'gameover') {
    const previewY = TANK.top + fishVisualRadius(game.currentLevel) + 5
    const previewRadius = Math.max(26, fishRadius(game.currentLevel) * 1.5)
    const halo = ctx.createRadialGradient(game.aimX, previewY, 0, game.aimX, previewY, previewRadius)
    halo.addColorStop(0, 'rgba(255,255,255,0.55)')
    halo.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(game.aimX, previewY, previewRadius, 0, Math.PI * 2)
    ctx.fill()
    const preview: Fish = { id: -1, level: game.currentLevel, x: game.aimX, y: previewY, vx: 0, vy: 0, rotation: 0 }
    drawFish(ctx, preview, game.settlingMs > 0 ? 0.36 : 0.95, sprite)
    const guideGradient = ctx.createLinearGradient(0, TANK.top + 8, 0, TANK.bottom - 6)
    guideGradient.addColorStop(0, 'rgba(255,157,145,0.85)')
    guideGradient.addColorStop(0.6, 'rgba(255,157,145,0.4)')
    guideGradient.addColorStop(1, 'rgba(255,157,145,0.12)')
    ctx.setLineDash([4, 7])
    ctx.strokeStyle = guideGradient
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(game.aimX, TANK.top + 8)
    ctx.lineTo(game.aimX, TANK.bottom - 6)
    ctx.stroke()
    ctx.setLineDash([])
  }
  drawMergeEffect(ctx, game, textScale)
  // 水箱玻璃反光：顶部天光 + 斜向高光带（画在 Canvas 内，避免覆盖层拦截点击）
  const glassGlow = ctx.createLinearGradient(0, TANK.top, 0, TANK.top + 150)
  glassGlow.addColorStop(0, 'rgba(255,255,255,0.24)')
  glassGlow.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = glassGlow
  ctx.fillRect(TANK.left, TANK.top, TANK.right - TANK.left, 150)
  const glassStreak = ctx.createLinearGradient(TANK.left, TANK.top, TANK.left + 170, TANK.top + 300)
  glassStreak.addColorStop(0, 'rgba(255,255,255,0)')
  glassStreak.addColorStop(0.12, 'rgba(255,255,255,0)')
  glassStreak.addColorStop(0.2, 'rgba(255,255,255,0.18)')
  glassStreak.addColorStop(0.27, 'rgba(255,255,255,0)')
  glassStreak.addColorStop(0.36, 'rgba(255,255,255,0)')
  glassStreak.addColorStop(0.42, 'rgba(255,255,255,0.1)')
  glassStreak.addColorStop(0.5, 'rgba(255,255,255,0)')
  glassStreak.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = glassStreak
  ctx.fillRect(TANK.left, TANK.top, TANK.right - TANK.left, TANK.bottom - TANK.top)
  ctx.restore()
}
