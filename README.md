# UTOPIA

[打开在线体验](https://utopia-3d.pages.dev/)

基于 Three.js 和 Vite 的交互式 3D 角色网页。点击四角的主题名称，或按数字键 1–4，切换默认、圣诞、狐面和白药造型。桌面端用鼠标控制视线，手机端可通过触摸操作，或点 **Enable Tilt** 授权后用设备倾斜控制视线。

桌面端白色光环的圆心是点击位置。滚轮可缩放角色，按 F11 打开校准面板可调整镜头高度。切换造型时会保留当前构图。

## 切换渲染风格

默认使用写实渲染。点击右侧 **Cel Shade** 或按 **C** 切到三渲二，点击 **Realistic** 或再按一次 **C** 切回。手机上点击右侧的 **CEL** 或 **3D**。切换风格时会保留服装、视角、视线跟随和头发动态。换装键 **1–4** 在两种风格下都可用。

三渲二使用 V34 短片的配色和材质逻辑，在同一套实时模型上渲染。风格切换沿圆环扩散，系统开启“减少动态效果”时直接切换。画质档位控制分辨率、背景粒子数量和描边采样。电脑在自动画质最低档仍持续低于 27 帧时会临时减少渲染像素和发丝透明层，帧率稳定后逐步恢复。手动选择电脑画质会固定档位。

支持并行编译的浏览器会分批准备材质。首次切换显示 **Shading…** 或 **Loading…** 时仍可移动视线和调整镜头。桌面端可在空闲时预载其他造型，手机、开启省流量或报告 2G、3G 的设备按需加载服装。

## 本地启动

使用 Node.js 22 和 npm。在包含 `package.json` 的项目根目录执行以下命令。

```sh
npm ci
npm run dev
```

在支持 WebGL 2 的浏览器中打开 [本地开发页面](http://localhost:5174/)。手机测试陀螺仪需要 HTTPS 和设备授权。项目无需配置 API 密钥。

## 测试与生产构建

```sh
node --test
npm run build
npm run preview
```

构建产物位于 `dist/`。运行预览命令后打开 [本地生产预览](http://localhost:4173/)。静态资源使用根路径，请将 `dist/` 的内容发布到站点根目录。

## Cloudflare Pages

在 Pages 中连接 GitHub 仓库 `KAHAX/utopia-3d`，使用以下设置。

| 设置 | 值 |
| --- | --- |
| 生产分支 | `main` |
| 根目录 | 仓库根目录，留空 |
| 构建命令 | `npm run build` |
| 构建输出目录 | `dist` |
| Node.js | 22，见 `.nvmrc` |

启用生产分支自动部署后，推送到 `main` 即可触发重新构建。无需提交 `dist/` 或 `node_modules/`。

## 项目结构

- `index.html` 与 `src/` 包含页面、渲染、交互和自适应画质逻辑。
- `src/cel-style.js` 控制渲染风格切换，`src/portrait-prep.js` 分批准备材质和贴图，`cel-materials.js` 和 `cel-palette.js` 处理角色材质，`cel-ink.js` 和 `cel-sky.js` 负责描边、光效和背景。
- `public/model/` 包含角色、服装和贴图，`mobile/` 子目录提供手机端轻量资源。
- `public/art/` 和 `public/draco/` 包含界面图像与模型解码器。
- `src/style.css` 引入 Fontsource 字体，由 npm 安装并随构建产物一同发布。
- `tests/` 包含渲染切换、画质、手机交互和头发动态相关测试。
