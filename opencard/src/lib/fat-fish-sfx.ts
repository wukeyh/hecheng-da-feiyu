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
        audio.onError?.(() => {})
        pool.push({ audio, lastPlayedAt: 0 })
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
    let entry = pool[0]
    for (let i = 1; i < pool.length; i += 1) {
      if (pool[i].lastPlayedAt < entry.lastPlayedAt) entry = pool[i]
    }
    const busy = entry.lastPlayedAt > 0 && now - entry.lastPlayedAt < (SFX_BUSY_MS[name] || 260)
    entry.lastPlayedAt = now

    if (busy) {
      try {
        entry.audio.stop?.()
      } catch {
        // 停止旧片段失败时仍尝试播放
      }
    }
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
      // 音频能力不可用时静默降级，不影响玩法
    }
  }

  pauseAll() {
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

  destroy() {
    this.destroyContexts()
    this.taro = null
  }
}
