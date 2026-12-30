/* eslint-disable no-restricted-imports -- Canvas stage needs scoped responsive SCSS. */
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { Canvas, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { FatFishGallery } from '@/components/fat-fish-gallery'
import { FAT_FISH_LEVEL_URLS, FAT_FISH_PLAYFIELD_BG_URL } from '@/lib/fat-fish-assets'
import restartIconSrc from '@/assets/fat-fish/card-restart-icon.png'
import restartIconLightSrc from '@/assets/fat-fish/card-restart-icon-light.png'
import { COMBO_WINDOW_MS, DANGER_GRACE_MS, comboMultiplierFor } from '@/lib/fat-fish-config'
import { FatFishSfx } from '@/lib/fat-fish-sfx'

import { getPointerPoint } from '@/lib/pointer'
import { toCanvasPoint, useCanvas2D, useFrameScheduler } from '@/lib/canvas-game'
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_LEVEL,
  createGame,
  drawGame,
  dropCurrentFish,
  continueAfterGoal,
  finishGame,
  fishName,
  fishRadius,
  setAim,
  snapshotGame,
  togglePause,
  updateGame,
  type GameModel,
  type GameSnapshot,
} from '@/lib/fat-fish-game'
import './index.scss'

const CANVAS_ID = 'fat-fish-canvas'
const HIGH_SCORE_KEY = 'fat-fish-high-score'
const UNLOCKED_LEVEL_KEY = 'fat-fish-unlocked-level'
const InteractiveCanvas: any = Canvas

const readHighScore = () => {
  try {
    const value = Number((Taro as any).getStorageSync(HIGH_SCORE_KEY) || 0)
    return Number.isFinite(value) && value >= 0 ? value : 0
  } catch {
    return 0
  }
}

const readUnlockedLevel = () => {
  try {
    const value = Number((Taro as any).getStorageSync(UNLOCKED_LEVEL_KEY) || 0)
    return Number.isFinite(value) && value >= 0 ? value : 0
  } catch {
    return 0
  }
}

const formatDuration = (timeMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(timeMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

export default function Index() {
  const [highScore, setHighScore] = useState(readHighScore)
  const [unlockedLevel, setUnlockedLevel] = useState(readUnlockedLevel)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const galleryOpenRef = useRef(false)
  const [galleryClosing, setGalleryClosing] = useState(false)
  const [galleryNewUnlock, setGalleryNewUnlock] = useState(false)
  const [unlockToast, setUnlockToast] = useState('')
  const galleryCloseTimerRef = useRef<any>(null)
  const galleryPausedRef = useRef(false)
  const unlockToastTimerRef = useRef<any>(null)
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false)
  const restartConfirmOpenRef = useRef(false)
  const gameRef = useRef<GameModel>(createGame(readHighScore()))
  const startHighScoreRef = useRef(readHighScore())
  const [ui, setUi] = useState<GameSnapshot>(() => snapshotGame(gameRef.current))
  const lastFrameRef = useRef(0)
  const lastUiRef = useRef(0)
  const lastTouchDropRef = useRef(0)
  const lastDropCountRef = useRef(0)
  const lastMergeCountRef = useRef(0)
  const previousStatusRef = useRef<GameSnapshot['status']>('ready')
  const previousComboMultRef = useRef(1)
  const previousGoalPromptRef = useRef(false)
  const lastSfxMergeRef = useRef(0)
  const mergeSfxTimersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const sfxRef = useRef<FatFishSfx | null>(null)
  const hiddenRef = useRef(false)
  const loopRef = useRef<(() => void) | null>(null)
  const spriteRef = useRef<any>(null)
  const backgroundRef = useRef<any>(null)
  const unlockedLevelRef = useRef(readUnlockedLevel())
  const { canvasRectRef, canvasRef, ctxRef, canvasReady, canvasInitFailed, refreshCanvasRect } = useCanvas2D({
    canvasId: CANVAS_ID,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
  })
  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler()

  const refreshUi = useCallback(() => {
    const next = snapshotGame(gameRef.current)
    setUi(next)
    if (gameRef.current.score > highScore) {
      setHighScore(gameRef.current.score)
      try {
        (Taro as any).setStorageSync(HIGH_SCORE_KEY, gameRef.current.score)
      } catch {
        // 本地存储不可用时仍保持本局可玩
      }
    }
    if (gameRef.current.maxLevel > unlockedLevelRef.current) {
      unlockedLevelRef.current = gameRef.current.maxLevel
      setUnlockedLevel(gameRef.current.maxLevel)
      setGalleryNewUnlock(true)
      setUnlockToast(fishName(gameRef.current.maxLevel))
      sfxRef.current?.play('unlock', { throttleMs: 200 })
      if (unlockToastTimerRef.current) clearTimeout(unlockToastTimerRef.current)
      unlockToastTimerRef.current = setTimeout(() => {
        unlockToastTimerRef.current = null
        setUnlockToast('')
      }, 1900)
      try {
        (Taro as any).setStorageSync(UNLOCKED_LEVEL_KEY, gameRef.current.maxLevel)
      } catch {
        // 图鉴状态不可保存时仍保持本局可玩
      }
    }
  }, [highScore])

  const updateAimFromEvent = useCallback((event: any) => {
    const point = getPointerPoint(event)
    const ctx = ctxRef.current
    if (!point || !ctx) return
    const canvasPoint = toCanvasPoint(point, canvasRectRef.current, LOGICAL_WIDTH, LOGICAL_HEIGHT)
    setAim(gameRef.current, canvasPoint.x)
    drawGame(ctx, gameRef.current, spriteRef.current, backgroundRef.current)
  }, [canvasRectRef, ctxRef])

  const handleTouchStart = useCallback((event: any) => {
    if (restartConfirmOpenRef.current || galleryOpenRef.current || gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    updateAimFromEvent(event)
  }, [updateAimFromEvent])

  const handleTouchMove = useCallback((event: any) => {
    if (restartConfirmOpenRef.current || galleryOpenRef.current || gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    updateAimFromEvent(event)
  }, [updateAimFromEvent])

  const handleTouchEnd = useCallback((event: any) => {
    if (restartConfirmOpenRef.current || galleryOpenRef.current || gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    updateAimFromEvent(event)
    if (dropCurrentFish(gameRef.current)) {
      lastTouchDropRef.current = Date.now()
      sfxRef.current?.play('drop', { rate: 0.94 + Math.random() * 0.12, throttleMs: 150 })
      refreshUi()
    }
  }, [refreshUi, updateAimFromEvent])

  const handleMouseClick = useCallback((event: any) => {
    if (restartConfirmOpenRef.current || galleryOpenRef.current || gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    if (Date.now() - lastTouchDropRef.current < 350) return
    updateAimFromEvent(event)
    if (dropCurrentFish(gameRef.current)) {
      sfxRef.current?.play('drop', { rate: 0.94 + Math.random() * 0.12, throttleMs: 150 })
      refreshUi()
    }
  }, [refreshUi, updateAimFromEvent])

  const handleGoalContinue = useCallback(() => {
    if (!restartConfirmOpenRef.current && continueAfterGoal(gameRef.current)) refreshUi()
  }, [refreshUi])

  const handleGoalFinish = useCallback(() => {
    if (!restartConfirmOpenRef.current && finishGame(gameRef.current)) refreshUi()
  }, [refreshUi])

  const triggerHaptic = useCallback((type: 'light' | 'medium' | 'heavy' = 'light') => {
    try {
      const vibrateShort = (Taro as any).vibrateShort
      if (typeof vibrateShort === 'function') vibrateShort({ type })
    } catch {
      // 缺少振动能力时不影响主要玩法
    }
  }, [])

  const playMergeSfx = useCallback((count: number, mergeLevel: number) => {
    const sfx = sfxRef.current
    if (!sfx || count <= 0) return
    const times = Math.max(1, Math.min(4, count))
    const level = Math.max(0, Math.min(MAX_LEVEL, mergeLevel))
    const baseRate = 0.9 + level * 0.045
    for (let i = 0; i < times; i += 1) {
      const rate = Math.min(1.5, baseRate + i * 0.04)
      if (i === 0) {
        sfx.play('merge', { rate, throttleMs: 0 })
      } else {
        const timer = setTimeout(() => {
          mergeSfxTimersRef.current = mergeSfxTimersRef.current.filter((item) => item !== timer)
          sfxRef.current?.play('merge', { rate, throttleMs: 0 })
        }, i * 70)
        mergeSfxTimersRef.current.push(timer)
      }
    }
  }, [])

  useEffect(() => {
    const sfx = new FatFishSfx()
    sfx.attach(Taro)
    sfxRef.current = sfx
    return () => {
      sfx.destroy()
      if (sfxRef.current === sfx) sfxRef.current = null
    }
  }, [])

  useEffect(() => {
    if (ui.totalDrops > lastDropCountRef.current) {
      lastDropCountRef.current = ui.totalDrops
      triggerHaptic('light')
    }
    if (ui.merges > lastMergeCountRef.current) {
      lastMergeCountRef.current = ui.merges
      triggerHaptic('medium')
    }
    const comboMult = comboMultiplierFor(ui.combo)
    if (comboMult > previousComboMultRef.current) {
      sfxRef.current?.play('combo', { throttleMs: 120 })
    }
    previousComboMultRef.current = comboMult
    if (ui.goalPromptVisible && !previousGoalPromptRef.current) {
      sfxRef.current?.play('win', { throttleMs: 400 })
    }
    previousGoalPromptRef.current = ui.goalPromptVisible
    if (ui.status === 'gameover' && previousStatusRef.current !== 'gameover') {
      try {
        const vibrateLong = (Taro as any).vibrateLong
        if (typeof vibrateLong === 'function') vibrateLong()
      } catch {
        // 缺少长振动能力时不影响主要玩法
      }
      if (ui.gameOverReason === 'danger-line') {
        sfxRef.current?.play('fail', { throttleMs: 300 })
      }
    }
    previousStatusRef.current = ui.status
  }, [triggerHaptic, ui.combo, ui.gameOverReason, ui.goalPromptVisible, ui.merges, ui.status, ui.totalDrops])
  const cancelRestart = useCallback(() => {
    restartConfirmOpenRef.current = false
    setRestartConfirmOpen(false)
  }, [])

  const restart = useCallback(() => {
    cancelRestart()
    if (galleryCloseTimerRef.current) {
      clearTimeout(galleryCloseTimerRef.current)
      galleryCloseTimerRef.current = null
    }
    galleryPausedRef.current = false
    mergeSfxTimersRef.current.forEach((timer) => clearTimeout(timer))
    mergeSfxTimersRef.current = []
    startHighScoreRef.current = highScore
    gameRef.current = createGame(highScore)
    lastFrameRef.current = 0
    lastUiRef.current = 0
    lastDropCountRef.current = 0
    lastMergeCountRef.current = 0
    previousComboMultRef.current = 1
    previousGoalPromptRef.current = false
    previousStatusRef.current = 'ready'
    lastSfxMergeRef.current = 0
    sfxRef.current?.pauseAll()
    refreshUi()
    if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current, backgroundRef.current)
  }, [cancelRestart, ctxRef, highScore, refreshUi])

  const requestRestart = useCallback(() => {
    const game = gameRef.current
    if (restartConfirmOpenRef.current || galleryOpen || game.totalDrops === 0) return
    if (game.status !== 'playing' && game.status !== 'paused') return

    restartConfirmOpenRef.current = true
    setRestartConfirmOpen(true)
    refreshUi()
    mergeSfxTimersRef.current.forEach((timer) => clearTimeout(timer))
    mergeSfxTimersRef.current = []
    sfxRef.current?.pauseAll()
  }, [galleryOpen, refreshUi])

  const openGallery = useCallback(() => {
    if (restartConfirmOpenRef.current) return
    galleryOpenRef.current = true
    if (galleryCloseTimerRef.current) {
      clearTimeout(galleryCloseTimerRef.current)
      galleryCloseTimerRef.current = null
    }
    setGalleryClosing(false)
    setGalleryNewUnlock(false)
    if (gameRef.current.status === 'playing') {
      gameRef.current.status = 'paused'
      galleryPausedRef.current = true
      refreshUi()
    }
    setGalleryOpen(true)
  }, [refreshUi])
  const closeGallery = useCallback(() => {
    if (!galleryOpen || galleryClosing) return
    setGalleryClosing(true)
    galleryCloseTimerRef.current = setTimeout(() => {
      galleryCloseTimerRef.current = null
      galleryOpenRef.current = false
      setGalleryOpen(false)
      setGalleryClosing(false)
      if (galleryPausedRef.current && gameRef.current.status === 'paused' && !gameRef.current.goalPromptVisible) {
        gameRef.current.status = 'playing'
        galleryPausedRef.current = false
        refreshUi()
      }
    }, 180)
  }, [galleryClosing, galleryOpen, refreshUi])
  const handlePause = useCallback(() => {
    if (restartConfirmOpenRef.current || gameRef.current.goalPromptVisible || gameRef.current.status === 'gameover') return
    if (gameRef.current.status === 'playing') gameRef.current.effectUntil = 0
    if (togglePause(gameRef.current)) refreshUi()
  }, [refreshUi])

  useEffect(() => () => {
    if (galleryCloseTimerRef.current) clearTimeout(galleryCloseTimerRef.current)
    if (unlockToastTimerRef.current) clearTimeout(unlockToastTimerRef.current)
    mergeSfxTimersRef.current.forEach((timer) => clearTimeout(timer))
    mergeSfxTimersRef.current = []
  }, [])

  useEffect(() => {
    const runtimeWindow = typeof window !== 'undefined' ? window : null
    if (!runtimeWindow?.addEventListener) return undefined
    const handleKeyDown = (event: any) => {
      if (restartConfirmOpenRef.current || galleryOpenRef.current) return
      if (event?.key === ' ' || event?.key === 'Enter') {
        event.preventDefault?.()
        handleMouseClick(event)
      } else if (event?.key === 'ArrowLeft' || event?.key === 'ArrowRight') {
        if (gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
        const direction = event.key === 'ArrowLeft' ? -1 : 1
        setAim(gameRef.current, gameRef.current.aimX + direction * 22)
      }
    }
    runtimeWindow.addEventListener('keydown', handleKeyDown)
    return () => runtimeWindow.removeEventListener('keydown', handleKeyDown)
  }, [handleMouseClick])

  useDidHide(() => {
    hiddenRef.current = true
    sfxRef.current?.pauseAll()
    cancelScheduledFrame()
  })

  useDidShow(() => {
    hiddenRef.current = false
    lastFrameRef.current = 0
    refreshCanvasRect()
    loopRef.current?.()
  })

  useEffect(() => {
    if (!canvasReady || !canvasRef.current || !ctxRef.current) return undefined
    let cancelled = false
    const canvas = canvasRef.current as any
    const ctx = ctxRef.current
    let pixelRatio = 1
    try {
      pixelRatio = (Taro as any).getSystemInfoSync().pixelRatio || 1
    } catch {
      pixelRatio = 1
    }
    canvas.width = LOGICAL_WIDTH * pixelRatio
    canvas.height = LOGICAL_HEIGHT * pixelRatio
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)

    const loadSprite = (asset: any) => new Promise<any>((resolve) => {
      const runtimeGlobal = typeof globalThis !== 'undefined' ? (globalThis as any) : null
      const image = canvas.createImage?.()
        || (runtimeGlobal?.Image ? new runtimeGlobal.Image() : null)
      if (!image) {
        resolve(null)
        return
      }
      image.onload = () => resolve(image)
      image.onerror = () => resolve(null)
      image.src = typeof asset === 'string' ? asset : asset?.default || asset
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
      if (restartConfirmOpenRef.current) {
        scheduleNextFrame(loop)
        return
      }
      updateGame(gameRef.current, delta)
      const activeGame = gameRef.current
      if (activeGame.merges > lastSfxMergeRef.current) {
        const mergeCount = activeGame.merges - lastSfxMergeRef.current
        lastSfxMergeRef.current = activeGame.merges
        playMergeSfx(mergeCount, activeGame.mergeLevel)
      }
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
    return () => {
      cancelled = true
      loopRef.current = null
      cancelScheduledFrame()
    }
  }, [cancelScheduledFrame, canvasReady, canvasRef, ctxRef, playMergeSfx, refreshUi, scheduleNextFrame])

  const nextFishName = fishName(ui.nextLevel)
  const currentFishName = fishName(ui.currentLevel)
  const resultReason = ui.gameOverReason === 'manual' ? '主动结束' : '水箱满了'
  const isNewRecord = ui.status === 'gameover' && ui.score > startHighScoreRef.current && ui.score > 0
  const previousBest = startHighScoreRef.current
  const resultBestText = isNewRecord
    ? (previousBest > 0 ? `超越历史最高 +${ui.score - previousBest} 分` : `创下个人最佳 ${ui.score} 分`)
    : `历史最高 ${previousBest} · 距最高差 ${Math.max(0, previousBest - ui.score)} 分`
  const comboPct = Math.max(0, Math.min(100, Math.round((ui.comboRemainingMs / COMBO_WINDOW_MS) * 100)))
  const comboMult = comboMultiplierFor(ui.combo)
  const dangerLeftPct = Math.max(0, Math.min(100, Math.round(((DANGER_GRACE_MS - ui.dangerMs) / DANGER_GRACE_MS) * 100)))
  const dangerCritical = ui.dangerMs >= DANGER_GRACE_MS - 400

  return (
    <View className="fish-page">
      <CustomNavSpace />
      <View className="fish-header">
        <View className="fish-header-copy">
          <Text className="fish-title">合成大肥鱼</Text>
          <View className="fish-subtitle-pill">
            <View className="fish-subtitle-dot" />
            <Text className="fish-subtitle">把小鲸娘一路合成到大肥鱼</Text>
          </View>
        </View>
        <View className="fish-score-block">
          <Text className="fish-score-label">本局分数</Text>
          <Text key={ui.score} className={`fish-score-value${String(ui.score).length >= 6 ? ' is-long' : ''}`}>{ui.score}</Text>
          <Text className="fish-best-value">最高 {highScore}</Text>
        </View>
      </View>

      <View className="fish-play-shell">
      <View className="fish-stage">
      <View className="fish-stage-viewport">
        <InteractiveCanvas
          id={CANVAS_ID}
          type="2d"
          className="fish-canvas"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseMove={handleTouchMove}
          onClick={handleMouseClick}
        />
        <View className="fish-stage-glass" />
        {ui.status === 'paused' && !ui.goalPromptVisible && !restartConfirmOpen ? (
          <View className="fish-pause-veil" onClick={handlePause}>
            <View className="fish-pause-card">
              <View className="fish-pause-card-icon"><Text>Ⅱ</Text></View>
              <Text className="fish-pause-card-title">已暂停</Text>
              <Text className="fish-pause-card-detail">轻触屏幕或点「继续」回到游戏</Text>
            </View>
          </View>
        ) : null}
        {ui.status === 'ready' && ui.totalDrops === 0 && !canvasInitFailed ? (
          <View className="fish-start-hint">
            <View className="fish-start-hint-badge"><Text>投</Text></View>
            <View className="fish-start-hint-copy">
              <Text className="fish-start-hint-title">准备投放</Text>
              <Text className="fish-start-hint-detail">点击落点 · 立即投放</Text>
            </View>
          </View>
        ) : null}
        {ui.effectText && ui.status !== 'gameover' && !ui.goalPromptVisible ? <View key={ui.effectText} className={`fish-effect${ui.effectKind === 'drop' ? ' is-drop' : ''}${ui.effectKind === 'merge' && ui.combo > 1 ? ' is-combo' : ''}`}><Text>{ui.effectText}</Text></View> : null}
        {ui.status === 'playing' && ui.combo > 1 ? (
          <View className={`fish-combo-meter${comboMult >= 3 ? ' is-hot' : ''}`} key={ui.combo}>
            <Text className="fish-combo-meter-text">Combo ×{ui.combo}</Text>
            <View className="fish-combo-meter-track">
              <View className="fish-combo-meter-fill" style={{ width: `${comboPct}%` }} />
            </View>
          </View>
        ) : null}
        {ui.status === 'playing' && ui.inDanger ? (
          <View className={`fish-danger-meter${dangerCritical ? ' is-critical' : ''}`}>
            <Text className="fish-danger-meter-text">危险！</Text>
            <View className="fish-danger-meter-track">
              <View className="fish-danger-meter-fill" style={{ width: `${dangerLeftPct}%` }} />
            </View>
          </View>
        ) : null}
        {unlockToast && ui.status === 'playing' ? <View className="fish-unlock-toast"><Text>{`新图鉴解锁 · ${unlockToast}`}</Text></View> : null}
        {ui.goalPromptVisible ? (
          <View className="fish-goal-panel">
            <View className="fish-goal-spark fish-goal-spark-a" />
            <View className="fish-goal-spark fish-goal-spark-b" />
            <View className="fish-goal-avatar">
              <Image className="fish-goal-avatar-img" src={FAT_FISH_LEVEL_URLS[9]} mode="aspectFit" />
            </View>
            <View className="fish-goal-badge"><Text>LV.10 · 最高等级达成</Text></View>
            <Text className="fish-goal-title">海神大肥鱼诞生</Text>
            <Text className="fish-goal-detail">本局可以继续挑战更高分</Text>
            <View className="fish-goal-score-wrap">
              <Text className="fish-goal-score">{ui.score}</Text>
              <Text className="fish-goal-score-unit">分</Text>
            </View>
            <View className="fish-goal-actions">
              <View className="fish-goal-finish" onClick={handleGoalFinish}><Text>结束结算</Text></View>
              <View className="fish-goal-continue" onClick={handleGoalContinue}><Text>继续挑战</Text></View>
            </View>
          </View>
        ) : null}
        {canvasInitFailed ? (
          <View className="fish-canvas-error">
            <View className="fish-canvas-error-card">
              <View className="fish-canvas-error-badge"><Text>!</Text></View>
              <Text className="fish-canvas-error-title">成长场暂时没有准备好</Text>
              <Text className="fish-canvas-error-small">请重新进入这张卡片再试一次</Text>
            </View>
          </View>
        ) : null}
        {ui.status === 'gameover' ? (
          <View className="fish-result-panel">
            <View className="fish-result-head">
              <View className="fish-result-badge"><Text>本局结算</Text></View>
              {isNewRecord ? <View className="fish-result-record"><Text>新纪录</Text></View> : null}
            </View>
            <Text className="fish-result-overline">{isNewRecord ? '太棒啦' : '本局结束'}</Text>
            <Text className="fish-result-title">{resultReason}</Text>
            <View className="fish-result-score-wrap">
              <Text className="fish-result-score">{ui.score}</Text>
              <Text className="fish-result-score-unit">分</Text>
            </View>
            <View className="fish-result-stats">
              <View className="fish-result-stat">
                <Text className="fish-result-stat-label">最高等级</Text>
                <Text className="fish-result-stat-value">{fishName(ui.maxLevel)}</Text>
              </View>
              <View className="fish-result-stat">
                <Text className="fish-result-stat-label">最高 Combo</Text>
                <Text className="fish-result-stat-value">×{ui.maxCombo}</Text>
              </View>
              <View className="fish-result-stat">
                <Text className="fish-result-stat-label">合成次数</Text>
                <Text className="fish-result-stat-value">{ui.merges}</Text>
              </View>
              <View className="fish-result-stat">
                <Text className="fish-result-stat-label">本局时长</Text>
                <Text className="fish-result-stat-value">{formatDuration(ui.timeMs)}</Text>
              </View>
            </View>
            <Text className="fish-result-detail">基础分 {ui.mergeScore} · Combo 奖励 {ui.comboBonus} · 投放 {ui.totalDrops} 次</Text>
            <View className={`fish-result-best${isNewRecord ? ' is-record' : ''}`}><Text>{resultBestText}</Text></View>
            <View className="fish-result-actions">
              <View className="fish-result-gallery" onClick={openGallery}><Text>图鉴</Text></View>
              <View className="fish-result-restart" onClick={restart}>
                <Image className="fish-result-restart-icon" src={restartIconLightSrc} mode="aspectFit" />
                <Text>再来一局</Text>
              </View>
            </View>
          </View>
        ) : null}
      </View>
      </View>

      <View className="fish-control-row">
        <View className="fish-queue-card">
          <View className="fish-queue-item is-next">
            <View className="fish-next-thumb-frame">
              <Image className="fish-next-thumb" src={FAT_FISH_LEVEL_URLS[ui.nextLevel]} mode="aspectFit" />
            </View>
            <View className="fish-next-copy">
              <Text className="fish-next-label">下一条</Text>
              <Text className="fish-next-name">{nextFishName}</Text>
              <Text className="fish-next-level">LV.{ui.nextLevel + 1}</Text>
            </View>
          </View>
          <View className="fish-queue-divider" />
          <View className="fish-queue-item is-current">
            <View className="fish-current-thumb-frame">
              <Image className="fish-current-thumb" src={FAT_FISH_LEVEL_URLS[ui.currentLevel]} mode="aspectFit" />
            </View>
            <View className="fish-current-copy">
              <Text className="fish-current-label">当前</Text>
              <Text className="fish-current-value">{currentFishName}</Text>
            </View>
          </View>
        </View>
        <View className="fish-action-group">
          {ui.totalDrops > 0 && !ui.goalPromptVisible && (ui.status === 'playing' || ui.status === 'paused') ? (
            <View className="fish-pause-trigger" onClick={handlePause}>
              <Text className="fish-pause-trigger-icon">{ui.status === 'paused' ? '▶' : 'Ⅱ'}</Text>
              <Text>{ui.status === 'paused' ? '继续' : '暂停'}</Text>
            </View>
          ) : null}
          {ui.totalDrops > 0 && (ui.status === 'playing' || ui.status === 'paused') ? (
            <View className="fish-restart-trigger" onClick={requestRestart}>
              <Image className="fish-restart-trigger-icon" src={restartIconSrc} mode="aspectFit" />
              <Text>重开</Text>
            </View>
          ) : null}
          <View className="fish-gallery-button" onClick={openGallery}>
            {galleryNewUnlock ? <View className="fish-gallery-new"><Text>新</Text></View> : null}
            <View className="fish-gallery-icon"><Image className="fish-gallery-icon-img" src={FAT_FISH_LEVEL_URLS[0]} mode="aspectFit" /></View>
            <Text>图鉴</Text>
          </View>
        </View>
      </View>

      {restartConfirmOpen && (ui.status === 'playing' || ui.status === 'paused') ? (
        <View className="fish-restart-confirm" onClick={cancelRestart}>
          <View className="fish-restart-confirm-card" onClick={(event) => event.stopPropagation()}>
            <View className="fish-restart-confirm-bubble fish-restart-confirm-bubble-a" />
            <View className="fish-restart-confirm-bubble fish-restart-confirm-bubble-b" />
            <View className="fish-restart-confirm-bubble fish-restart-confirm-bubble-c" />
            <View className="fish-restart-confirm-hero">
              <View className="fish-restart-confirm-avatar">
                <Image className="fish-restart-confirm-avatar-img" src={FAT_FISH_LEVEL_URLS[0]} mode="aspectFit" />
                <View className="fish-restart-confirm-avatar-badge">
                  <Image className="fish-restart-confirm-avatar-badge-icon" src={restartIconLightSrc} mode="aspectFit" />
                </View>
              </View>
            </View>
            <View className="fish-restart-confirm-space-a" />
            <View className="fish-restart-confirm-kicker">
              <View className="fish-restart-confirm-kicker-dot" />
              <Text>重新挑战</Text>
            </View>
            <View className="fish-restart-confirm-space-b" />
            <Text className="fish-restart-confirm-title">要重开本局吗？</Text>
            <View className="fish-restart-confirm-space-c" />
            <Text className="fish-restart-confirm-detail">当前进度、分数和 Combo 都会清空</Text>
            <View className="fish-restart-confirm-space-d" />
            <View className="fish-restart-confirm-record">
              <View className="fish-restart-confirm-record-cell">
                <Text className="fish-restart-confirm-record-label">本局分数</Text>
                <Text className="fish-restart-confirm-record-value is-score">{ui.score}</Text>
              </View>
              <View className="fish-restart-confirm-record-divider" />
              <View className="fish-restart-confirm-record-cell">
                <Text className="fish-restart-confirm-record-label">最高 Combo</Text>
                <Text className="fish-restart-confirm-record-value">{ui.maxCombo > 0 ? `×${ui.maxCombo}` : '0'}</Text>
              </View>
            </View>
            <View className="fish-restart-confirm-space-e" />
            <View className="fish-restart-confirm-actions">
              <View className="fish-restart-confirm-cancel" onClick={cancelRestart}><Text>继续游戏</Text></View>
              <View className="fish-restart-confirm-submit" onClick={restart}>
                <Image className="fish-restart-confirm-submit-icon" src={restartIconLightSrc} mode="aspectFit" />
                <Text>重开本局</Text>
              </View>
            </View>
            <View className="fish-restart-confirm-space-f" />
          </View>
        </View>
      ) : null}
      </View>


      {galleryOpen ? (
        <View className={`fish-gallery-overlay${galleryClosing ? ' is-closing' : ''}`} onClick={closeGallery}>
          <View className="fish-gallery-sheet" onClick={(event) => event.stopPropagation()}>
            <FatFishGallery maxLevel={unlockedLevel} onClose={closeGallery} />
          </View>
        </View>
      ) : null}

    </View>
  )
}
