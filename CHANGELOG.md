# 更新日志

本项目的所有重要变更都会记录在此文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.8.0] - 2026-12-26

### ✨ 新增
- **UI 重设计 V1.8（外壳 + 仪表盘）**：顶栏改为「品牌 / 主导航 / 右侧动作」三段式，主导航 5 个页面（总览 · 服务器 · 告警 · 指标 · 后台）平铺展示并按 `request.endpoint` 高亮，不再依赖 `:hover` 下拉；桌面保留悬停展开用户菜单，触屏改为点击展开（`aria-expanded` 同步）
- **仪表盘设置抽屉**：分组管理、添加服务器、麦块 API Key、服务器排序四段配置统一收进右侧 480px 抽屉，首屏只保留统计与服务器列表（1440×900 可见 7 行）
- **卡片 / 表格双视图**：默认卡片视图，切换偏好写入 `localStorage`，宽度 <720px 强制卡片；表格由 9 列收敛为 6 列（名称/地址 · 状态 · 玩家 · 延迟 · 分组 · 操作），ID 与协议徽标移入名称副行
- **图表改为右侧 slide-over**：480px 抽屉承载单个 Chart 实例，关闭即销毁，主题切换后按新令牌重建；移动端转为全屏 sheet；Chart.js 缺失时按需从原 CDN 加载
- **历史告警时间线**：按天分组（今天 / 昨天 / 日期），左侧色条区分掉线与恢复，配「全部 / 掉线 / 恢复」分段筛选与「今天 / 最近 7 天 / 最近 30 天」快捷范围，数据仍取现有 `alerts` 查询
- **管理后台按功能拆 Tab**：概览 / 用户 / 服务器 / 邮件与通知 / 数据与维护
- **全站 SVG 图标 sprite**：新增 `templates/partials/_icons.html`，仪表盘按钮的 emoji 换成内联 SVG，不引图标库与 CDN
- 新增 `static/ui.js`、`static/dashboard.js`，页面脚本从模板中拆出；`templates/dashboard.html` 由 1508 行拆成 7 个 partial，主文件 29 行

### 🔧 修复
- **告警铃铛脚本失效**：补齐 `#alertsBell / #alertsBadge / #alertsDropdown / #alertsList / #ackAllAlerts` DOM，接通 `/api/alerts/count` 30 秒轮询、未读列表与「全部忽略」，移除了永不赋值的 `window._applyAlertDarkMode`
- **PJAX 顶栏不更新**：`_pjax` 分支改为返回「标题 + 顶栏片段 + 提示条 + 内容」，`pjax.js` 用 DOMParser 同步 `.topbar-inner`、flash 与 CSRF meta，并派发 `pjax:load`；页面脚本改为幂等初始化 + `AbortController` 解绑，修复前进/后退时导航高亮错位、加载中再次导航被丢弃的问题
- **分组计数写死**：`if false` 硬编码分支改为按 `group_id` 实时统计，分组 chip 计数与列表一致
- **仪表盘 71 处内联 style 归零**：全部迁移为 CSS 类并适配深色令牌
- **登录 / 注册页空引用**：移除对不存在的 `#darkModeToggle` 的读写，改为只按本地偏好应用主题
- **后台服务器表端口列重复**：主机与端口合并为一列内联编辑，列数由 7 收为 6
- `static/sw.js` 缓存名带版本号（`mcmonitor-1.8.0`），激活时清理其它版本缓存；预缓存改为仅 `/static/` 静态资产，不再缓存需要登录的页面

### 🩹 回归修复（V1.8 验收后）
- 设置抽屉内「删除分组」的二次确认弹窗被抽屉遮罩压住、按钮点不动：层级改为令牌化（`--z-sheet: 1100` / `--z-menu: 1200` / `--z-modal: 1300`），模态弹窗恒高于右侧抽屉，抽屉自身交互不受影响
- admin 第二次经 PJAX 进入抛 `Identifier 'roleModalUserId' has already been declared`：admin 的两段页面脚本包进 IIFE，仅把行内事件所需的 `openRoleModal` / `closeRoleModal` / `submitRoleChange` / `saveEmailToggle` 挂到 `window`；同时复查其余模板（index、alerts、dashboard、login、register 等）均为 IIFE 或外部脚本，无同类顶层 `let/const` 隐患
- 后台 Tab 栏多出 1px 纵向滚动条：底部分隔线由 `border-bottom` 改为内阴影，配合 1px 内边距容纳 tab 的 `-1px` 下划线；隐藏滚动条轨道但保留横向滑动，视觉与原设计一致
- 附带修复：`data-confirm` 表单取消确认后，提交按钮不再停留在「处理中」加载态

### 🎨 优化
- 行内「更多」菜单改用 fixed 定位，避免被表格横向滚动容器裁切；滚动 / 缩放时自动收起
- 危险操作（删除服务器 / 分组 / 用户，开启维护模式，立即清理）统一走 `data-confirm` 二次确认
- 告警类型、在线状态等状态点改为 CSS 绘制，不再依赖 emoji

### ✅ 测试
- Python 3.12：`python -m unittest test_app.py -v`（14 项）、`test_old_db_compat.py`（7 项）全部通过，`flake8` 0 告警
- Chrome 实测：浅色 / 深色、390px、PJAX 前进后退、图表 sheet 开关与主题重建、铃铛轮询与忽略、空状态、后台 Tab，25 项断言与控制台零报错
- 回归复测（11 项断言）：抽屉内确认弹窗层级与真实鼠标点击删除、admin 二次 PJAX 进入无重复声明、Tab 栏在 1440 / 390 宽度均无多余滚动条

## [1.7.0] - 2026-12-26

### 🎨 优化
- **UI 重设计 V1.7（纯 CSS 改造）**：`static/style.css` 建立设计令牌层，颜色 / 圆角 / 间距 / 阴影统一为 CSS 自定义属性，浅色模式也全部走变量（此前浅色模式零变量、色值硬编码）
- **深色模式改为变量重赋值**：保留 `body.dark-mode` 类名，在该选择器下批量重赋值令牌，逐选择器覆盖由 191 条压缩为 8 条例外规则（下拉箭头图标、模板内联样式按钮、二次确认弹窗头部、拖拽手柄等无法用变量表达的场景）
- **合并重复定义**：`.input-sm`、`.empty-state`、`.server-actions` 由各两处定义合并为一处，视觉表现保持等价
- **主色收敛**：主按钮由 `#6c8dff` 调整为 `#4b5bb0`（白字对比度 3.05:1 → 6.14:1，满足 WCAG AA），焦点环、开关、协议徽标、排序序号等复用同色的控件一并统一；深色模式主按钮使用 `#5a67c4`（白字 5.03:1），链接 / 焦点描边改用 `#9db1ff`
- **色值收敛**：散落在各规则中的 353 处硬编码色值收敛为 135 个设计令牌，成功 / 危险 / 警告 / 中性语义色与徽标色统一，输入框、卡片、表格、弹窗共享同一套表面与边框令牌
- 视觉方向为克制的现代仪表盘，保留像素风基因：品牌图标硬边偏移阴影、等宽字体的地址与玩家标签、统计卡片整块状态色条

### 🔧 修复
- 深色模式下统计卡片顶部色条不再被主色统一覆盖，恢复在线 / 离线 / 玩家总数的语义色
- 深色模式下 `.server-status` 与 `.status-badge` 状态配色统一，状态文字对比度提升

## [1.6.3] - 2026-07-01

### ✨ 新增
- **PJAX 无刷新页面加载**：所有页面支持 PJAX 导航，点击链接无整页刷新，顶部进度条动画，浏览器前进/后退正常
- **共享布局模板**：提取 `layout.html` 统一管理顶栏、暗色模式、Toast 通知、PWA 注册，消除约 500 行重复代码

### 🎨 优化
- 图表功能改为在每个服务器行下方直接显示，不再全部堆在页面底部
- 6 个页面模板全部重构为继承 `layout.html`，结构更清晰

### 🔧 修复
- 修复 PJAX 导航后卡片间距消失（嵌套 `<main>` 导致 `gap` 失效）
- 修复公共主页 PJAX 刷新后样式错乱（重复 `<main class="container">` 嵌套）

## [1.6.2] - 2026-06-27

### ✨ 新增
- **历史告警时间范围查询**：新增开始日期和结束日期筛选，支持按时间段查询服务器掉线/恢复告警
- **历史告警统计卡片重构**：顶部统计改为与监控指标一致的 `stats-row` 样式，包含告警总数、掉线告警、恢复通知三张卡片

### 🎨 优化
- 麦块控制命令输出简化为「[COMMAND] ✅ 发送成功 / ❌ 发送失败」格式，与电源按钮风格一致
- 历史告警页面移除已读/未读状态概念，界面更简洁
- 全部 Python 文件通过 flake8 代码风格检查（max-line-length=120）

### 🔧 修复
- 修复历史告警分页跳转时筛选条件丢失问题（类型筛选 + 时间范围均保留）

## [1.6.0] - 2026-06-26

### ✨ 新增
- **后台角色管理弹窗**：设置用户角色改为弹窗操作，支持选择角色后确认，操作后刷新页面并显示顶部提示
- **邮件告警 Toggle 开关**：邮件告警配置和注册邮件通知改为滑动开关，点击自动保存
- **SMTP 密码明文显示**：管理后台 SMTP 密码字段持久化明文显示，不再星号隐藏
- **排序弹窗**：服务器列表新增「修改排序」按钮，弹窗内通过 ▲▼ 按钮调整顺序（替代拖拽）
- **服务器 ID 列**：仪表盘服务器列表新增独立 ID 列，显示在名称前面
- **服务器名称唯一性**：服务器名称全局唯一（同一 IP 可被多个用户绑定，但名称不能重复）
- **服务器 Host 验证**：Server Host 必须是有效的域名或 IP 地址
- **服务器名称中文限制**：名称至少 2 个中文字符，最多 8 个中文字符
- **名称长度按显示宽度计算**：1 个中文字符 = 2 宽度，1 个英文字符 = 1 宽度，范围 4-16 宽度

### 🎨 优化
- 所有页面顶栏用户名统一显示为「用户名 · 角色」格式
- 测试邮件按钮移至保存配置下方
- 排序保存后自动刷新页面，顶部居中横幅提示反馈
- 系统时间统一使用中国北京时间
- 删除服务器/分组使用主题一致的自定义确认弹窗，替代浏览器原生 confirm()
- 麦块控制命令反馈简化为「✅ 发送成功 / ❌ 发送失败」，去除 HTTP 状态码
- 顶部 flash 横幅改用纯 CSS keyframe 动画实现自动消失，避免动画冲突

### 🔧 修复
- 修复角色弹窗确认按钮无反应（`csrf_token` 字段名应为 `_csrf_token`）
- 修复旧版本数据库绑定麦块实例时报 `Failed to fetch`（缺少 `minekuai_instance_id` 列，`get_db()` 自动执行 schema 迁移）
- 修复拖拽排序始终不生效的问题（改为排序弹窗方案）
- 修复 toast 与 flash 横幅重复显示问题（AJAX 返回 JSON 不设 flash，表单提交用 flash）

## [1.5.0] - 2026-06-26

### ✨ 新增
- **统一输入框样式**：所有输入框（text/email/password/number/tel/url/search/date/time/select/textarea）使用统一的设计风格
- **自定义 Select 箭头**：下拉框使用 SVG 自定义箭头，替换原生丑陋样式
- **浏览器自动填充修复**：修复 Chrome 自动填充后的黄色背景问题
- **旧数据库自动兼容**：`get_db()` 自动执行 schema 迁移，确保旧版本数据库可以正常使用所有功能

### 🔧 修复
- 修复 `getCsrfToken()` 函数在 `dashboard.html` 中未定义的 JS 错误
- 修复 `get_db()` 在非请求上下文（初始化、CLI）下调用失败的问题
- 修复 flake8 F823/F541 错误及多个未使用变量警告

### 🎨 优化
- 移除开发/生产环境区分，统一使用 Waitress 生产级服务器
- 删除 `MCMONITOR_ENV` 环境变量
- 统一日志配置：仅输出到文件，Werkzeug 日志级别为 WARNING
- 删除自动打开浏览器功能（`MCMONITOR_NOBROWSER`）
- 完善 `.gitignore`，移除本地 IDE 配置目录 `.trae/`
- 所有输入框添加 hover/focus/disabled 状态
- number 输入框去除默认上下箭头
- 复选框/单选框使用主题色高亮
- 暗色模式下所有输入框样式完整支持

## [1.4.0] - 2026-06-25

### ✨ 新增
- **注册方式重构**：注册需填写用户名（3-32 字符）、邮箱、密码（8 位以上），用户名和邮箱均唯一
- **双模式登录**：支持用户名+密码 或 邮箱+密码两种方式登录
- **个人资料页重构**：左侧按钮菜单 + 右侧内容区布局，支持修改个人资料和配置告警邮箱
- **AJAX 保存反馈**：个人资料页保存按钮使用 AJAX 提交，带 Toast 通知和加载动画
- **全局按钮反馈**：所有页面的保存/提交按钮点击时显示加载状态，防止重复提交
- **全局 Toast 通知**：所有页面的 flash 消息自动转为右上角 Toast 通知
- **超级管理员机制**：有且仅有一个超级管理员，拥有完全权限，任何人无权创建第二个超级管理员

### 🔧 修复
- 修复首次运行检测方式：从检测"是否有任何用户"改为检测"是否有超级管理员"
- 移除所有对 `username == 'admin'` 的硬编码判断，改为基于 `role` 的判断
- 修复 admin/dashboard/alerts/metrics/index 页面 flash 消息被消费但未渲染的 bug

### 🎨 优化
- 下拉菜单「修改个人信息」统一改为「个人资料」，并移至下拉菜单第一项
- 管理后台角色选择下拉框移除超级管理员选项（超级管理员唯一，不可创建）

## [1.3.2] - 2026-06-25

### 🔧 修复
- 修复打包 EXE 进入修改个人资料页面报 500 错误（`session.is_admin` 属性访问改为字典访问）
- 修复旧数据库缺失 `email` / `email_alert_enabled` / `email_cooldown` 列导致 `OperationalError`
- 修复 `_run_migrations` 数据库迁移系统从未被调用，导致后续 schema 变更不生效

## [1.3.1] - 2026-06-25

### 🔧 修复
- 修复生产环境 HTTP 访问时 Session Cookie 丢失，导致登录始终 403（`SESSION_COOKIE_SECURE = False`）

## [1.3.0] - 2026-06-25

### ✨ 新增
- **命令行工具（CLI）**：新增 `monitor` 前缀指令，支持重置 admin 密码、创建用户、列出用户等后台管理操作
- **交互式命令行**：服务运行时可直接在控制台输入 `monitor` 命令进行管理，无需重启程序
- **WAL 自动清理**：服务启动时自动 checkpoint 上次遗留的 WAL 文件，直接叉掉窗口也不会残留脏数据

### 🎨 优化
- **首次启动信息**：admin 账号密码信息移到启动横幅下方统一展示，更醒目
- **热加载模式**：debug 模式下父进程（监控进程）不再重复打印启动信息，输出更清爽
- **WAL 配置**：设置 `wal_autocheckpoint = 1000`，运行中自动合并，避免 WAL 文件无限增长

## [1.2.0] - 2026-06-25

### ✨ 新增
- **Docker 部署支持**：新增 `Dockerfile` 和 `docker-compose.yml`，支持容器化部署
- **Linux 一键安装脚本**：`install.sh` / `update.sh` / `uninstall.sh`，自动检测环境并安装依赖（Docker 或 Python）
- **自动安装依赖**：一键脚本支持自动安装 Docker、Python3、git，支持 Debian / RHEL / Arch / Alpine 等主流发行版
- **systemd 自动配置**：Python 方式部署可选配置 systemd 服务，实现开机自启
- **邮件告警推送**：管理员可在后台配置 SMTP，用户在个人中心开启后，服务器上下线时自动收到邮件通知（带冷却机制，防骚扰）
- **邮件测试功能**：管理后台支持发送测试邮件验证 SMTP 配置

### 🔧 调整
- **简化环境变量**：移除 `MCMONITOR_BOOTSTRAP_ADMIN` 和 `MCMONITOR_BOOTSTRAP_USERNAME`，仅通过 `MCMONITOR_BOOTSTRAP_PASSWORD` 控制初始管理员创建（用户名固定为 `admin`）
- **Session 密钥**：生产环境未设置 `MCMONITOR_SECRET_KEY` 时自动生成，与开发环境行为一致
- **默认配置优化**：生产环境下 `MCMONITOR_NOBROWSER` 默认为 `1`（不自动打开浏览器）

### 计划中
- Telegram / 微信 / 钉钉告警推送
- WebSocket 实时状态推送
- 多语言（i18n）

## [1.1.3] - 2026-06-24

### ✨ 新增
- **用户下拉菜单**：顶栏用户名按钮支持 hover 下拉菜单，统一收纳管理服务器、修改个人信息、历史告警、注销等功能
- **个人信息页** (`/profile`)：支持修改用户名和修改密码，修改后强制重新登录
- **管理员专属菜单项**：下拉菜单中"管理后台"和"监控指标"仅管理员可见

### 🔒 安全
- 增强角色权限保护：普通管理员不能降级/删除级别不低于自己的用户
- 初始 admin 账号设为超级管理员 (`super_admin`)，不可被其他管理员降级或删除
- 注销路由支持 POST 方法（配合 CSRF token 更安全）

### 🎨 界面
- 简化登录后页面顶栏：移除冗余按钮，保留公共主页 + 用户下拉菜单
- 移除登录/注册页的深色模式切换按钮
- 修复下拉菜单 hover 间隙问题（鼠标移到菜单上不会闪烁消失）

### 🔧 调整
- 移除管理后台中"修改自己密码"功能（统一走个人信息页）
- 移除管理后台中"为用户添加服务器"功能

## [1.1.2] - 2026-06-24

### 🔒 安全
- 修复非生产环境下默认管理员账号创建问题
- 修复实例绑定 URL 路径不匹配（404 错误）
- 离线服务器延迟显示为 "—" 而非空值

### 🔧 修复
- 修复 flake8 W293 空白行尾随空格警告
- 修复 CI 测试任务配置

## [1.1.1] - 2026-06-23

### 🔧 修复
- 修复 CI 测试作业失败问题
- 调整 flake8 忽略规则与代码库保持一致

## [1.1.0] - 2026-06-21

### ✨ 新增
- 麦块联机 API Key 绑定功能
- 服务器分组管理
- 历史告警页面
- 首次启动自动创建临时管理员账号并打印随机密码

### 🔒 安全
- 多项安全审计漏洞修复
- CSRF 令牌完善
- 会话管理增强

## [1.0.0] - 2026-06-17

### ✨ 新增
- **多协议支持**：Java SLP、Bedrock (Raknet)、HTTP(S) 健康检查、通用 TCP
- **后台定时轮询**：APScheduler 默认 60s 采集一次
- **历史图表**：Chart.js 双 Y 轴折线图（在线人数 + 延迟）
- **掉线/恢复告警**：状态切换自动告警 + 历史告警页（`/alerts`）
- **服务器分组**：`server_groups` 表 + 分组管理 UI
- **搜索 + 状态筛选**：客户端即时过滤
- **CSRF 保护**：自定义实现，一次性 token
- **Rate Limiting**：令牌桶实现，按 IP + 类别限流
- **数据自动清理策略**：可配置 `status_logs` / `alerts` 保留天数
- **深色模式**：CSS 变量 + `localStorage` 持久化
- **PWA 支持**：`manifest.json` + Service Worker
- **数据库迁移系统**：`schema_versions` 表 + 自动迁移
- **自定义错误页**：404 / 403 / 500
- **管理后台**：用户/服务器管理、注册开关、维护模式
- **麦块联机 API 代理**

### 🔒 安全
- PBKDF2-HMAC-SHA256 密码哈希（20 万次迭代 + 随机盐）
- HttpOnly + SameSite=Lax Cookie
- 7 天会话有效期
- 登录/注册速率限制

### 📦 部署
- 一键启动脚本 `launch.bat`（自动下载便携 Python）
- PyInstaller 单文件打包 `build.bat`
- Linux systemd 服务示例
- Nginx + HTTPS 反向代理示例

### 📝 文档
- 重写 `README.md`（特性、部署、FAQ）
- 新增 `CONTRIBUTING.md`
- 新增 `CHANGELOG.md`

## [0.1.0] - 2025-XX-XX

### 初始版本
- 基础 Flask + SQLite 用户系统
- Minecraft SLP 协议实现
- 公共主页 + 我的管理
- 简单管理后台

[Unreleased]: https://github.com/forgetmelodyXL/mc-monitor/compare/v1.3.2...HEAD
[1.3.2]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.3.2
[1.3.1]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.3.1
[1.3.0]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.3.0
[1.2.0]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.2.0
[1.1.3]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.1.3
[1.1.2]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.1.2
[1.1.1]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.1.1
[1.1.0]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.1.0
[1.0.0]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v1.0.0
[0.1.0]: https://github.com/forgetmelodyXL/mc-monitor/releases/tag/v0.1.0
