<div align="center">

<h1>Excalidraw Workspace</h1>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-7c3aed" alt="MIT License" /></a>
  <a href="https://github.com/qiudeng7/excalidraw-workspace/releases"><img src="https://img.shields.io/github/v/release/qiudeng7/excalidraw-workspace?include_prereleases&amp;color=7c3aed" alt="GitHub Release" /></a>
  <a href="docs/deployment.md"><img src="https://img.shields.io/badge/Cloudflare-Workers-f38020?logo=cloudflare&amp;logoColor=white" alt="Deploy on Cloudflare Workers" /></a>
  <a href="docs/deployment.md"><img src="https://img.shields.io/badge/Docker-Self--hosted-2496ed?logo=docker&amp;logoColor=white" alt="Self-host with Docker" /></a>
</p>

<p>Excalidraw Workspace 是一个可以管理多个画布的在线应用，支持自动保存、云同步、画布内编辑markdown、多人协作、画布分享，支持 Cloudflare Worker 和 docker 部署，本项目基于 nuxt 和 excalidraw。</p>

<p>
  <a href="https://excalidraw-workspace.qiudeng.workers.dev/"><strong>在线使用</strong></a> ·
  <a href="https://excalidraw-workspace-preview.qiudeng.workers.dev/">新功能测试版本</a>（账号和数据与正式站相互独立） ·
  <a href="docs/deployment.md">部署</a> ·
  <a href="#目录">开发文档</a> ·
  <a href="https://github.com/qiudeng7/excalidraw-workspace/releases">更新日志</a>
</p>

</div>

[![Excalidraw Workspace 产品预览：工作空间目录、多画布标签、流程图与 Markdown 笔记](docs/assets/workspace-preview.png)](docs/assets/workspace-preview.png)

## 目录

[本地启动](docs/development/local-development.md) · [开发规范](docs/development/workflow.md) · [架构](docs/development/architecture.md) · [验证](docs/development/testing.md) · [部署](docs/deployment.md) · [许可证](docs/license.md)

| 模块                                                 | 功能                                                                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [账户与访问](docs/development/accounts.md)           | 初始化管理员、注册与登录、恢复登录状态、退出登录、修改昵称与密码、账号方式开关、OIDC 登录                                              |
| [管理后台](docs/development/admin.md)                | 独立 `/admin` 后台：概览、用户/会话/限流/注册与 OIDC 配置、工作空间/文件夹/画布（含只读预览与复制）/素材库、协作房间、全站回收站与清理 |
| [工作空间](docs/development/workspaces.md)           | 恢复工作目录、切换工作空间、创建工作空间、重命名工作空间、删除工作空间、搜索画布内容、框选与批量整理                                   |
| [侧栏与文件组织](docs/development/sidebar.md)        | 最多 5 层文件夹、收藏与独立排序、拖动排序与快捷撤销、右键菜单、分页加载、折叠状态、版本与仓库入口                                      |
| [画布](docs/development/canvases.md)                 | 创建画布、切换画布、打开多个画布、保存内容、处理保存冲突、重命名画布、删除画布、30 天回收站、调整顺序、缓存与草稿                      |
| [个人素材库](docs/development/library.md)            | 读取素材库、保存素材库                                                                                                                 |
| [账户设置](docs/development/user-settings.md)        | 加载设置、修改与保存设置、处理设置冲突、外观主题（浅色/深色/跟随系统）                                                                 |
| [编辑器](docs/development/editor.md)                 | 调整绘图交互、Ctrl 点击多选、箭头沿线选中高亮、移动端默认抓手、编辑富文本、局部高亮、收藏与复用颜色、智能复制、原始兼容复制、导入导出  |
| [代码块语法高亮](docs/development/code-highlight.md) | 围栏语言识别与别名、按需加载语法、编辑/画布/导出颜色一致、失败回退纯文本                                                               |
| [更新公告与日志](docs/development/releases.md)       | 自动展示公告、回看历史更新、维护发布内容                                                                                               |
| [协作与分享](docs/development/collaboration.md)      | 并发编辑、成员邀请与链接、三种查看模式、离线队列、权限撤销、按需实时连接、房间迁移和恢复                                               |
| [被宿主集成](docs/development/integration.md)        | Module Federation 三层暴露（整体应用/界面块/无界面 client）、构建 remote、宿主接入、反向代理前缀、嵌入主题                             |

## License

本项目自己的代码采用 [MIT](LICENSE) 许可证，纳入仓库的 Excalidraw 代码保留[上游 MIT 版权与许可声明](packages/excalidraw/LICENSE)。发布产物随附这两份许可原文，可在“设置 → 通用 → 开源许可”查看；详情见[许可证文档](docs/license.md)。
