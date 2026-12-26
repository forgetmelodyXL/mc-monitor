# mc-monitor UI 重设计 V1.7 + V1.8 独立回归验证报告

| 项目 | 内容 |
| --- | --- |
| 被测分支 | `origin/ui/v1.8-layout-dashboard`（`ff3f3fa`，叠在 `origin/ui/v1.7-css-tokens` `d0c8c35` 之上，均未合并 main） |
| 验证分支 | 本地 `qa/v1.8-ui-regression`（仅检出，未改动任何产品代码，工作区 `git status` 干净） |
| 基线版本 | main `087a940` |
| 运行时 | Python **3.12.14**（venv）、Flask 3.1.3、waitress 3.0.2、flake8 7.3.0 |
| 浏览器 | Google Chrome 157.0.8103.38（headless，CDP 直连），视口 1440×900 / 700×900 / 390×844 |
| 出站网络 | 可用（`cdn.jsdelivr.net` Chart.js 4.4.0 返回 200，轮询正常出网） |
| 应用启动 | `MCMONITOR_DEBUG=0 python main.py` → `0.0.0.0:5000`，`/health` = 200 |
| 测试数据 | 2 台服务器（TCP 在线 / Java 离线）、23 条 status_logs、6 条告警（跨 3 天，3 条未读）、1 个普通用户 |

结论速览：**自动化基线全绿；浏览器实测 50 项检查中 46 项通过、3 项不通过、1 项属既有问题不计入本次改动；发现 3 个缺陷（1 高 / 1 中 / 1 低），均为 V1.8 新引入，未改代码，交回开发修复。**

---

## 一、自动化基线（独立复跑 2 次，结果一致）

| 用例集 / 检查 | 命令 | 结果 | 证据 |
| --- | --- | --- | --- |
| 主用例 | `python -m unittest test_app.py -v` | **通过** 14/14，`Ran 14 tests … OK`（0.84s） | 两次复跑结果一致 |
| 旧库兼容 | `python -m unittest test_old_db_compat.py -v` | **通过** 7/7，`Ran 7 tests … OK`（2.03s）；含 v0/v1/v4→v8 迁移、迁移幂等、旧库缺列容错、旧库登录后访问仪表盘 | 两次复跑结果一致 |
| flake8（CI 同参数） | `flake8 app.py db.py main.py --count --max-line-length=120 --statistics --ignore=E127,E128,E241,E302,E401,E402,E501,F401,F811,F841,W292,W503` | **通过**，计数 `0`，退出码 0 | 与 `.github/workflows/ci.yml` 完全一致 |
| flake8（仓库 `.flake8` 全量） | `flake8 .` | **通过**，0 告警，退出码 0 | 覆盖 `cli.py`、`test_*.py` 等 CI 未跑的文件 |

> 提示：CI 只执行 `test_app.py`，`test_old_db_compat.py` 未被 CI 覆盖（本地通过，建议纳入 CI，见观察项 O5）。

---

## 二、浏览器实测逐项清单

图例：✅ 通过 / ❌ 不通过。截图见 `qa-artifacts/`。

### 2.1 登录 / 注册页（V1.8 修复项）

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 1 | 登录页渲染、标题正确 | ✅ | `登录 - MC 服务器监控`，无控制台错误/未捕获异常 |
| 2 | 登录页不再引用 `#darkModeToggle`（空引用修复） | ✅ | 页面内 `#darkModeToggle` 不存在，`pageerror` 为空；脚本改为只按本地偏好上色 |
| 3 | 登录页深色/浅色偏好生效 | ✅ | `localStorage=1` → `body.dark-mode`；`=0` → 移除（背景 `rgb(244,246,251)`） |
| 4 | 注册页渲染、无空引用/报错 | ✅ | 无 console error / pageerror；注册普通用户 `qa_normal` 成功并跳转登录 |

### 2.2 仪表盘布局与视图（V1.8 核心）

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 5 | 无服务器时为空状态卡片（不是空白区） | ✅ | `#serverEmptyState` 存在 |
| 6 | 有服务器时**默认卡片视图** | ✅ | `#serverList[data-view=cards]`，卡片 `display:grid`、表格容器 `display:none` |
| 7 | 「卡片/表格」切换生效 | ✅ | 切表格后 `data-view=table`，卡片隐藏、表格显示 |
| 8 | 视图偏好写入 localStorage 并记忆 | ✅ | `mcmonitor_server_view=table`，`reload` 后仍为 table |
| 9 | 表格 **6 列**且无重复 | ✅ | `['名称 / 地址','状态','玩家','延迟','分组','操作']`，行内 `<td>` 数 = 6；表头与单元格列左边界逐列比对偏差 0px |
| 10 | <720px 强制卡片（700px / 390px） | ✅ | 700px：`data-view=cards`、表格 `display:none`；390px 同 |
| 11 | 移动端无横向滚动 | ✅ | 700px：`scrollWidth=700 / clientWidth=700`；390px：`375/375` |
| 12 | 分组 chip 计数与列表一致（修复"写死"） | ✅ | `['全部2','未分组2']`，计数文案 `显示 2 / 2 台服务器` |
| 13 | 状态筛选 / 搜索 | ✅ | 在线 1 台、离线 1 台、搜索"离线" 1 台、清空恢复 2 台 |
| 14 | 前端状态轮询回填（在线/离线/延迟） | ✅ | 卡片与表格状态文案 `['在线','离线',…]` 与 `/api/status` 一致 |

### 2.3 右侧设置抽屉

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 15 | 设置按钮打开抽屉，四段配置齐备 | ✅ | `settingsAdd / settingsGroups / settingsApiKey / settingsSort` 均可见 |
| 16 | 抽屉内**添加服务器**可用 | ✅ | 「添加服务器」按钮打开抽屉并自动聚焦名称框，提交后 2 台服务器入列表（tcp/java） |
| 17 | 抽屉内**分组管理**可用（创建 / 改名） | ✅ | 创建 `生产服`；改名为 `生产服V2` 后回显一致 |
| 18 | 抽屉内**分组删除** | ❌ | 二次确认弹窗被抽屉遮罩挡住、无法点击 → **缺陷 D1** |
| 19 | 抽屉内 **API Key** 保存可用 | ✅ | 提交 `mklive_qatest123` 正常返回（无异常、有提示） |

### 2.4 图表 slide-over

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 20 | 打开后创建 Chart 实例 | ✅ | `Chart.getChart('serverChart')` 非空，sheet 标题为「服务器名 · 状态历史」 |
| 21 | 桌面宽度 480px | ✅ | `#chartOverlay .sheet` 宽度 = 480 |
| 22 | 移动端（390px）全屏 | ✅ | 宽度 = 390（满宽），见 `qa-artifacts/19-m390-chart-full.png` |
| 23 | 关闭即销毁 | ✅ | 关闭后 `Chart.getChart(...) == null`、`#chartOverlay` 隐藏、`body.has-sheet` 解除 |
| 24 | 主题切换后重建 | ✅ | 覆写 `Chart.prototype.destroy` 计数：切换主题后 `destroyCalls=1` 且实例对象被替换（新实例 ≠ 旧实例） |
| 25 | 图表 sheet 无控制台错误（浅/深色） | ✅ | console/pageerror 均为空 |

### 2.5 顶栏告警铃铛（V1.8 修复项）

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 26 | 角标 = `/api/alerts/count` | ✅ | 角标 `3`、`hidden=false`，接口返回 `count=3` |
| 27 | 打开未读列表 | ✅ | 下拉展开、列表 3 条、`aria-expanded=true` |
| 28 | 「全部忽略」可用 | ✅ | 角标隐藏、列表清空、`alertsCount=0`、接口 `count=0` |
| 29 | 30s 轮询常态运行 | ✅ | 65s 观察窗内请求 2 次，间隔 30.0s；PJAX 后仍继续 |

### 2.6 历史告警页

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 30 | 按天分组 + 今天/昨天标注 | ✅ | `['今天 · 2026-12-26','昨天 · 2026-12-25','2026-12-24']`，6 条告警 |
| 31 | 掉线/恢复色条与徽标区分 | ✅ | `.is-bad=3 / .is-ok=3` |
| 32 | 分段筛选（全部/掉线/恢复） | ✅ | 掉线 → `type=offline`，仅 3 条掉线、0 条恢复 |
| 33 | 快捷时间范围（今天/7 天/30 天） | ✅ | 7 天 → `start=2026-12-20&end=2026-12-26`；今天 → 起止同日；均保留 `type` 条件 |
| 34 | 自定义日期范围 | ✅ | `type=all&start_date=2026-12-24&end_date=2026-12-24` → 2 条、1 个日期抬头 |

### 2.7 管理后台

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 35 | 5 个 Tab 名称/切换 | ✅ | 概览 / 用户 / 服务器 / 邮件与通知 / 数据与维护；逐一点击后仅对应面板可见、`is-active` 与 `aria-selected` 同步 |
| 36 | 服务器表端口列去重（7 列 → 6 列） | ✅ | `['ID','服务器（名称 / 主机 / 端口）','所属用户','公开','创建时间','操作']`，无独立"端口"列；端口以内联 `input[name=port]` 编辑 |
| 37 | 设置角色弹窗可用 | ✅ | 二次 PJAX 进入后仍可打开、改角色成功（`qa_normal` → 协管员） |
| 38 | 二次 PJAX 进入后台**不得报错** | ❌ | 抛出未捕获异常 `Identifier 'roleModalUserId' has already been declared` → **缺陷 D2** |
| 39 | Tab 栏无多余滚动条 | ❌ | 桌面右侧多出竖向滚动条槽、移动端 Tab 条内出现横向滚动条 → **缺陷 D3** |

### 2.8 PJAX 与深色模式

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 40 | PJAX 跳转不整页刷新 | ✅ | `window.__marker` 跨导航存活；URL 变为 `/alerts` |
| 41 | 顶栏片段同步（DOM 被替换） | ✅ | 旧 `.topbar-inner` 上的自定义属性失效 → 节点已替换 |
| 42 | 导航高亮唯一且正确（前进/后退） | ✅ | 服务器 → 告警 → 后退 → 服务器 → 前进 → 告警，每次 `.is-active` 仅 1 个，`aria-current` 同步 |
| 43 | 无重复事件绑定 | ✅ | 后退回仪表盘后单击「刷新」仅触发 **1 次** `/api/status` |
| 44 | 离开仪表盘后定时器销毁 | ✅ | 在告警页观察 33s，`/api/status` 请求数 = 0 |
| 45 | 深色模式跨 PJAX / 跨页面 / 刷新保持 | ✅ | 切换后背景 `rgb(26,26,46)`；PJAX 到告警、指标、回仪表盘均保持；硬刷新仍深色；切回浅色写 `0` |
| 46 | 深色下主题令牌生效（V1.7 变量重赋值） | ✅ | 浅色 `rgb(244,246,251)` ↔ 深色 `rgb(26,26,46)`，卡片/文字/图表网格色同步 |

### 2.9 Service Worker（PWA）

| # | 验证项 | 结果 | 证据 |
| --- | --- | --- | --- |
| 47 | 缓存名为 `mcmonitor-1.8.0` | ✅ | `caches.keys() = ['mcmonitor-1.8.0']` |
| 48 | 预缓存仅 `/static/` 的 5 个资产 | ✅ | `style.css / ui.js / dashboard.js / pjax.js / manifest.json`，不再缓存页面 |
| 49 | activate 清理旧版本缓存 | ✅ | 注入 `mcmonitor-1.7.0` 后重新注册 → 仅剩 `mcmonitor-1.8.0` |
| 50 | SW 是否真正接管页面 | ⚠️ | scope 被限定为 `/static/`，`serviceWorker.ready` 不 resolve、`controller=false`（与 main 一致，**既有问题 O2，非本次回归**） |

### 2.10 回归面（其余页面）

| 页面 | 布局/横向滚动 | 控制台/资源 | 结果 |
| --- | --- | --- | --- |
| 总览 `/` | `scrollWidth=1440=clientWidth`，顶栏内缩 130~1310 | 无 error、无 4xx/5xx | ✅ |
| 服务器 `/dashboard` | `scrollWidth=1440=clientWidth` | 无 error、无 4xx/5xx | ✅ |
| 指标 `/metrics` | 无溢出 | 无 error、无 4xx/5xx | ✅ |
| 个人资料 `/profile` | 无溢出 | 无 error、无 4xx/5xx | ✅ |
| 告警 `/alerts` | 无溢出 | 无 error、无 4xx/5xx | ✅ |
| 后台 `/admin` | 无溢出 | 无 error、无 4xx/5xx | ✅ |
| 390px 下 总览/告警/后台/个人资料/指标 | 均 `scrollWidth == clientWidth` | — | ✅ |

截图证据：[浅色仪表盘](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/01-dashboard-cards-light.png) · [表格视图](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/02-dashboard-table-light.png) · [设置抽屉](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/03-settings-drawer-light.png) · [图表抽屉](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/04-chart-sheet-light.png) · [铃铛下拉](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/05-bell-dropdown-light.png) · [告警时间线](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/06-alerts-timeline-light.png) · [后台服务器 Tab](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/08-admin-servers-light.png) · [深色仪表盘](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/12-dashboard-cards-dark.png) · [深色告警](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/14-alerts-dark.png) · [390px 仪表盘](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/16-m390-dashboard.png) · [390px 图表全屏](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/19-m390-chart-full.png) · [390px 后台](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/18-m390-admin.png)

---

## 三、缺陷列表

### D1【高】设置抽屉内的「删除分组」二次确认被抽屉遮罩遮挡，无法完成删除

- **复现步骤**
  1. 登录后进入 `/dashboard`，点击工具栏「设置」打开右侧抽屉；
  2. 在「服务器分组」区点击某个分组的垃圾桶按钮；
  3. 观察：站内确认框出现但整体压在抽屉遮罩下方、发灰；点击「确认删除」无任何反应（原生以外的点击被遮罩吞掉）。
- **期望**：确认框浮在抽屉之上（可点「确认删除」/「取消」），删除后列表刷新。
- **实际**：`#confirmOverlay` 已渲染（`hidden` 已移除），但 `z-index: 1000`（`--z-overlay`）低于 `.sheet-overlay` 的 `1100`；`document.elementFromPoint(确认按钮中心)` 返回 `settingsOverlay`，按钮不可点击。用 JS 强制 `confirmOkBtn.click()` 后分组确实被删除 → 仅层级问题，业务逻辑正常。
- **根因**：[style.css L2442](file:///workspace/mc-monitor-7sqezi2u/static/style.css#L2442) `.sheet-overlay { z-index: 1100 }` 高于 [style.css L1320](file:///workspace/mc-monitor-7sqezi2u/static/style.css#L1320) `.modal-overlay { z-index: var(--z-overlay) }`（[L189](file:///workspace/mc-monitor-7sqezi2u/static/style.css#L189) `--z-overlay: 1000`）。V1.8 新增抽屉时未同步调整确认框层级。
- **影响范围**：抽屉内所有 `data-confirm` 表单，当前为「删除分组」——该功能完全不可用（对照实验：抽屉关闭时删除服务器的确认框可正常点击，`elementFromPoint` 命中 `confirmOkBtn`）。
- **证据**：[defect-confirm-behind-sheet.png](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/defect-confirm-behind-sheet.png)（确认框被遮罩压暗、按钮位于遮罩之下）
- **建议修复方向**：抽屉打开时把确认框挂到更高层级（如 `#confirmOverlay { z-index: 1300 }` 或置于 `body` 末尾并提升层级），不改动业务逻辑。

### D2【中】管理后台第二次经 PJAX 进入时抛未捕获异常（全局 `let` 重复声明）

- **复现步骤**
  1. 登录后 `/dashboard` → 点击导航「后台」（PJAX 加载，正常）；
  2. 点击「服务器」回到仪表盘，再点「后台」二次进入；
  3. 打开 DevTools Console / 监听 `pageerror`。
- **期望**：二次进入无异常，页面脚本照常初始化。
- **实际**：抛出 `Failed to execute 'replaceChild' on 'Node': Identifier 'roleModalUserId' has already been declared`。当前功能仍在（首次执行定义的 `openRoleModal/closeRoleModal/submitRoleChange/saveEmailToggle` 仍挂在全局，闭包绑定复用），设置角色弹窗与邮件开关实测可用；但该脚本块在二次进入后整体不执行，属潜在失效点，且直接违反"控制台无报错"验收项。
- **根因**：[admin.html L395](file:///workspace/mc-monitor-7sqezi2u/templates/admin.html#L395) 顶层 `let roleModalUserId = null;` 位于全局作用域；[pjax.js L77-L86](file:///workspace/mc-monitor-7sqezi2u/static/pjax.js#L77-L86) `executeScripts()` 会重建并再次执行容器内 `<script>`，全局 `let` 不允许重复声明 → 语法错误。同类页面中 `dashboard.js` 用 `window.__mcDashboardBound` 守卫、`alerts.html` 用 IIFE，均未触发。
- **影响范围**：`/admin` 页面（PJAX 二次及以后进入）；其他页面不受影响。
- **证据**：`pageerror = ["Failed to execute 'replaceChild' on 'Node': Identifier 'roleModalUserId' has already been declared"]`
- **建议修复方向**：把 `roleModalUserId` 及其函数包进 IIFE 仅暴露必要函数，或改用 `var`/`window.roleModalUserId`，或在脚本开头加幂等守卫。

### D3【低】后台 Tab 栏出现多余滚动条（桌面竖向 / 移动端横向），视觉瑕疵

- **复现步骤**：`/admin` 打开观察 Tab 栏右端；390px 视口再看一次。
- **期望**：Tab 栏干净，仅底部 1px 分隔线。
- **实际**：桌面 1440px 时 Tab 栏右端出现一条竖向滚动条槽（带上下箭头，宽约 15px）；390px 时 Tab 条内部出现横向滚动条，占用约 12px 高度并挤压 Tab 文字。测量：`.tabs` `scrollHeight=42 / clientHeight=41`（1px 竖向溢出）、`clientWidth=1125 / offsetWidth=1140`（滚动条占 15px）。
- **根因**：[style.css L2724-L2733](file:///workspace/mc-monitor-7sqezi2u/static/style.css#L2724-L2733) `.tabs { overflow-x: auto }` + `.tab-btn { margin-bottom: -1px }`：`overflow-x: auto` 使 `overflow-y` 计算为 `auto`，而负外边距造成 1px 竖向溢出，于是浏览器渲染竖向滚动条；该滚动条又压缩宽度，移动端进一步触发横向滚动条。V1.8 新增 Tab 组件时引入（main / v1.7 无 `.tabs` 规则）。
- **影响范围**：后台 5 个 Tab 的容器外观；不影响 Tab 切换功能。
- **证据**：[tabs-el.png](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/tabs-el.png)（Tab 栏右端滚动条）、[18-m390-admin.png](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/18-m390-admin.png)（390px 横向滚动条占位）
- **建议修复方向**：`.tabs` 改为 `overflow-x: auto; overflow-y: hidden;`（或 `scrollbar-width: thin` / `padding-bottom: 1px` 抵消负边距）。

---

## 四、观察项与建议（非缺陷，未计入不通过）

| 编号 | 内容 | 级别 | 说明 |
| --- | --- | --- | --- |
| O1 | 抽屉 / 图表 sheet 打开时顶栏主题按钮被全屏遮罩覆盖，鼠标不可点 | 观察 | `elementFromPoint` 命中遮罩；Playwright 实点击 30s 超时。属模态预期行为，但意味着"图表随主题切换重建"实际只能由外部事件触发（本次以 DOM 事件走同一 `theme:change` 路径验证通过）。若希望用户可边看图边切主题，需在 sheet 头部提供主题开关或提高顶栏层级 |
| O2 | Service Worker 注册路径 `/static/sw.js` 使 scope 限定为 `/static/` | 既有（main 同） | `serviceWorker.ready` 永不 resolve、`controller=false`，运行期 fetch 缓存与"离线打开页面"实际不生效，仅 install 预缓存 + activate 清旧缓存起作用。任务要求的两点（缓存名 `mcmonitor-1.8.0`、激活清旧缓存）均通过。若要真 PWA 离线，需以根路径注册（如 `/sw.js` 路由 + `Service-Worker-Allowed: /`） |
| O3 | `APP_VERSION` 仍为 `1.6.3`，顶栏徽标显示 `v1.6.3` | 低（发布流程） | [app.py L514](file:///workspace/mc-monitor-7sqezi2u/app.py#L514) 未随 CHANGELOG 的 1.8.0 与 SW 缓存名 `mcmonitor-1.8.0` 同步 bump |
| O4 | 后台页的 `data-confirm` 走原生 `window.confirm` | 低（一致性） | 后台模板未包含 `#confirmOverlay`，ui.js 回退到原生弹窗（实测弹出"确定删除该服务器？"）。与仪表盘的站内样式不统一，建议把确认框抽到布局层全站复用 |
| O5 | CI 仅执行 `test_app.py` | 建议 | `test_old_db_compat.py`（旧库迁移，高风险面）本地通过但未进 CI，建议加入 workflow |
| O6 | [style.css L1184](file:///workspace/mc-monitor-7sqezi2u/static/style.css#L1184) `.server-table thead th:first-child { width:30px; text-align:center }` 为旧 9 列表格遗留 | 提示 | 被 [L2373](file:///workspace/mc-monitor-7sqezi2u/static/style.css#L2373) 同名规则覆盖，实测列宽/对齐正常（列边界偏差 0px），属死代码 |

---

## 五、结论

1. **可回归性合格**：Python 3.12 下单元测试 14/14、旧库兼容 7/7、flake8 0 告警，独立复跑两次结果一致；V1.7 的令牌化改造未破坏任何后端或模板渲染路径。
2. **V1.8 主体达成度高**：登录/注册页空引用修复、卡片默认视图与 6 列表格、localStorage 记忆、<720px 强制卡片且无横向滚动、设置抽屉（添加服务器/分组创建改名/API Key）、图表 480px sheet（移动端全屏、关闭销毁、主题重建）、铃铛 `/api/alerts/count` 轮询与"全部忽略"、告警时间线按天分组与筛选/快捷范围、后台 5 Tab 与端口列去重、PJAX 顶栏与高亮同步（无重复绑定、无定时器泄漏）、深色模式跨页与 PJAX 保持、SW 缓存名与旧缓存清理——**逐项通过**；总览/服务器/指标/个人资料/告警/后台在 1440px 与 390px 均无布局破损、无控制台报错、无 4xx/5xx 资源。
3. **不可判定为通过 3 项，均有明确证据并已定位根因**：D1（高，抽屉内删除分组的确认框被遮罩挡住，功能不可用）、D2（中，后台二次 PJAX 重复声明异常，控制台报错）、D3（低，后台 Tab 栏多余滚动条）。
4. **放行建议**：**有条件通过** —— D1 属功能阻断，建议修复后再合并 main；D2、D3 可在同一修复批次内一并处理（改法均为一两行 CSS / 脚本作用域调整，不改业务逻辑）。修复完成后再执行本报告的 18/38/39 与自动化基线复验即可闭环。

> 本次验证全程未修改产品代码；本地验证分支 `qa/v1.8-ui-regression`（基于 `origin/ui/v1.8-layout-dashboard`）工作区干净，`qa-artifacts/` 仅存放截图证据。

---

## 六、修复复验（修复提交 `65e34a6`）

| 项目 | 内容 |
| --- | --- |
| 复验对象 | `65e34a6 fix(ui): 修复 V1.8 回归：抽屉内确认层级、admin PJAX 重复声明、Tab 栏溢出`（`ff3f3fa..65e34a6`） |
| 复验分支 | 本地 `qa/v1.8-reverify`（= `65e34a6`，未改动产品代码） |
| 变更范围 | `static/style.css`（层级令牌化 + `.tabs` 溢出处理）、`static/ui.js`（取消确认撤加载态）、`templates/admin.html`（脚本包 IIFE）、`CHANGELOG.md` |
| 环境 | 同前：Python 3.12.14 / Flask 3.1.3 / waitress / Chrome 157 headless，1440×900 与 390×844 |
| 自动化基线复跑 | `test_app.py` **14/14 OK**、`test_old_db_compat.py` **7/7 OK**、flake8（CI 参数）**0 告警** |

### 6.1 三个缺陷逐条复验

| 缺陷 | 复验项 | 结果 | 证据 |
| --- | --- | --- | --- |
| **D1** | 抽屉内确认框层级 | ✅ | `#confirmOverlay` 计算 `z-index=1300`，`.sheet-overlay` = 1100，令牌 `--z-modal:1300 > --z-sheet:1100` |
| **D1** | 确认按钮命中测试 | ✅ | `elementFromPoint(确认按钮中心) === #confirmOkBtn`（修复前为 `settingsOverlay`） |
| **D1** | **抽屉内真实鼠标点击「确认删除」** | ✅ | 点击后页面正常提交，分组「复验组A」从抽屉列表消失（`groupRows=0`），无异常 |
| **D1** | 取消路径不残留加载态（附带修复） | ✅ | 点击删除 → 确认框 → 点「取消」：按钮 `btn-saving` 由 `true` 变为 `false`，可再次点击并重新弹出确认框 |
| **D2** | 二次 PJAX 进入 `/admin` | ✅ | `pageerror` 为空（修复前为 `Identifier 'roleModalUserId' has already been declared`） |
| **D2** | 三次 PJAX 进入 | ✅ | `pageerror` 仍为空 |
| **D2** | 脚本作用域 | ✅ | `window.openRoleModal / closeRoleModal / submitRoleChange / saveEmailToggle` 均为 function；`window.roleModalUserId` 为 `undefined`（无全局泄漏） |
| **D2** | 功能可用性 | ✅ | 二次进入后「设置角色」弹窗可开，改角色提交成功并回显（普通用户） |
| **D3** | 1440px Tab 栏 | ✅ | `scrollHeight=42 = clientHeight=42`、`offsetWidth=1140 = clientWidth=1140`、`overflow-y:hidden`、`scrollbar-width:none`（修复前 42/41、1140/1125，右侧有竖向滚动条槽） |
| **D3** | 底部分隔线视觉 | ✅ | `border-bottom:0px`，改为 `box-shadow: inset 0 -1px 0 #e6e8f3`，分隔线连续、active 下划线贴合 |
| **D3** | 390px Tab 栏 | ✅ | `scrollHeight=42 = clientHeight=42`、`offsetWidth=335 = clientWidth=335`，同时 `scrollWidth=386 > 335`（横向仍可滑动），无滚动条占位 |

证据：[抽屉内确认框浮于遮罩之上](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-d1-confirm-over-sheet.png) · [1440px Tab 栏](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-tabs-1440.png) · [390px Tab 栏](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-tabs-390.png) · [后台三次 PJAX 进入](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-d2-admin-3rd.png)

### 6.2 相关面抽测（确认未引入新问题）

| 抽测项 | 结果 | 证据 |
| --- | --- | --- |
| PJAX 前进/后退：URL、导航高亮唯一同步 | ✅ | 服务器→告警→后退→服务器→前进→告警，每次 `.is-active` 仅 1 个 |
| PJAX 未整页刷新 / 无重复绑定 | ✅ | 运行态标记存活；后退后单击「刷新」仅 1 次 `/api/status` |
| 告警铃铛下拉层级与可点击 | ✅ | 下拉展开，`elementFromPoint` 命中 `#alertsDropdown` 内部元素（`z-index=1000`，仍在内容之上） |
| 编辑服务器弹窗 | ✅ | 可见、`z-index=1300`、点击命中原生输入框 `#editName` |
| 在线玩家弹窗 | ✅ | 可见、`z-index=1300` |
| 抽屉内「修改排序」 | ✅ | 抽屉自动关闭、排序弹窗可见可点（`z-index=1300`，命中 `#sortSaveBtn`） |
| 图表 sheet 与主题重建 | ✅ | 深色下正常创建 Chart；图表打开时切换主题 → 主题翻转且 `destroy` 计数 1、实例被替换；关闭后 `has-sheet` 解除 |
| 深色模式下确认框 | ✅ | `z-index=1300`、可点击、弹窗背景取深色令牌 `rgb(22,33,62)`（`--c-surface:#16213e`），非浅色 255 |
| 深色持久化 | ✅ | 整页刷新后仍深色；切回浅色写 `localStorage=0` |
| 全流程控制台 | ✅ | `console error = 0`、`pageerror = 0`、无 4xx/5xx 资源 |

证据：[深色下确认框](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-confirm-dark.png) · [铃铛下拉](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-bell-dropdown.png) · [编辑弹窗](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-edit-modal.png) · [图表切换主题后](computer:///workspace/mc-monitor-7sqezi2u/qa-artifacts/rv-chart-light-after-toggle.png)

### 6.3 复验结论

1. **D1（高）已修复**：层级令牌化后模态弹窗（1300）严格高于右侧抽屉（1100），抽屉内"删除分组"可真实点击完成；附带修复的"取消后按钮停在加载态"同样验证通过。
2. **D2（中）已修复**：admin 脚本包 IIFE 后，二次/三次 PJAX 进入均无异常，行内事件函数通过 `window` 显式暴露，且不再泄漏 `roleModalUserId` 全局变量；设置角色、邮件开关功能正常。
3. **D3（低）已修复**：`.tabs` 用 inset 阴影替代 border、`overflow-y:hidden` 且隐藏滚动条，1440px 与 390px 两档均无多余滚动条，横向滑动能力与分隔线视觉保持不变。
4. **未发现新问题**：PJAX 导航、铃铛下拉、编辑/玩家/排序弹窗层级、深色模式与图表重建、控制台与资源加载均正常；自动化基线（14+7 用例、flake8）继续全绿。
5. **放行建议**：**通过，可合并 main**。上一轮的观察项 O1（抽屉/图表打开时顶栏主题按钮被遮罩覆盖）、O2（SW scope 限 `/static/`，既有）、O3（`APP_VERSION` 仍 `1.6.3`，本次修复未 bump）、O4（后台确认走原生 confirm）、O5（CI 未跑旧库兼容）、O6（旧表格 `th:first-child` 死代码）均**仍然存在**，不阻塞本次合并，建议排入后续版本。

> 复验全程未修改产品代码：工作区仅新增 `QA-v1.8-回归报告.md` 与 `qa-artifacts/`（截图证据），`git status` 中无对 `app.py / db.py / static / templates` 的改动。
