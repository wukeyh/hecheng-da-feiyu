import Taro, { useCardTaro, useDidHide, useDidShow } from '@tarojs/taro'
import { Canvas, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toCanvasPoint, useCanvas2D, useFrameScheduler } from '../../lib/canvas-game'
import { FAT_FISH_LEVEL_URLS, FAT_FISH_PLAYFIELD_BG_URL } from '../../lib/fat-fish-assets'
import { COMBO_WINDOW_MS, DANGER_GRACE_MS, comboMultiplierFor } from '../../lib/fat-fish-config'
import { FatFishGallery } from '../../components/fat-fish-gallery'
import { FatFishSfx } from '../../lib/fat-fish-sfx'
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
    const value = Number((Taro as any).getStorageSync(key) || 0)
    return Number.isFinite(value) && value >= 0 ? value : 0
  } catch {
    return 0
  }
}

export default function IndexPage() {
  const cardTaroRef = useRef<any>(null)
  const sfxRef = useRef<FatFishSfx | null>(null)
  const [highScore, setHighScore] = useState(() => readStorageNumber(HIGH_SCORE_KEY))
  const highScoreRef = useRef(readStorageNumber(HIGH_SCORE_KEY))
  const [unlockedLevel, setUnlockedLevel] = useState(() => readStorageNumber(UNLOCKED_LEVEL_KEY))
  const unlockedLevelRef = useRef(readStorageNumber(UNLOCKED_LEVEL_KEY))
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [galleryNewUnlock, setGalleryNewUnlock] = useState(false)
  const [unlockToast, setUnlockToast] = useState('')
  const unlockToastTimerRef = useRef<any>(null)
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false)
  const gameRef = useRef<GameModel>(createGame())
  const [ui, setUi] = useState<GameSnapshot>(() => snapshotGame(gameRef.current))
  const galleryPausedRef = useRef(false)
  const mergeSfxTimersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const startHighScoreRef = useRef(readStorageNumber(HIGH_SCORE_KEY))
  const lastFrameRef = useRef(0)
  const lastUiRef = useRef(0)
  const lastSfxMergeRef = useRef(0)
  const previousStatusRef = useRef<GameSnapshot['status']>('ready')
  const previousComboMultRef = useRef(1)
  const previousGoalPromptRef = useRef(false)
  const hiddenRef = useRef(false)
  const loopRef = useRef<(() => void) | null>(null)
  const spriteRef = useRef<any>(null)
  const backgroundRef = useRef<any>(null)
  const { canvasRectRef, canvasRef, ctxRef, canvasReady, canvasInitFailed, refreshCanvasRect } = useCanvas2D({
    canvasId: CANVAS_ID,
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
  })
  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler()

  useCardTaro((taro) => {
    cardTaroRef.current = taro
    const sfx = new FatFishSfx()
    sfx.attach(taro)
    sfxRef.current = sfx
    return () => {
      sfx.destroy()
      if (sfxRef.current === sfx) sfxRef.current = null
    }
  })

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
      setGalleryNewUnlock(true)
      setUnlockToast(fishName(game.maxLevel))
      sfxRef.current?.play('unlock', { throttleMs: 200 })
      if (unlockToastTimerRef.current) clearTimeout(unlockToastTimerRef.current)
      unlockToastTimerRef.current = setTimeout(() => {
        unlockToastTimerRef.current = null
        setUnlockToast('')
      }, 1700)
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
    if (dropCurrentFish(gameRef.current)) {
      sfxRef.current?.play('drop', { rate: 0.94 + Math.random() * 0.12, throttleMs: 150 })
      refreshUi()
    }
  }, [canvasRectRef, refreshUi])

  const restart = useCallback(() => {
    setRestartConfirmOpen(false)
    galleryPausedRef.current = false
    mergeSfxTimersRef.current.forEach((timer) => clearTimeout(timer))
    mergeSfxTimersRef.current = []
    startHighScoreRef.current = highScoreRef.current
    gameRef.current = createGame(highScoreRef.current)
    lastFrameRef.current = 0
    lastSfxMergeRef.current = 0
    previousComboMultRef.current = 1
    previousGoalPromptRef.current = false
    previousStatusRef.current = 'ready'
    sfxRef.current?.pauseAll()
    refreshUi()
    if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current, backgroundRef.current)
  }, [ctxRef, refreshUi])

  const requestRestart = useCallback(() => {
    if (gameRef.current.status === 'playing' && gameRef.current.totalDrops > 0) setRestartConfirmOpen(true)
  }, [])

  const cancelRestart = useCallback(() => setRestartConfirmOpen(false), [])
  const openGallery = useCallback(() => {
    if (gameRef.current.status === 'playing') {
      gameRef.current.status = 'paused'
      galleryPausedRef.current = true
      refreshUi()
    }
    setGalleryNewUnlock(false)
    setGalleryOpen(true)
  }, [refreshUi])
  const closeGallery = useCallback(() => {
    setGalleryOpen(false)
    if (galleryPausedRef.current && gameRef.current.status === 'paused' && !gameRef.current.goalPromptVisible) {
      gameRef.current.status = 'playing'
      galleryPausedRef.current = false
      refreshUi()
    }
  }, [refreshUi])

  const handleGoalContinue = useCallback(() => {
    if (continueAfterGoal(gameRef.current)) refreshUi()
  }, [refreshUi])

  const handleGoalFinish = useCallback(() => {
    if (finishGame(gameRef.current)) refreshUi()
  }, [refreshUi])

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

  useDidHide(() => { hiddenRef.current = true; sfxRef.current?.pauseAll(); cancelScheduledFrame() })
  useDidShow(() => { hiddenRef.current = false; lastFrameRef.current = 0; refreshCanvasRect(); loopRef.current?.() })
  useEffect(() => {
    const comboMult = comboMultiplierFor(ui.combo)
    if (comboMult > previousComboMultRef.current) {
      sfxRef.current?.play('combo', { throttleMs: 120 })
    }
    previousComboMultRef.current = comboMult
    if (ui.goalPromptVisible && !previousGoalPromptRef.current) {
      sfxRef.current?.play('win', { throttleMs: 400 })
    }
    previousGoalPromptRef.current = ui.goalPromptVisible
    if (ui.status === 'gameover' && previousStatusRef.current !== 'gameover' && ui.gameOverReason === 'danger-line') {
      sfxRef.current?.play('fail', { throttleMs: 300 })
    }
    previousStatusRef.current = ui.status
  }, [ui.combo, ui.gameOverReason, ui.goalPromptVisible, ui.status])
  useEffect(() => () => {
    if (unlockToastTimerRef.current) clearTimeout(unlockToastTimerRef.current)
    mergeSfxTimersRef.current.forEach((timer) => clearTimeout(timer))
    mergeSfxTimersRef.current = []
  }, [])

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
    return () => { cancelled = true; loopRef.current = null; cancelScheduledFrame() }
  }, [cancelScheduledFrame, canvasReady, canvasRef, ctxRef, playMergeSfx, refreshUi, scheduleNextFrame])

  const isNewRecord = ui.status === 'gameover' && ui.score > startHighScoreRef.current && ui.score > 0
  const showRestartTrigger = ui.status === 'playing' && ui.totalDrops > 0
  const previousBest = startHighScoreRef.current
  const resultBestText = isNewRecord
    ? (previousBest > 0 ? `超越历史最高 +${ui.score - previousBest} 分` : `创下个人最佳 ${ui.score} 分`)
    : `历史最高 ${previousBest} · 距最高差 ${Math.max(0, previousBest - ui.score)} 分`
  const comboPct = Math.max(0, Math.min(100, Math.round((ui.comboRemainingMs / COMBO_WINDOW_MS) * 100)))
  const comboMult = comboMultiplierFor(ui.combo)
  const dangerLeftPct = Math.max(0, Math.min(100, Math.round(((DANGER_GRACE_MS - ui.dangerMs) / DANGER_GRACE_MS) * 100)))
  const dangerCritical = ui.dangerMs >= DANGER_GRACE_MS - 400

  return (
    <View className="widget-root">
      <View className="card-game-root">
        <View className="card-game-topline">
          <View className="card-game-header-copy">
            <Text className="card-game-title">合成大肥鱼</Text>
            <View className="card-game-subtitle-pill">
              <View className="card-game-subtitle-dot" />
              <Text className="card-game-subtitle">把小鲸娘一路合成到大肥鱼</Text>
            </View>
          </View>
          <View className="card-game-score">
            <Text className="card-game-score-label">本局分数</Text>
            <Text key={ui.score} className={`card-game-score-value${String(ui.score).length >= 6 ? ' is-long' : ''}`}>{ui.score}</Text>
            <Text className={`card-game-score-best${String(highScore).length >= 6 ? ' is-long' : ''}`}>最高 {highScore}</Text>
          </View>
        </View>
        <View className="card-game-stage" __lynx_timing_flag="__lynx_timing_actual_fmp">
          <Canvas id={CANVAS_ID} type="2d" className="card-game-canvas" onClick={handleCanvasClick} />
          {ui.status === 'ready' && ui.totalDrops === 0 && !canvasInitFailed ? (
            <View className="card-game-start-hint" onClick={handleCanvasClick}>
              <View className="card-game-start-hint-badge"><Text>↔</Text></View>
              <View className="card-game-start-hint-copy">
                <Text className="card-game-start-hint-title">✧ 准备投放 ✧</Text>
                <Text className="card-game-start-hint-detail">点击落点 · 立即投放</Text>
              </View>
            </View>
          ) : null}
          {restartConfirmOpen && ui.status === 'playing' ? (
            <View className="card-game-restart-confirm" onClick={cancelRestart}>
              <View className="card-game-restart-confirm-card" onClick={(event) => event.stopPropagation()}>
                <View className="card-game-restart-confirm-hero">
                  <View className="card-game-restart-confirm-avatar">
                    <Image className="card-game-restart-confirm-avatar-img" src={FAT_FISH_LEVEL_URLS[0]} mode="aspectFit" />
                    <View className="card-game-restart-confirm-avatar-badge"><Text>↻</Text></View>
                  </View>
                </View>
                <View className="card-game-restart-confirm-kicker">
                  <View className="card-game-restart-confirm-kicker-dot" />
                  <Text>重新挑战</Text>
                </View>
                <Text className="card-game-restart-confirm-title">要重开本局吗？</Text>
                <Text className="card-game-restart-confirm-detail">当前进度、分数和 Combo 都会清空</Text>
                <View className="card-game-restart-confirm-record">
                  <View className="card-game-restart-confirm-record-cell">
                    <Text className="card-game-restart-confirm-record-label">本局分数</Text>
                    <Text className="card-game-restart-confirm-record-value is-score">{ui.score}</Text>
                  </View>
                  <View className="card-game-restart-confirm-record-divider" />
                  <View className="card-game-restart-confirm-record-cell">
                    <Text className="card-game-restart-confirm-record-label">最高 Combo</Text>
                    <Text className="card-game-restart-confirm-record-value">{ui.maxCombo > 0 ? `×${ui.maxCombo}` : '—'}</Text>
                  </View>
                </View>
                <View className="card-game-restart-confirm-actions">
                  <View className="card-game-restart-confirm-cancel" onClick={cancelRestart}><Text>继续游戏</Text></View>
                  <View className="card-game-restart-confirm-submit" onClick={restart}>
                    <Text className="card-game-restart-confirm-submit-icon">↻</Text>
                    <Text>重开本局</Text>
                  </View>
                </View>
              </View>
            </View>
          ) : null}
          {ui.effectText && ui.status !== 'gameover' && !ui.goalPromptVisible ? <View className={`card-game-effect${ui.effectKind === 'drop' ? ' is-drop' : ''}${ui.effectKind === 'merge' && ui.combo > 1 ? ' is-combo' : ''}`}><Text>{ui.effectText}</Text></View> : null}
          {ui.status === 'playing' && ui.combo > 1 ? (
            <View className={`card-game-combo-meter${comboMult >= 3 ? ' is-hot' : ''}`}>
              <Text className="card-game-combo-meter-text">Combo ×{ui.combo}</Text>
              <View className="card-game-combo-meter-track">
                <View className="card-game-combo-meter-fill" style={{ width: `${comboPct}%` }} />
              </View>
            </View>
          ) : null}
          {ui.status === 'playing' && ui.inDanger ? (
            <View className={`card-game-danger-meter${dangerCritical ? ' is-critical' : ''}`}>
              <Text className="card-game-danger-meter-text">{'危险！(>_<)'}</Text>
              <View className="card-game-danger-meter-track">
                <View className="card-game-danger-meter-fill" style={{ width: `${dangerLeftPct}%` }} />
              </View>
            </View>
          ) : null}
          {unlockToast && ui.status === 'playing' ? <View className="card-game-unlock-toast"><Text>{`新图鉴解锁 · ${unlockToast}`}</Text></View> : null}
          {canvasInitFailed ? (
            <View className="card-game-error">
              <View className="card-game-error-badge"><Text>(・_・;)</Text></View>
              <Text className="card-game-error-title">成长场暂时没有准备好</Text>
              <Text className="card-game-error-small">请重新进入卡片再试一次</Text>
            </View>
          ) : null}
          {ui.goalPromptVisible ? (
            <View className="card-game-goal-layer">
              <View className="card-game-goal">
                <View className="card-game-goal-avatar">
                  <Image className="card-game-goal-avatar-img" src={FAT_FISH_LEVEL_URLS[MAX_LEVEL]} mode="aspectFit" />
                </View>
                <View className="card-game-goal-badge"><Text>LV.10 · 最高等级达成</Text></View>
                <Text className="card-game-goal-title">海神大肥鱼诞生</Text>
                <Text className="card-game-goal-detail">本局可以继续挑战更高分</Text>
                <View className="card-game-goal-score-wrap">
                  <Text className="card-game-goal-score">{ui.score}</Text>
                  <Text className="card-game-goal-score-unit">分</Text>
                </View>
                <View className="card-game-goal-actions">
                  <View className="card-game-goal-finish" onClick={handleGoalFinish}><Text>结束</Text></View>
                  <View className="card-game-goal-continue" onClick={handleGoalContinue}><Text>继续挑战</Text></View>
                </View>
              </View>
            </View>
          ) : null}
          {ui.status === 'gameover' ? (
            <View className="card-game-result-layer">
              <View className="card-game-result">
                <View className="card-game-result-head">
                  <View className="card-game-result-badge"><Text>本局结算</Text></View>
                  {isNewRecord ? <View className="card-game-result-record"><Text>新纪录</Text></View> : null}
                </View>
                <Text className="card-game-result-label">
                  {isNewRecord ? '太棒啦 (≧▽≦)' : ui.gameOverReason === 'manual' ? '主动结束 (・ω・)' : '成长场满了 (・ω・)'}
                </Text>
                <View className="card-game-result-score-wrap">
                  <Text className="card-game-result-score">{ui.score}</Text>
                  <Text className="card-game-result-score-unit">分</Text>
                </View>
                <View className="card-game-result-stats">
                  <View className="card-game-result-stat">
                    <Text className="card-game-result-stat-label">最高等级</Text>
                    <Text className="card-game-result-stat-value">{fishName(ui.maxLevel)}</Text>
                  </View>
                  <View className="card-game-result-stat">
                    <Text className="card-game-result-stat-label">最高 Combo</Text>
                    <Text className="card-game-result-stat-value">×{ui.maxCombo}</Text>
                  </View>
                  <View className="card-game-result-stat">
                    <Text className="card-game-result-stat-label">合成 / 投放</Text>
                    <Text className="card-game-result-stat-value">{ui.merges} / {ui.totalDrops}</Text>
                  </View>
                  <View className="card-game-result-stat">
                    <Text className="card-game-result-stat-label">本局时长</Text>
                    <Text className="card-game-result-stat-value">{formatDuration(ui.timeMs)}</Text>
                  </View>
                </View>
                <Text className="card-game-result-detail">基础分 {ui.mergeScore} · Combo 奖励 {ui.comboBonus}</Text>
                <View className={`card-game-result-best${isNewRecord ? ' is-record' : ''}`}><Text>{resultBestText}</Text></View>
                <View className="card-game-result-actions">
                  <View className="card-game-result-gallery" onClick={openGallery}><Text>图鉴</Text></View>
                  <View className="card-game-restart" onClick={restart}>
                    <Text className="card-game-restart-icon">↻</Text>
                    <Text>再来一局</Text>
                  </View>
                </View>
              </View>
            </View>
          ) : null}
        </View>
        <View className="card-game-bottomline">
          <View className="card-game-queue-card">
            <View className="card-game-queue-item">
              <View className="card-game-next-thumb-frame">
                <Image className="card-game-next-thumb" src={FAT_FISH_LEVEL_URLS[ui.nextLevel]} mode="aspectFit" />
              </View>
              <View className="card-game-next-copy">
                <Text className="card-game-next-label">下一条</Text>
                <Text className="card-game-next-name">{fishName(ui.nextLevel)}</Text>
                <Text className="card-game-next-level">LV.{ui.nextLevel + 1}</Text>
              </View>
            </View>
            <View className="card-game-queue-divider" />
            <View className="card-game-queue-item">
              <View className="card-game-current-thumb-frame">
                <Image className="card-game-current-thumb" src={FAT_FISH_LEVEL_URLS[ui.currentLevel]} mode="aspectFit" />
              </View>
              <View className="card-game-current-copy">
                <Text className="card-game-current-label">当前</Text>
                <Text className="card-game-current-name">{fishName(ui.currentLevel)}</Text>
              </View>
            </View>
          </View>
          {showRestartTrigger ? (
            <View className="card-game-restart-trigger" onClick={requestRestart}>
              <Text className="card-game-restart-trigger-icon">↻</Text>
              <Text>重开</Text>
            </View>
          ) : null}
          <View className="card-game-gallery" onClick={openGallery}>
            {galleryNewUnlock ? <View className="card-game-gallery-new"><Text>新</Text></View> : null}
            <View className="card-game-gallery-icon"><Image className="card-game-gallery-icon-img" src={FAT_FISH_LEVEL_URLS[0]} mode="aspectFit" /></View>
            <Text>图鉴</Text>
          </View>
        </View>
        {galleryOpen ? (
          <View className="card-gallery-overlay">
            <View className="card-gallery-backdrop" onClick={closeGallery} />
            <View className="card-gallery-sheet">
              <FatFishGallery maxLevel={unlockedLevel} onClose={closeGallery} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  )
}
