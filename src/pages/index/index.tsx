/* eslint-disable no-restricted-imports -- Canvas stage needs scoped responsive SCSS. */
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { Canvas, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { FatFishGallery } from '@/components/fat-fish-gallery'
import { FAT_FISH_LEVEL_URLS, FAT_FISH_PLAYFIELD_BG_URL } from '@/lib/fat-fish-assets'

import { getPointerPoint } from '@/lib/pointer'
import { toCanvasPoint, useCanvas2D, useFrameScheduler } from '@/lib/canvas-game'
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  createGame,
  drawGame,
  dropCurrentFish,
  fishName,
  fishRadius,
  setAim,
  snapshotGame,
  togglePause,
  activateBubbleShield,
  activateFreezeFlow,
  updateGame,
  type GameModel,
  type GameSnapshot,
} from '@/lib/fat-fish-game'
import './index.scss'

const CANVAS_ID = 'fat-fish-canvas'
const HIGH_SCORE_KEY = 'fat-fish-high-score'
const UNLOCKED_LEVEL_KEY = 'fat-fish-unlocked-level'
const HAPTIC_KEY = 'fat-fish-haptic-enabled'
const InteractiveCanvas: any = Canvas

const readHighScore = () => {
  try {
    return Number((Taro as any).getStorageSync(HIGH_SCORE_KEY) || 0)
  } catch {
    return 0
  }
}

const readUnlockedLevel = () => {
  try {
    return Number((Taro as any).getStorageSync(UNLOCKED_LEVEL_KEY) || 0)
  } catch {
    return 0
  }
}

const readHapticsEnabled = () => {
  try {
    const stored = (Taro as any).getStorageSync(HAPTIC_KEY)
    return stored === '' || stored === undefined ? true : Boolean(stored)
  } catch {
    return true
  }
}

export default function Index() {
  const [highScore, setHighScore] = useState(readHighScore)
  const [unlockedLevel, setUnlockedLevel] = useState(readUnlockedLevel)
  const [hapticsEnabled, setHapticsEnabled] = useState(readHapticsEnabled)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const gameRef = useRef<GameModel>(createGame(readHighScore()))
  const [ui, setUi] = useState<GameSnapshot>(() => snapshotGame(gameRef.current))
  const lastFrameRef = useRef(0)
  const lastUiRef = useRef(0)
  const lastTouchDropRef = useRef(0)
  const lastControlActionRef = useRef(0)
  const lastDropCountRef = useRef(0)
  const lastMergeCountRef = useRef(0)
  const previousStatusRef = useRef<GameSnapshot['status']>('ready')
  const hiddenRef = useRef(false)
  const loopRef = useRef<(() => void) | null>(null)
  const spriteRef = useRef<any>(null)
  const backgroundRef = useRef<any>(null)
  const unlockedLevelRef = useRef(readUnlockedLevel())
  const { canvasRectRef, canvasRef, ctxRef, canvasReady, canvasInitFailed } = useCanvas2D({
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
    if (gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    updateAimFromEvent(event)
  }, [updateAimFromEvent])

  const handleTouchMove = useCallback((event: any) => {
    if (gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    updateAimFromEvent(event)
  }, [updateAimFromEvent])

  const handleTouchEnd = useCallback((event: any) => {
    if (gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    updateAimFromEvent(event)
    if (dropCurrentFish(gameRef.current)) {
      lastTouchDropRef.current = Date.now()
      refreshUi()
    }
  }, [refreshUi, updateAimFromEvent])

  const handleMouseClick = useCallback((event: any) => {
    if (gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
    if (Date.now() - lastTouchDropRef.current < 350) return
    updateAimFromEvent(event)
    if (dropCurrentFish(gameRef.current)) refreshUi()
  }, [refreshUi, updateAimFromEvent])

  const handlePauseToggle = useCallback(() => {
    const now = Date.now()
    if (now - lastControlActionRef.current < 250) return
    lastControlActionRef.current = now
    if (togglePause(gameRef.current)) refreshUi()
  }, [refreshUi])

  const handleBubbleShield = useCallback(() => {
    const now = Date.now()
    if (now - lastControlActionRef.current < 250) return
    lastControlActionRef.current = now
    if (activateBubbleShield(gameRef.current)) {
      refreshUi()
      if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current, backgroundRef.current)
    }
  }, [ctxRef, refreshUi])

  const handleFreezeFlow = useCallback(() => {
    const now = Date.now()
    if (now - lastControlActionRef.current < 250) return
    lastControlActionRef.current = now
    if (activateFreezeFlow(gameRef.current)) {
      refreshUi()
      if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current, backgroundRef.current)
    }
  }, [ctxRef, refreshUi])

  const triggerHaptic = useCallback((type: 'light' | 'medium' | 'heavy' = 'light') => {
    if (!hapticsEnabled) return
    try {
      const vibrateShort = (Taro as any).vibrateShort
      if (typeof vibrateShort === 'function') vibrateShort({ type })
    } catch {
      // 缂哄皯鎸姩鑳藉姏鏃朵笉褰卞搷涓昏鐜╂硶
    }
  }, [hapticsEnabled])

  useEffect(() => {
    if (ui.totalDrops > lastDropCountRef.current) {
      lastDropCountRef.current = ui.totalDrops
      triggerHaptic('light')
    }
    if (ui.merges > lastMergeCountRef.current) {
      lastMergeCountRef.current = ui.merges
      triggerHaptic('medium')
    }
    if (ui.status === 'gameover' && previousStatusRef.current !== 'gameover') {
      try {
        const vibrateLong = (Taro as any).vibrateLong
        if (hapticsEnabled && typeof vibrateLong === 'function') vibrateLong()
      } catch {
        // 缂哄皯闀挎寔鎸姩鑳藉姏鏃朵笉褰卞搷涓昏鐜╂硶
      }
    }
    previousStatusRef.current = ui.status
  }, [hapticsEnabled, triggerHaptic, ui.merges, ui.status, ui.totalDrops])

  const toggleHaptics = useCallback(() => {
    const now = Date.now()
    if (now - lastControlActionRef.current < 250) return
    lastControlActionRef.current = now
    const next = !hapticsEnabled
    setHapticsEnabled(next)
    try {
      (Taro as any).setStorageSync(HAPTIC_KEY, next)
    } catch {
      // 鏈湴瀛樺偍涓嶅彲鐢ㄦ椂浠嶄繚鎸佹湰灞€璁剧疆
    }
  }, [hapticsEnabled])

  const restart = useCallback(() => {
    const now = Date.now()
    if (now - lastControlActionRef.current < 250) return
    lastControlActionRef.current = now
    gameRef.current = createGame(highScore)
    lastFrameRef.current = 0
    lastUiRef.current = 0
    refreshUi()
    if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current, backgroundRef.current)
  }, [ctxRef, highScore, refreshUi])

  const openGallery = useCallback(() => {
    setGalleryOpen(true)
  }, [])

  useEffect(() => {
    const runtimeWindow = typeof window !== 'undefined' ? window : null
    if (!runtimeWindow?.addEventListener) return undefined
    const handleKeyDown = (event: any) => {
      if (event?.key === ' ' || event?.key === 'Enter') {
        event.preventDefault?.()
        handleMouseClick(event)
      } else if (event?.key === 'p' || event?.key === 'P') {
        event.preventDefault?.()
        handlePauseToggle()
      } else if (event?.key === 'ArrowLeft' || event?.key === 'ArrowRight') {
        if (gameRef.current.status === 'gameover' || gameRef.current.status === 'paused') return
        const direction = event.key === 'ArrowLeft' ? -1 : 1
        setAim(gameRef.current, gameRef.current.aimX + direction * 22)
      }
    }
    runtimeWindow.addEventListener('keydown', handleKeyDown)
    return () => runtimeWindow.removeEventListener('keydown', handleKeyDown)
  }, [handleMouseClick, handlePauseToggle])

  useDidHide(() => {
    hiddenRef.current = true
    cancelScheduledFrame()
  })

  useDidShow(() => {
    hiddenRef.current = false
    lastFrameRef.current = 0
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
      const image = canvas.createImage?.()
        || ((globalThis as any).Image ? new (globalThis as any).Image() : null)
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
    return () => {
      cancelled = true
      loopRef.current = null
      cancelScheduledFrame()
    }
  }, [cancelScheduledFrame, canvasReady, canvasRef, ctxRef, refreshUi, scheduleNextFrame])

  const nextFishName = fishName(ui.nextLevel)
  const currentFishName = fishName(ui.currentLevel)

  return (
    <View className="fish-page">
      <CustomNavSpace />
      <View className="fish-header">
        <View className="fish-header-copy">
          <Text className="fish-title">合成大肥鱼</Text>
          <Text className="fish-subtitle">把小鲸娘一路合成到大肥鱼</Text>
        </View>
        <View className="fish-score-block">
          <Text className="fish-score-label">本局分数</Text>
          <Text className="fish-score-value">{ui.score}</Text>
          <Text className="fish-best-value">最高 {highScore}</Text>
        </View>
      </View>

      <View className="fish-stage">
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
        {ui.status !== 'gameover' ? (
          <View className="fish-pause-button" onClick={handlePauseToggle} onTap={handlePauseToggle}>
            <Text>{ui.status === 'paused' ? '继续' : '暂停'}</Text>
          </View>
        ) : null}
        {ui.status === 'paused' ? (
          <View className="fish-pause-panel">
            <Text className="fish-pause-title">游戏已暂停</Text>
            <Text className="fish-pause-detail">当前进度已保留，继续后可以接着投放</Text>
            <View className="fish-pause-resume" onClick={handlePauseToggle} onTap={handlePauseToggle}><Text>继续游戏</Text></View>
          </View>
        ) : null}
        {canvasInitFailed ? (
          <View className="fish-canvas-error">
            <Text>成长场暂时没有准备好</Text>
            <Text className="fish-canvas-error-small">请重新进入这张卡片</Text>
          </View>
        ) : null}
        {ui.status === 'gameover' ? (
          <View className="fish-result-panel">
            <Text className="fish-result-overline">本局结束</Text>
            <Text className="fish-result-title">成长场满了</Text>
            <Text className="fish-result-score">{ui.score}</Text>
            <Text className="fish-result-detail">最高等级 · {fishName(ui.maxLevel)} · 合成 {ui.merges} 次</Text>
            <Text className="fish-result-detail">最高 Combo · {ui.maxCombo} · 投放 {ui.totalDrops} 次</Text>
          </View>
        ) : null}
      </View>

      <View className="fish-control-row">
        <View className="fish-next-box">
          <Image className="fish-next-thumb" src={FAT_FISH_LEVEL_URLS[ui.nextLevel]} mode="aspectFit" />
          <View className="fish-next-copy">
            <Text className="fish-next-label">下一条</Text>
            <Text className="fish-next-name">{nextFishName}</Text>
            <Text className="fish-next-level">LV.{ui.nextLevel + 1}</Text>
          </View>
        </View>
        <View className="fish-action-copy">
          <View className="fish-current-name"><View className="fish-status-dot" /><Text>当前 · {currentFishName}</Text></View>
        </View>
        <View className="fish-gallery-button" onClick={openGallery} onTap={openGallery}><View className="fish-gallery-icon">鲸</View><Text>图鉴</Text></View>
        {ui.status === 'gameover' && (
          <View className="fish-restart-button" onClick={restart} onTap={restart}><Text>再来一局</Text></View>
        )}
      </View>

      <View className="fish-tool-row">
        <View
          className={`fish-tool-button fish-tool-bubble ${ui.bubbleCharges <= 0 ? 'is-disabled' : ''}`}
          onClick={handleBubbleShield}
          onTap={handleBubbleShield}
        >
          <Text className="fish-tool-icon">泡</Text>
          <View className="fish-tool-copy">
            <Text className="fish-tool-name">泡泡保护</Text>
            <Text className="fish-tool-count">{ui.bubbleMs > 0 ? '保护中' : `剩余 ${ui.bubbleCharges}`}</Text>
          </View>
        </View>
        <View
          className={`fish-tool-button fish-tool-freeze ${ui.freezeCharges <= 0 ? 'is-disabled' : ''}`}
          onClick={handleFreezeFlow}
          onTap={handleFreezeFlow}
        >
          <Text className="fish-tool-icon">冻</Text>
          <View className="fish-tool-copy">
            <Text className="fish-tool-name">冰冻水流</Text>
            <Text className="fish-tool-count">{ui.freezeMs > 0 ? '冻结中' : `剩余 ${ui.freezeCharges}`}</Text>
          </View>
        </View>
      </View>

      <View className="fish-feedback-row">
        <Text className="fish-feedback-label">震动反馈</Text>
        <View className="fish-feedback-toggle" onClick={toggleHaptics} onTap={toggleHaptics}>
          <Text>{hapticsEnabled ? '已开启' : '已关闭'}</Text>
        </View>
      </View>

      {galleryOpen ? (
        <View className="fish-gallery-overlay" onClick={() => setGalleryOpen(false)} onTap={() => setGalleryOpen(false)}>
          <View className="fish-gallery-sheet" onClick={(event) => event.stopPropagation()} onTap={(event) => event.stopPropagation()}>
            <FatFishGallery maxLevel={unlockedLevel} />
          </View>
        </View>
      ) : null}

    </View>
  )
}
