# 合成大肥鱼

抖音兴趣卡小游戏原型，玩法参考合成类水箱游戏，核心形象采用蓝发鲸鱼娘与“蓝色大肥鱼”方向。

## 当前版本

- Canvas 2D 水箱与重力堆叠
- 同等级合成升级与连锁 Combo
- 危险线判负、结算和重开
- 落地页拖动投放与 OpenCard 点击投放
- 10 级蓝发鲸鱼娘透明精灵图
- 精灵图加载失败时保留程序化绘制降级方案

## 本地开发

```bash
corepack pnpm install
corepack pnpm dev
```

## 角色素材说明

`src/assets/fat-fish/whale-girl-levels.png` 是首版 4×2 透明精灵图，按等级 1 到 8 从左到右、从上到下排列。10 级版本使用 `src/assets/fat-fish/levels/level-1.png` 到 `level-10.png`，项目中的素材也复制到 `opencard/src/assets/fat-fish/`。

当前图片用于玩法原型和视觉评审。若要商业发行或替换为社区二创立绘，请逐项确认作者授权、署名和用途范围。社区鲸鱼娘资源整理页不代表 DeepSeek 官方立场。

## 目录

- `src` 落地页版本
- `opencard` 作品卡版本
- `feed` 兴趣卡数据和 schema
- `GAME_PLAN.md` 玩法闭环
- `DESIGN.md` 视觉与交互设计
