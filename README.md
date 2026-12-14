# UTOPIA

[打开在线体验](https://utopia-3d.pages.dev/)

基于 Three.js 和 Vite 的交互式 3D 角色网页。点击四角的主题名称，或按数字键 1–4，切换默认、圣诞、狐面和白药造型。桌面端用鼠标控制视线，手机端可通过触摸操作，或点 **Enable Tilt** 授权后用设备倾斜控制视线。

桌面端白色光环的圆心是点击位置。滚轮可缩放角色，按 F11 打开校准面板可调整镜头高度。切换造型时会保留当前构图。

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
- `public/model/` 包含角色、服装和贴图，`mobile/` 子目录提供手机端轻量资源。
- `public/art/` 和 `public/draco/` 包含界面图像与模型解码器。
- `src/style.css` 引入 Fontsource 字体，由 npm 安装并随构建产物一同发布。
- `tests/` 包含画质、手机交互和头发动态相关测试。
