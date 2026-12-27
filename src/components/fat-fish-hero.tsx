import { Image, Text, View } from '@tarojs/components'
import { FAT_FISH_LEVEL_URLS } from '@/lib/fat-fish-assets'

export function FatFishHero() {
  return (
    <View className="fat-fish-hero">
      <Image className="fat-fish-hero-image" src={FAT_FISH_LEVEL_URLS[7] as any} mode="aspectFit" />
      <View className="fat-fish-hero-copy">
        <Text className="fat-fish-hero-label">最终目标 · LV.8</Text>
        <Text className="fat-fish-hero-title">蓝色大肥鱼</Text>
        <Text className="fat-fish-hero-subtitle">让小鲸娘一路合成到深海终点</Text>
      </View>
    </View>
  )
}