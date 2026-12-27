import { Text, View } from '@tarojs/components'
import whaleGirlSpriteUrl from '@/assets/fat-fish/whale-girl-levels.png'
import { FISH_LEVELS } from '@/lib/fat-fish-config'

type FatFishGalleryProps = {
  maxLevel: number
}

const spriteSource = typeof whaleGirlSpriteUrl === 'string'
  ? whaleGirlSpriteUrl
  : (whaleGirlSpriteUrl as any)?.default || whaleGirlSpriteUrl

export function FatFishGallery({ maxLevel }: FatFishGalleryProps) {
  return (
    <View className="fat-fish-gallery">
      <View className="fat-fish-gallery-head">
        <Text className="fat-fish-gallery-title">鲸鱼娘图鉴</Text>
        <Text className="fat-fish-gallery-progress">已解锁 {Math.min(maxLevel + 1, FISH_LEVELS.length)}/{FISH_LEVELS.length}</Text>
      </View>
      <View className="fat-fish-gallery-list">
        {FISH_LEVELS.map((level, index) => {
          const unlocked = index <= maxLevel
          const column = index % 4
          const row = Math.floor(index / 4)
          const spriteStyle = {
            backgroundImage: `url(${spriteSource})`,
            backgroundSize: '400% 200%',
            backgroundPosition: `${column * (100 / 3)}% ${row * 100}%`,
          }
          return (
            <View className={`fat-fish-gallery-item${unlocked ? '' : ' is-locked'}`} key={level.name}>
              <View className="fat-fish-gallery-sprite" style={spriteStyle} />
              <Text className="fat-fish-gallery-level">LV.{index + 1}</Text>
              <Text className="fat-fish-gallery-name">{unlocked ? level.name : '未解锁'}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}
