export type FishLevelConfig = {
  name: string
  radius: number
  color: string
  accent: string
  score: number
}

export const FISH_LEVELS: FishLevelConfig[] = [
  { name: '小鲸崽', radius: 13, color: '#7AD8ED', accent: '#D4F7F7', score: 2 },
  { name: '泡泡鲸', radius: 17, color: '#77B8E8', accent: '#BFE5FF', score: 5 },
  { name: '蓝尾鲸', radius: 22, color: '#5EA9E6', accent: '#C8ECFF', score: 12 },
  { name: '短发鲸娘', radius: 28, color: '#4D8ED2', accent: '#D4E9FF', score: 25 },
  { name: '长发鲸娘', radius: 35, color: '#5B76C5', accent: '#E0D9FF', score: 55 },
  { name: '深海鲸娘', radius: 43, color: '#4968B3', accent: '#C7D5FF', score: 110 },
  { name: '大尾鲸娘', radius: 53, color: '#3973B9', accent: '#A5D5FA', score: 220 },
  { name: '蓝色大肥鱼', radius: 65, color: '#2E5F9B', accent: '#D7F3FF', score: 500 },
  { name: '星冠鲸娘', radius: 78, color: '#29599C', accent: '#E6F4FF', score: 900 },
  { name: '海神大肥鱼', radius: 94, color: '#23477F', accent: '#F0F8FF', score: 1600 },
]

export const DROP_WEIGHT_PHASES = [
  [0.58, 0.30, 0.10, 0.02],
  [0.44, 0.31, 0.19, 0.06],
  [0.32, 0.30, 0.24, 0.14],
]

export const MAX_LEVEL = FISH_LEVELS.length - 1
export const SETTLING_WINDOW_MS = 280
export const COMBO_WINDOW_MS = 2000
export const DANGER_GRACE_MS = 1500

export const comboMultiplierFor = (combo: number) => {
  if (combo >= 31) return 8
  if (combo >= 22) return 7
  if (combo >= 16) return 6
  if (combo >= 11) return 5
  if (combo >= 7) return 4
  if (combo >= 4) return 3
  if (combo >= 2) return 2
  return 1
}

export const clampFishLevel = (level: number) => Math.max(0, Math.min(MAX_LEVEL, level))
