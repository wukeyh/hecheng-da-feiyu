import { Image, Text, View } from '@tarojs/components'
import level8HeroUrl from '@/assets/fat-fish/level-8-hero.png'

const heroSource = typeof level8HeroUrl === 'string'
  ? level8HeroUrl
  : (level8HeroUrl as any)?.default || level8HeroUrl

export function FatFishHero() {
  return (
    <View className="fat-fish-hero">
      <Image className="fat-fish-hero-image" src={heroSource} mode="aspectFit" />
      <View className="fat-fish-hero-copy">
        <Text className="fat-fish-hero-label">最终目标 · LV.8</Text>
        <Text className="fat-fish-hero-title">蓝色大肥鱼</Text>
        <Text className="fat-fish-hero-subtitle">让小鲸娘一路合成到深海终点</Text>
      </View>
    </View>
  )
}