import { Image, Text, View } from '@tarojs/components'
import { FAT_FISH_LEVEL_URLS } from '@/lib/fat-fish-assets'
import { FISH_LEVELS } from '@/lib/fat-fish-config'

type FatFishGalleryProps = {
  maxLevel: number
  onClose?: () => void
}

export function FatFishGallery({ maxLevel, onClose }: FatFishGalleryProps) {
  return (
    <View className="fat-fish-gallery">
      <View className="fat-fish-gallery-head">
        <Text className="fat-fish-gallery-title">鲸鱼娘图鉴</Text>
        <Text className="fat-fish-gallery-progress">已解锁 {Math.min(maxLevel + 1, FISH_LEVELS.length)}/{FISH_LEVELS.length}</Text>
        {onClose ? <View className="fat-fish-gallery-close-inline" onClick={onClose}><Text>关闭</Text></View> : null}
      </View>
      <View className="fat-fish-gallery-list">
        {FISH_LEVELS.map((level, index) => {
          const unlocked = index <= maxLevel
          return (
            <View className={`fat-fish-gallery-item${unlocked ? '' : ' is-locked'}`} key={level.name}>
              <View className="fat-fish-gallery-sprite">
                <Image
                  className="fat-fish-gallery-image"
                  src={FAT_FISH_LEVEL_URLS[index] as any}
                  mode="aspectFit"
                />
              </View>
              <Text className="fat-fish-gallery-level">LV.{index + 1}</Text>
              <Text className="fat-fish-gallery-name">{unlocked ? level.name : '未解锁'}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}
