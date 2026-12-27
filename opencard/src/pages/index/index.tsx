import { useCardTaro, useDidHide, useDidShow } from '@tarojs/taro'
import { Canvas, Image, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toCanvasPoint, useCanvas2D, useFrameScheduler } from '../../lib/canvas-game'
import { FAT_FISH_LEVEL_URLS } from '../../lib/fat-fish-assets'
import whaleGirlLevel8 from '../../assets/fat-fish/levels/level-8.png'
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  createGame,
  drawGame,
  dropCurrentFish,
  fishName,
  setAim,
  snapshotGame,
  updateGame,
  type GameModel,
  type GameSnapshot,
} from '../../lib/fat-fish-game'
import './index.css'

const CANVAS_ID = 'card-fat-fish-canvas'
type CardVariant = 'a' | 'b'

const readCardVariant = (): CardVariant => {
  const search = (globalThis as any)?.location?.search || ''
  return /(?:\?|&)variant=b(?:&|$)/.test(search) ? 'b' : 'a'
}

export default function IndexPage() {
  const cardTaroRef = useRef<any>(null)
  const [variant] = useState<CardVariant>(readCardVariant)
  const [highScore, setHighScore] = useState(0)
  const highScoreRef = useRef(0)
  const [ui, setUi] = useState<GameSnapshot>(() => snapshotGame(createGame()))
  const gameRef = useRef<GameModel>(createGame())
  const lastFrameRef = useRef(0)
  const lastUiRef = useRef(0)
  const hiddenRef = useRef(false)
  const loopRef = useRef<(() => void) | null>(null)
  const spriteRef = useRef<any>(null)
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
    gameRef.current = createGame(highScoreRef.current)
    lastFrameRef.current = 0
    refreshUi()
    if (ctxRef.current) drawGame(ctxRef.current, gameRef.current, spriteRef.current)
  }, [ctxRef, refreshUi])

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
    Promise.all(FAT_FISH_LEVEL_URLS.map(loadSprite)).then((sprites) => {
      if (cancelled) return
      const readySprites = sprites.every(Boolean) ? sprites : null
      spriteRef.current = readySprites
      drawGame(ctx, gameRef.current, readySprites)
    })
    const loop = (timestamp = 0) => {
      if (hiddenRef.current) return
      const previous = lastFrameRef.current || timestamp
      const delta = Math.min(32, timestamp - previous || 16)
      lastFrameRef.current = timestamp
      updateGame(gameRef.current, delta)
      drawGame(ctx, gameRef.current, spriteRef.current)
      if (timestamp - lastUiRef.current > 90 || gameRef.current.status === 'gameover') {
        lastUiRef.current = timestamp
        refreshUi()
      }
      scheduleNextFrame(loop)
    }
    loopRef.current = () => loop(0)
    drawGame(ctx, gameRef.current)
    scheduleNextFrame(loop)
    return () => { cancelled = true; loopRef.current = null; cancelScheduledFrame() }
  }, [cancelScheduledFrame, canvasReady, canvasRef, ctxRef, refreshUi, scheduleNextFrame])

  return (
    <View className="widget-root">
      <View className={`card-game-root card-game-root--${variant}`}>
        <View className="card-game-topline">
          <View>
            <Text className="card-game-kicker">鲸鱼娘成长卡</Text>
            <Text className="card-game-title">合成大肥鱼</Text>
          </View>
          <View className="card-game-score">
            <Text className="card-game-score-label">本局</Text>
            <Text className="card-game-score-value">{ui.score}</Text>
          </View>
        </View>
        {variant === 'b' ? (
          <View className="card-companion-banner">
            <View className="card-companion-avatar-wrap">
              <Image className="card-companion-avatar" src={whaleGirlLevel8} mode="aspectFit" />
            </View>
            <View className="card-companion-copy">
              <Text className="card-companion-eyebrow">鲸鱼娘陪你玩</Text>
              <Text className="card-companion-message">把两条同级小鱼碰在一起吧</Text>
            </View>
            <View className="card-companion-mood">
              <Text className="card-companion-mood-icon">✦</Text>
              <Text className="card-companion-mood-label">好心情</Text>
            </View>
            <View className="card-companion-next">
              <Text className="card-companion-next-label">下一条</Text>
              <Text className="card-companion-next-value">{fishName(ui.nextLevel)}</Text>
            </View>
          </View>
        ) : null}
        <View className="card-game-stage" __lynx_timing_flag="__lynx_timing_actual_fmp">
          <Canvas id={CANVAS_ID} type="2d" className="card-game-canvas" onClick={handleCanvasClick} />
          {canvasInitFailed ? <View className="card-game-error"><Text>成长场加载失败，请重进卡片</Text></View> : null}
          {ui.status === 'gameover' ? (
            <View className="card-game-result">
              <Text className="card-game-result-label">成长场满了</Text>
              <Text className="card-game-result-score">{ui.score}</Text>
              <Text className="card-game-result-detail">最高 · {fishName(ui.maxLevel)} 历史最高 · {highScore}</Text>
              <View className="card-game-restart" onClick={restart}><Text>再来一局</Text></View>
            </View>
          ) : null}
        </View>
        <View className="card-game-bottomline">
          <View>
            <Text className="card-game-next-label">下一条 {fishName(ui.nextLevel)}</Text>
          <Text className="card-game-hint">{ui.settlingMs > 0 ? '鱼群正在稳定…' : ui.status === 'gameover' ? '重新开始挑战' : '点击成长场落点投放'}</Text>
          </View>
          <Text className="card-game-combo">{ui.combo > 1 ? `连锁 ×${ui.combo}` : '同级相撞会升级'}</Text>
        </View>
      </View>
    </View>
  )
}
