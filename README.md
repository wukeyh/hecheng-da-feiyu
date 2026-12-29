# 合成大肥鱼

抖音兴趣卡小游戏原型，玩法参考合成类水箱游戏，核心形象采用蓝发鲸鱼娘与“蓝色大肥鱼”方向。

## 当前版本

- Canvas 2D 水箱与重力堆叠，背景图按比例 cover 裁切
- 同等级合成升级、2 秒窗口阶梯 Combo 倍率（计数保留 `Combo ×N`）
- 投放情境文案池（首次 / 普通 / 中号 / 大块头 / 海神 / 贴边 / 连投 / 危险警戒）与淡蓝投放胶囊，不覆盖合成提示
- 背景音乐沿用宿主 Feed BGM（落地页 `landing_behavior: continue` 延续播放）；玩法音效 6 组：投放落水、合成、Combo 升档、新图鉴解锁、LV10 达成、失败，均通过 `createInnerAudioContext` 播放，音频能力不可用时静默降级
- 危险线 1.5 秒倒计时与临界警示、结算最高分对比
- 落地页与 OpenCard 统一点击投放（280ms 稳定窗口）
- 图鉴详情弹层、解锁条件、新解锁飘条与全部收集完成态
- 10 级蓝发鲸鱼娘透明精灵图（CDN 外置），加载失败时保留程序化绘制降级方案
- 落地页造型与卡片端保持同一套奶油 / 天空蓝 / 珊瑚 / 金色视觉语言

## 性能与资源

- 等级图与场地背景图通过 `interest-card-cli transfer-file` 上传到项目 CDN，`fat-fish-assets.ts` 直接引用稳定地址；本地 `src/assets/fat-fish/` 仅作为源文件备份，不进入构建产物
- 6 段 MP3 音效同样经 CDN 外置，总大小约 23KB，两端共用同一组地址；静音策略按兴趣卡默认 `obeyMuteSwitch = false`
- 两端包体合计约 2MB（microapp.zip ≈ 0.84MB，opencard.zip ≈ 1.15MB），满足 16MB 限制
- 物理与绘制循环避免逐帧频繁分配，长跑冒烟测试（3 局 × 300 投放 × 落地页 / 卡片端）稳定通过

## 本地开发

```bash
corepack pnpm install
corepack pnpm dev
```

## 角色素材说明

当前 10 级素材使用 `src/assets/fat-fish/levels/level-1.png` 到 `level-10.png`，运行时由 `src/lib/fat-fish-assets.ts` 引用项目 CDN 上的同名资源；`opencard/src/lib/fat-fish-assets.ts` 复用同一组地址。本地 `src/assets/fat-fish/` 与 `opencard/src/assets/fat-fish/` 保留原文件备份，不打包进最终产物。

当前图片用于玩法原型和视觉评审。若要商业发行或替换为社区二创立绘，请逐项确认作者授权、署名和用途范围。社区鲸鱼娘资源整理页不代表 DeepSeek 官方立场。

## 目录

- `src` 落地页版本
- `opencard` 作品卡版本
- `feed` 兴趣卡数据和 schema
- `GAME_PLAN.md` 玩法闭环
- `DESIGN.md` 视觉与交互设计
