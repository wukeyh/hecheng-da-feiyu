import { Image, Text, View } from '@tarojs/components'
import { useState } from 'react'
import { FAT_FISH_LEVEL_URLS } from '../lib/fat-fish-assets'
import { FISH_LEVELS } from '../lib/fat-fish-config'

type FatFishGalleryProps = {
  maxLevel: number
  onClose?: () => void
}

export function FatFishGallery({ maxLevel, onClose }: FatFishGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const unlockedCount = Math.min(maxLevel + 1, FISH_LEVELS.length)
  const progress = Math.round((unlockedCount / FISH_LEVELS.length) * 100)
  const remainingCount = FISH_LEVELS.length - unlockedCount
  const allUnlocked = remainingCount === 0
  const selectedLevel = selectedIndex === null ? null : FISH_LEVELS[selectedIndex]
  const selectedUnlocked = selectedIndex !== null && selectedIndex <= maxLevel

  return (
    <View className="fat-fish-gallery">
      <View className="fat-fish-gallery-grip" />
      <View className="fat-fish-gallery-head">
        <View className="fat-fish-gallery-head-copy">
          <Text className="fat-fish-gallery-title">鲸鱼娘图鉴</Text>
          <Text className={`fat-fish-gallery-progress${allUnlocked ? ' is-complete' : ''}`}>
            {remainingCount > 0
              ? `已解锁 ${unlockedCount}/${FISH_LEVELS.length} · 还差 ${remainingCount} 位 (・ω・)`
              : `已解锁 ${unlockedCount}/${FISH_LEVELS.length} ☆ 全部收集`}
          </Text>
        </View>
        {onClose ? (
          <View className="fat-fish-gallery-close" onClick={onClose}><Text>✕</Text></View>
        ) : null}
      </View>
      <View className={`fat-fish-gallery-bar${allUnlocked ? ' is-complete' : ''}`}>
        <View className="fat-fish-gallery-bar-fill" style={{ width: `${progress}%` }} />
      </View>
      <View className="fat-fish-gallery-list">
        {[0, 1, 2].map((rowIndex) => {
          const row = FISH_LEVELS.slice(rowIndex * 4, rowIndex * 4 + 4)
          return (
            <View className={`fat-fish-gallery-row${row.length < 4 ? ' is-last' : ''}`} key={rowIndex}>
              {row.map((level, cellIndex) => {
                const index = rowIndex * 4 + cellIndex
                const unlocked = index <= maxLevel
                const isTop = unlocked && index === maxLevel
                const lastClass = row.length < 4 ? (cellIndex === 0 ? ' is-last-first' : ' is-last-second') : ''
                return (
                  <View className={`fat-fish-gallery-item${unlocked ? '' : ' is-locked'}${lastClass}`} key={level.name} onClick={() => setSelectedIndex(index)}>
                    {isTop ? <View className="fat-fish-gallery-badge"><Text>最高</Text></View> : null}
                    <View className="fat-fish-gallery-sprite">
                      <Image
                        className="fat-fish-gallery-image"
                        src={FAT_FISH_LEVEL_URLS[index] as any}
                        mode="aspectFit"
                      />
                      {!unlocked ? <View className="fat-fish-gallery-lock"><Text>?</Text></View> : null}
                    </View>
                    <Text className="fat-fish-gallery-level">LV.{index + 1}</Text>
                    <Text className="fat-fish-gallery-name">{unlocked ? level.name : '未解锁'}</Text>
                  </View>
                )
              })}
            </View>
          )
        })}
      </View>
      {selectedIndex !== null && selectedLevel ? (
        <View className="fat-fish-gallery-detail">
          <View className="fat-fish-gallery-detail-backdrop" onClick={() => setSelectedIndex(null)} />
          <View className="fat-fish-gallery-detail-card">
            <View className="fat-fish-gallery-detail-close" onClick={() => setSelectedIndex(null)}><Text>✕</Text></View>
            <View className="fat-fish-gallery-detail-avatar">
              <Image
                className="fat-fish-gallery-detail-image"
                src={FAT_FISH_LEVEL_URLS[selectedIndex] as any}
                mode="aspectFit"
              />
              {!selectedUnlocked ? <View className="fat-fish-gallery-detail-lock"><Text>?</Text></View> : null}
            </View>
            <View className="fat-fish-gallery-detail-copy">
              <Text className="fat-fish-gallery-detail-name">{selectedUnlocked ? selectedLevel.name : '???'}</Text>
              <Text className="fat-fish-gallery-detail-meta">
                {selectedUnlocked ? `LV.${selectedIndex + 1} · 基础分 ${selectedLevel.score}` : `LV.${selectedIndex + 1} · 尚未解锁`}
              </Text>
              <View className={`fat-fish-gallery-detail-status${selectedUnlocked ? '' : ' is-locked'}`}>
                <Text>
                  {selectedUnlocked
                    ? (selectedIndex === maxLevel ? '当前最高等级' : '已解锁')
                    : `合成到 LV.${selectedIndex + 1} 解锁`}
                </Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  )
}
