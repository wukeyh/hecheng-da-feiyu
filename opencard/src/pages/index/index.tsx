import Taro, { useCardTaro, useDidHide, useDidShow } from '@tarojs/taro'
import { Canvas, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toCanvasPoint, useCanvas2D, useFrameScheduler } from '../../lib/canvas-game'
import { FAT_FISH_LEVEL_URLS, FAT_FISH_PLAYFIELD_BG_URL } from '../../lib/fat-fish-assets'
import { FatFishGallery } from '../../components/fat-fish-gallery'
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_LEVEL,
  continueAfterGoal,
  createGame,
  drawGame,
  dropCurrentFish,
  finishGame,
  fishName,
  setAim,
  snapshotGame,
  updateGame,
  type GameModel,
  type GameSnapshot,
} from '../../lib/fat-fish-game'
import './index.css'

const CANVAS_ID = 'card-fat-fish-canvas'
const HIGH_SCORE_KEY = 'fat-fish-high-score'
const UNLOCKED_LEVEL_KEY = 'fat-fish-unlocked-level'

const formatDuration = (timeMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(timeMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

const readStorageNumber = (key: string) => {
  try {
    return Number((Taro as any).getStorageSync(key) || 0)
  } catch {
    return 0
  }
}

export default function IndexPage() {
  const cardTaroRef = useRef<any>(null)
  const [highScore, setHighScore] = useState(() => readStorageNumber(HIGH_SCORE_KEY))
  const highScoreRef = useRef(readStorageNumber(HIGH_SCORE_KEY))
  const [unlockedLevel, setUnlockedLevel] = useState(() => readStorageNumber(UNLOCKED_LEVEL_KEY))
  const unlockedLevelRef = useRef(readStorageNumber(UNLOCKED_LEVEL_KEY))
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false)
  const [ui, setUi] = useState<GameSnapshot>(() => snapshotGame(createGame()))
  const gameRef = useRef<GameModel>(createGame())
  const lastFrameRef = useRef(0)
  const lastUiRef = useRef(0)
  const hiddenRef = useRef(false)
  const loopRef = useRef<(() => void) | null>(null)
  const spriteRef = useRef<any>(null)
  const backgroundRef = useRef<any>(null)
  const { canvasRectRef, canvasRef, ctxRef, canvasReady, canvasInitFailed } = useCanvas2D({
    canvasId: CANVAS_ID,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
  })
  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler()

  useCardTaro((taro) => { cardTaroRef.current = taro })

  const refreshUi = useCallback(() => {
    const game = gameRef.current
    setUi(snapshotGame(game))
    if (game.score > highScoreRef.current) {
      highScoreRef.current = game.score
      setHighScore(game.score)
      try { (Taro as any).setStorageSync(HIGH_SCORE_KEY, game.score) } catch { /* keep the current run playable */ }
    }
    if (game.maxLevel > unlockedLevelRef.current) {
      unlockedLevelRef.current = game.maxLevel
      setUnlockedLevel(game.maxLevel)
      try { (Taro as any).setStorageSync(UNLOCKED_LEVEL_KEY, game.maxLevel) } catch { /* keep the current run playable */ }
    }
  }, [])

  const handleCanvasClick = useCallback((event: any) => {
    if (gameRef.current.status === 'gameover') return
    const rawX = event?.detail?.x ?? event?.x ?? event?.clientX
    const rect = canvasRectRef.current
    const clientX = typeof rawX === 'number' ? rawX : rect.left + rect.width / 2
    const x = clientX <= LOGICAL_WIDTH && rect.left === 0
      ? clientX
      : toCanvasPoint({ clientX, clientY: rect.top + rect.height / 2 }, rect, LOGICAL_WIDTH, LOGICAL_HEIGHT).x
    setAim(gameRef.current, x)
    if (dropCurrentFish(gameRef.current)) refreshUi()
  }, [canvasRectRef, refreshUi])

  const restart = useCallback(() => {
    setRestartConfirmOpen(false)
    gameRef.current = createGame(highScoreRef.current)
    lastFrameRef.current = 0
    refreshUi()
    if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current, backgroundRef.current)
  }, [ctxRef, refreshUi])

  const requestRestart = useCallback(() => {
    if (gameRef.current.status === 'playing' && gameRef.current.totalDrops > 0) setRestartConfirmOpen(true)
  }, [])

  const cancelRestart = useCallback(() => setRestartConfirmOpen(false), [])

  const handleGoalContinue = useCallback(() => {
    if (continueAfterGoal(gameRef.current)) refreshUi()
  }, [refreshUi])

  const handleGoalFinish = useCallback(() => {
    if (finishGame(gameRef.current)) refreshUi()
  }, [refreshUi])

  useDidHide(() => { hiddenRef.current = true; cancelScheduledFrame() })
  useDidShow(() => { hiddenRef.current = false; lastFrameRef.current = 0; loopRef.current?.() })

  useEffect(() => {
    if (!canvasReady || !canvasRef.current || !ctxRef.current) return undefined
    let cancelled = false
    const canvas = canvasRef.current as any
    const ctx = ctxRef.current
    const pixelRatio = cardTaroRef.current?.getSystemInfoSync?.()?.pixelRatio || 1
    canvas.width = LOGICAL_WIDTH * pixelRatio
    canvas.height = LOGICAL_HEIGHT * pixelRatio
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    const loadSprite = (asset: any) => new Promise<any>((resolve) => {
      const sprite = canvas.createImage?.()
        || ((globalThis as any).Image ? new (globalThis as any).Image() : null)
      if (!sprite) {
        resolve(null)
        return
      }
      sprite.onload = () => resolve(sprite)
      sprite.onerror = () => resolve(null)
      sprite.src = typeof asset === 'string' ? asset : asset?.default || asset
    })
    Promise.all([loadSprite(FAT_FISH_PLAYFIELD_BG_URL), ...FAT_FISH_LEVEL_URLS.map(loadSprite)]).then(([background, ...sprites]) => {
      if (cancelled) return
      const readySprites = sprites.every(Boolean) ? sprites : null
      backgroundRef.current = background
      spriteRef.current = readySprites
      drawGame(ctx, gameRef.current, readySprites, background)
    })
    const loop = (timestamp = 0) => {
      if (hiddenRef.current) return
      const previous = lastFrameRef.current || timestamp
      const delta = Math.min(32, timestamp - previous || 16)
      lastFrameRef.current = timestamp
      updateGame(gameRef.current, delta)
      drawGame(ctx, gameRef.current, spriteRef.current, backgroundRef.current)
      if (timestamp - lastUiRef.current > 90 || gameRef.current.status === 'gameover') {
        lastUiRef.current = timestamp
        refreshUi()
      }
      scheduleNextFrame(loop)
    }
    loopRef.current = () => loop(0)
    drawGame(ctx, gameRef.current, null, backgroundRef.current)
    scheduleNextFrame(loop)
    return () => { cancelled = true; loopRef.current = null; cancelScheduledFrame() }
  }, [cancelScheduledFrame, canvasReady, canvasRef, ctxRef, refreshUi, scheduleNextFrame])

  return (
    <View className="widget-root">
      <View className="card-game-root">
        <View className="card-game-topline">
          <View className="card-game-header-copy">
            <Text className="card-game-title">合成大肥鱼</Text>
            <Text className="card-game-subtitle">把小鲸娘一路合成到大肥鱼</Text>
          </View>
          <View className="card-game-score">
            <Text className="card-game-score-label">本局分数</Text>
            <Text className="card-game-score-value">{ui.score}</Text>
            <Text className="card-game-score-best">最高 {highScore}</Text>
          </View>
        </View>
        <View className="card-game-stage" __lynx_timing_flag="__lynx_timing_actual_fmp">
          <Canvas id={CANVAS_ID} type="2d" className="card-game-canvas" onClick={handleCanvasClick} />
          {restartConfirmOpen && ui.status === 'playing' ? (
            <View className="card-game-restart-confirm">
              <View className="card-game-restart-confirm-card">
                <Text className="card-game-restart-confirm-kicker">重新挑战</Text>
                <Text className="card-game-restart-confirm-title">要重开本局吗？</Text>
                <Text className="card-game-restart-confirm-detail">当前进度、分数和连锁都会清空</Text>
                <View className="card-game-restart-confirm-actions">
                  <View className="card-game-restart-confirm-cancel" onClick={cancelRestart}><Text>继续游戏</Text></View>
                  <View className="card-game-restart-confirm-submit" onClick={restart}><Text>重开本局</Text></View>
                </View>
              </View>
            </View>
          ) : null}
          {ui.effectText ? <View className="card-game-effect"><Text>{ui.effectText}</Text></View> : null}
          {canvasInitFailed ? <View className="card-game-error"><Text>成长场加载失败，请重进卡片</Text></View> : null}
          {ui.goalPromptVisible ? (
            <View className="card-game-goal">
              <View className="card-game-goal-badge"><Text>LV.10</Text></View>
              <Text className="card-game-goal-label">最高等级达成</Text>
              <Text className="card-game-goal-title">海神大肥鱼诞生</Text>
              <Text className="card-game-goal-score">{ui.score}</Text>
              <View className="card-game-goal-actions">
                <View className="card-game-goal-continue" onClick={handleGoalContinue}><Text>继续挑战</Text></View>
                <View className="card-game-goal-finish" onClick={handleGoalFinish}><Text>结束</Text></View>
              </View>
            </View>
          ) : null}
          {ui.status === 'gameover' ? (
            <View className="card-game-result">
              <View className="card-game-result-badge"><Text>本局结算</Text></View>
              <Text className="card-game-result-label">{ui.gameOverReason === 'manual' ? '主动结束' : '成长场满了'}</Text>
              <Text className="card-game-result-score">{ui.score}</Text>
              <Text className="card-game-result-detail">最高 · {fishName(ui.maxLevel)} · Combo {ui.maxCombo}</Text>
              <Text className="card-game-result-detail">基础分 {ui.mergeScore} · 连锁 {ui.comboBonus}</Text>
              <Text className="card-game-result-detail">投放 {ui.totalDrops} · 合成 {ui.merges} · {formatDuration(ui.timeMs)}</Text>
              <View className="card-game-restart" onClick={restart}><Text>再来一局</Text></View>
            </View>
          ) : null}
        </View>
        <View className="card-game-bottomline">
          <View className="card-game-next-box">
            <Image className="card-game-next-thumb" src={FAT_FISH_LEVEL_URLS[ui.nextLevel]} mode="aspectFit" />
            <View className="card-game-next-copy">
              <Text className="card-game-next-label">下一条</Text>
              <Text className="card-game-next-name">{fishName(ui.nextLevel)}</Text>
              <Text className="card-game-next-level">LV.{ui.nextLevel + 1}</Text>
            </View>
          </View>
          <View className="card-game-status">
            <View className="card-game-status-title"><View className="card-game-status-dot" /><Text>当前 · {fishName(ui.currentLevel)}</Text></View>
            <View className="card-game-goal-preview">
              <Image className="card-game-goal-thumb" src={FAT_FISH_LEVEL_URLS[MAX_LEVEL]} mode="aspectFit" />
              <Text>目标 LV.10</Text>
            </View>
          </View>
          {ui.status === 'playing' && ui.totalDrops > 0 ? (
            <View className="card-game-restart-trigger" onClick={requestRestart}>
              <Text className="card-game-restart-trigger-icon">↻</Text>
              <Text>重开</Text>
            </View>
          ) : null}
          <View className="card-game-gallery" onClick={() => setGalleryOpen(true)}><View className="card-game-gallery-icon">鲸</View><Text>图鉴</Text></View>
        </View>
        {galleryOpen ? (
          <View className="card-gallery-overlay" onClick={() => setGalleryOpen(false)}>
            <View className="card-gallery-sheet" onClick={(event) => event.stopPropagation()}>
              <FatFishGallery maxLevel={unlockedLevel} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  )
}
