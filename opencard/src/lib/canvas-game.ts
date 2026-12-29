import { useCardTaro, useReady } from "@tarojs/taro"
import { useCallback, useEffect, useRef, useState } from "react"

import type { PointerPoint } from "./pointer"

export const GAME_ONE_SCREEN_CLASS = "game-one-screen"
export const GAME_STAGE_CLASS = "game-stage"
export const GAME_CANVAS_FILL_CLASS = "game-canvas-fill"
export const GAME_OVERLAY_PASSTHROUGH_CLASS = "game-overlay-pass-through"
export const GAME_OVERLAY_INTERACTIVE_CLASS = "game-overlay-interactive"

export type CanvasRect = {
  left: number
  top: number
  width: number
  height: number
}

export type Canvas2DOptions = {
  canvasId: string
  logicalWidth: number
  logicalHeight: number
  retryLimit?: number
  retryDelayMs?: number
}

export function toCanvasPoint(
  point: PointerPoint,
  rect: CanvasRect,
  logicalWidth: number,
  logicalHeight: number,
) {
  return {
    x: ((point.clientX - rect.left) / rect.width) * logicalWidth,
    y: ((point.clientY - rect.top) / rect.height) * logicalHeight,
  }
}

/**
 * Canvas 2D 鍒濆鍖栭€氱敤 Hook銆? *
 * 绾﹀畾锛? * - 缁熶竴浣跨敤 Taro.createSelectorQuery锛屼笉瑕佷娇鐢ㄦ祻瑙堝櫒 DOM API銆? * - 鍚屾椂缂撳瓨 canvas node銆乧tx 涓?bounding rect锛屼緵鎷栨嫿鍧愭爣鎹㈢畻浣跨敤銆? * - selectorQuery 鍏佽鏈夐檺閲嶈瘯锛岄伩鍏嶉娆℃覆鏌撴椂搴忓鑷撮粦灞忋€? * - 瀵瑰簲 `#canvasId` 鐨?Canvas 蹇呴』宸茬粡鎸傚湪鏍戜笂銆傛湰 Hook 鍦?useReady 鑷姩 init锛屾潯浠舵覆鏌撶殑鐢诲竷涓嶈渚濊禆杩欐鑷姩璋冪敤锛涚瓑鑺傜偣鍏ユ爲鍚庡啀璋冪敤杩斿洖鐨?initCanvas銆? */
export function useCanvas2D(options: Canvas2DOptions) {
  const {
    canvasId,
    logicalWidth,
    logicalHeight,
    retryLimit = 8,
    retryDelayMs = 150,
  } = options
  const canvasRef = useRef<any>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const canvasRectRef = useRef<CanvasRect>({
    left: 0,
    top: 0,
    width: logicalWidth,
    height: logicalHeight,
  })
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cardTaroRef = useRef<any>(null)
  const [canvasReady, setCanvasReady] = useState(false)
  const [canvasInitFailed, setCanvasInitFailed] = useState(false)

  const initCanvas = useCallback((attempt = 0) => {
    const taro = cardTaroRef.current
    if (!taro) return
    const query = taro.createSelectorQuery()
    query.select(`#${canvasId}`).fields({ node: true, size: true })
    query.select(`#${canvasId}`).boundingClientRect()
    query.exec((res: any[]) => {
      const canvasInfo = res?.[0]
      const rect = res?.[1]
      const canvas = canvasInfo?.node

      const retry = () => {
        if (attempt >= retryLimit) {
          setCanvasInitFailed(true)
          return
        }
        retryTimerRef.current = setTimeout(() => initCanvas(attempt + 1), retryDelayMs)
      }

      if (!canvas) {
        retry()
        return
      }

      const ctx = canvas.getContext("2d")
      if (!ctx) {
        retry()
        return
      }

      canvasRef.current = canvas
      ctxRef.current = ctx
      canvas.width = logicalWidth
      canvas.height = logicalHeight
      canvasRectRef.current = {
        left: rect?.left || 0,
        top: rect?.top || 0,
        width: rect?.width || canvasInfo?.width || logicalWidth,
        height: rect?.height || canvasInfo?.height || logicalHeight,
      }
      setCanvasInitFailed(false)
      setCanvasReady(true)
    })
  }, [canvasId, logicalHeight, logicalWidth, retryDelayMs, retryLimit])

  useCardTaro((taro) => {
    cardTaroRef.current = taro
    initCanvas()
  })

  useReady(() => {
    initCanvas()
  })

  const refreshCanvasRect = useCallback(() => {
    const taro = cardTaroRef.current
    if (!taro || !canvasRef.current) return
    const query = taro.createSelectorQuery()
    query.select(`#${canvasId}`).boundingClientRect()
    query.exec((res: any[]) => {
      const rect = res?.[0]
      if (!rect?.width || !rect?.height) return
      canvasRectRef.current = {
        left: rect.left || 0,
        top: rect.top || 0,
        width: rect.width,
        height: rect.height,
      }
    })
  }, [canvasId])

  useEffect(() => {
    if (!canvasReady) return undefined
    const runtimeWindow = typeof window !== 'undefined' ? window : null
    if (!runtimeWindow?.addEventListener) return undefined
    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    const handleResize = () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        refreshTimer = null
        refreshCanvasRect()
      }, 60)
    }
    runtimeWindow.addEventListener('resize', handleResize)
    return () => {
      runtimeWindow.removeEventListener('resize', handleResize)
      if (refreshTimer) clearTimeout(refreshTimer)
    }
  }, [canvasReady, refreshCanvasRect])

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current)
      }
    }
  }, [])

  return {
    canvasRef,
    ctxRef,
    canvasRectRef,
    canvasReady,
    canvasInitFailed,
    initCanvas,
    refreshCanvasRect,
  }
}

export function useFrameScheduler() {
  const rafRef = useRef<number>(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scheduleNextFrame = useCallback((callback: FrameRequestCallback) => {
    if (typeof requestAnimationFrame === "function") {
      rafRef.current = requestAnimationFrame(callback)
      return
    }
    timerRef.current = setTimeout(() => callback(Date.now()), 16)
  }, [])

  const cancelScheduledFrame = useCallback(() => {
    if (typeof cancelAnimationFrame === "function" && rafRef.current) {
      cancelAnimationFrame(rafRef.current)
    }
    rafRef.current = 0
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => cancelScheduledFrame, [cancelScheduledFrame])

  return {
    scheduleNextFrame,
    cancelScheduledFrame,
  }
}

