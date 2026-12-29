import { FAT_FISH_SFX_URLS } from '../lib/fat-fish-assets'

export type FatFishSfxName = 'drop' | 'merge' | 'combo' | 'unlock' | 'win' | 'fail'

type AudioLike = {
  src: string
  volume: number
  obeyMuteSwitch: boolean
  playbackRate?: number
  play: () => void
  stop?: () => void
  pause?: () => void
  destroy?: () => void
  onError?: (handler: (error: any) => void) => void
}

type PoolEntry = {
  audio: AudioLike
  lastPlayedAt: number
}

type RetryTimer = ReturnType<typeof setTimeout>

const SFX_VOLUMES: Record<FatFishSfxName, number> = {
  drop: 0.36,
  merge: 0.4,
  combo: 0.34,
  unlock: 0.44,
  win: 0.52,
  fail: 0.38,
}

// 同时叠音时使用多个实例，避免对正在播放的实例 stop 后立刻 play 导致丢音
const SFX_POOL_SIZE: Record<FatFishSfxName, number> = {
  drop: 2,
  merge: 4,
  combo: 1,
  unlock: 1,
  win: 1,
  fail: 1,
}

// 估算单次播放占用窗口，超过窗口的实例优先复用
const SFX_BUSY_MS: Record<FatFishSfxName, number> = {
  drop: 260,
  merge: 260,
  combo: 360,
  unlock: 500,
  win: 1200,
  fail: 850,
}

const clampRate = (rate: number | undefined) => {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return 1
  return Math.max(0.5, Math.min(2, rate))
}

export class FatFishSfx {
  private taro: any = null
  private pools: Partial<Record<FatFishSfxName, PoolEntry[]>> = {}
  private lastPlayedAt: Partial<Record<FatFishSfxName, number>> = {}
  private retryTimers: Partial<Record<FatFishSfxName, RetryTimer>> = {}

  attach(taro: any) {
    if (!taro || this.taro === taro) return
    this.destroyContexts()
    this.taro = taro
    if (typeof taro.createInnerAudioContext !== 'function') return
    ;(Object.keys(FAT_FISH_SFX_URLS) as FatFishSfxName[]).forEach((name) => {
      this.ensurePool(name)
    })
  }

  private ensurePool(name: FatFishSfxName): PoolEntry[] {
    if (this.pools[name]) return this.pools[name] || []
    if (!this.taro || typeof this.taro.createInnerAudioContext !== 'function') return []
    const pool: PoolEntry[] = []
    const size = SFX_POOL_SIZE[name] || 1
    for (let i = 0; i < size; i += 1) {
      try {
        const audio: AudioLike = this.taro.createInnerAudioContext()
        audio.src = FAT_FISH_SFX_URLS[name]
        audio.obeyMuteSwitch = false
        audio.volume = SFX_VOLUMES[name]
        const entry: PoolEntry = { audio, lastPlayedAt: 0 }
        audio.onError?.(() => {
          entry.lastPlayedAt = 0
        })
        pool.push(entry)
      } catch {
        // 单个实例创建失败不影响其余实例
      }
    }
    if (pool.length > 0) this.pools[name] = pool
    return pool
  }

  play(name: FatFishSfxName, options: { rate?: number; volume?: number; throttleMs?: number } = {}) {
    const now = Date.now()
    const throttleMs = options.throttleMs ?? 40
    const last = this.lastPlayedAt[name] || 0
    if (now - last < throttleMs) return
    const pool = this.ensurePool(name)
    if (pool.length === 0) return
    this.lastPlayedAt[name] = now

    // 选最久未播放的实例，优先复用已空闲的实例
    const busyMs = SFX_BUSY_MS[name] || 260
    const entry = pool.find((candidate) => candidate.lastPlayedAt === 0 || now - candidate.lastPlayedAt >= busyMs)
    if (!entry) {
      if (name === 'merge') this.scheduleRetry(name, options, pool, now, busyMs)
      return
    }
    entry.lastPlayedAt = now
    try {
      entry.audio.playbackRate = clampRate(options.rate)
    } catch {
      // 低版本不支持变速时保持原速
    }
    try {
      entry.audio.volume = Math.max(0, Math.min(1, options.volume ?? SFX_VOLUMES[name]))
    } catch {
      // 忽略音量设置失败
    }
    try {
      entry.audio.play()
    } catch {
      entry.lastPlayedAt = 0
    }
  }

  private scheduleRetry(name: FatFishSfxName, options: { rate?: number; volume?: number; throttleMs?: number }, pool: PoolEntry[], now: number, busyMs: number) {
    if (this.retryTimers[name]) return
    const oldest = pool.reduce((current, candidate) => candidate.lastPlayedAt < current.lastPlayedAt ? candidate : current, pool[0])
    const delay = Math.max(30, busyMs - Math.max(0, now - oldest.lastPlayedAt))
    this.retryTimers[name] = setTimeout(() => {
      this.retryTimers[name] = undefined
      this.play(name, { ...options, throttleMs: 0 })
    }, delay)
  }

  pauseAll() {
    this.clearRetryTimers()
    ;(Object.keys(this.pools) as FatFishSfxName[]).forEach((name) => {
      const pool = this.pools[name] || []
      pool.forEach((entry) => {
        try {
          // 一次性音效隐藏时直接停止，重新进入从开头播放，不恢复残片
          entry.audio.stop?.()
        } catch {
          // 忽略停止失败
        }
        entry.lastPlayedAt = 0
      })
    })
    this.lastPlayedAt = {}
  }

  private destroyContexts() {
    this.clearRetryTimers()
    ;(Object.keys(this.pools) as FatFishSfxName[]).forEach((name) => {
      const pool = this.pools[name] || []
      pool.forEach((entry) => {
        try {
          entry.audio.stop?.()
          entry.audio.destroy?.()
        } catch {
          // 忽略销毁失败
        }
      })
    })
    this.pools = {}
    this.lastPlayedAt = {}
  }

  private clearRetryTimers() {
    ;(Object.keys(this.retryTimers) as FatFishSfxName[]).forEach((name) => {
      const timer = this.retryTimers[name]
      if (timer) clearTimeout(timer)
    })
    this.retryTimers = {}
  }

  destroy() {
    this.destroyContexts()
    this.taro = null
  }
}
