/**
 * dashboard.js —— 仪表盘页面逻辑
 * 由 pjax:load 驱动初始化，天然幂等：每次进入仪表盘重建，离开时销毁定时器与图表实例。
 */
(function () {
    'use strict';

    if (window.__mcDashboardBound) return;
    window.__mcDashboardBound = true;

    var VIEW_KEY = 'mcmonitor_server_view';
    var CHART_CDN = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';

    var state = {
        root: null,
        view: 'cards',
        filter: 'all',
        group: 'all',
        search: '',
        refreshTimer: null,
        chart: null,
        chartServerId: null,
        chartData: null,
        abort: null
    };

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $all(sel, root) {
        return Array.prototype.slice.call((root || document).querySelectorAll(sel));
    }

    function escapeHtml(str) {
        var div = document.createElement('div');
        div.textContent = str == null ? '' : String(str);
        return div.innerHTML;
    }

    function csrfToken() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.getAttribute('content') : '';
    }

    // ============================================================
    // 生命周期
    // ============================================================
    function teardown() {
        if (state.refreshTimer) {
            clearInterval(state.refreshTimer);
            state.refreshTimer = null;
        }
        destroyChart();
        closeSheet('settings');
        closeChart();
        closeAllModals();
        if (state.abort) {
            state.abort.abort();
            state.abort = null;
        }
        state.root = null;
    }

    function initDashboard() {
        teardown();
        var root = document.getElementById('dashboardRoot');
        if (!root) return;

        state.root = root;
        state.abort = new AbortController();
        var signal = state.abort.signal;

        bindDashboardEvents(root, signal);
        restoreView();
        setupAutoRefresh();
        flushPendingFlash();
        applyFilter();
        refresh(false);
    }

    function flushPendingFlash() {
        try {
            var msg = sessionStorage.getItem('_flash_msg');
            if (!msg) return;
            var type = sessionStorage.getItem('_flash_type') || 'success';
            sessionStorage.removeItem('_flash_msg');
            sessionStorage.removeItem('_flash_type');
            showToast(msg, type);
        } catch (e) { /* ignore */ }
    }

    // ============================================================
    // 事件绑定（每次初始化重建，signal 负责销毁）
    // ============================================================
    function bindDashboardEvents(root, signal) {
        root.addEventListener('click', function (e) {
            var t = e.target;

            if (t.closest('#refreshBtn')) { refresh(true); return; }
            if (t.closest('#settingsBtn') || t.closest('[data-open-settings]')) {
                var target = t.closest('[data-open-settings]');
                openSettings(target ? target.getAttribute('data-open-settings') : '');
                return;
            }
            if (t.closest('[data-close-sheet="settings"]')) { closeSheet('settings'); return; }
            if (t.closest('[data-close-sheet="chart"]')) { closeChart(); return; }

            var viewBtn = t.closest('.view-toggle [data-view]');
            if (viewBtn) { setView(viewBtn.getAttribute('data-view'), true); return; }

            var filterBtn = t.closest('[data-filter]');
            if (filterBtn) {
                state.filter = filterBtn.getAttribute('data-filter');
                $all('[data-filter]', root).forEach(function (b) {
                    b.classList.toggle('is-active', b === filterBtn);
                });
                applyFilter();
                return;
            }

            var chip = t.closest('.chip[data-group]');
            if (chip) {
                state.group = chip.getAttribute('data-group');
                $all('.chip[data-group]', root).forEach(function (c) {
                    c.classList.toggle('is-active', c === chip);
                });
                applyFilter();
                return;
            }

            var menuBtn = t.closest('.btn-row-menu');
            if (menuBtn) {
                var menu = menuBtn.parentElement.querySelector('.row-menu');
                var wasOpen = menu && !menu.classList.contains('hidden');
                closeRowMenus();
                if (menu && !wasOpen) {
                    menu.classList.remove('hidden');
                    positionRowMenu(menu, menuBtn);
                    menuBtn.setAttribute('aria-expanded', 'true');
                }
                return;
            }

            var chartBtn = t.closest('.btn-show-chart');
            if (chartBtn) { closeRowMenus(); openChart(chartBtn.getAttribute('data-server-id')); return; }

            var editBtn = t.closest('.btn-edit-server');
            if (editBtn) { closeRowMenus(); openEdit(editBtn.getAttribute('data-server-id')); return; }

            var playersBtn = t.closest('.btn-show-players');
            if (playersBtn) { closeRowMenus(); openPlayers(playersBtn.getAttribute('data-server-id')); return; }

            var mkBtn = t.closest('.btn-minekuai-open');
            if (mkBtn) { closeRowMenus(); openMinekuai(mkBtn.getAttribute('data-server-id')); return; }

            if (t.closest('#sortBtn')) { closeSheet('settings'); openSort(); return; }
            if (t.closest('[data-sort-close]')) { closeSort(); return; }
            if (t.closest('#sortSaveBtn')) { submitSort(); return; }

            var moveBtn = t.closest('.sort-arrow');
            if (moveBtn) { moveSortItem(moveBtn); return; }

            if (t.closest('#playersModalClose') || t.closest('#playersCancelBtn')) { closeModal('playersModal'); return; }
            if (t.closest('#editModalClose') || t.closest('#editCancelBtn')) { closeModal('editModal'); return; }
            if (t.closest('#minekuaiModalClose') || t.closest('#mkCancelBtn')) { closeModal('minekuaiModal'); return; }

            var powerBtn = t.closest('.btn-minekuai-power, #mkResources');
            if (powerBtn) { runMinekuaiPower(powerBtn); return; }

            var overlay = t.classList && t.classList.contains('sheet-overlay') ? t : null;
            if (overlay) {
                if (overlay.id === 'settingsOverlay') closeSheet('settings');
                if (overlay.id === 'chartOverlay') closeChart();
                return;
            }

            var modalOverlay = t.classList && t.classList.contains('modal-overlay') ? t : null;
            if (modalOverlay) closeModal(modalOverlay.id);

            if (!t.closest('.menu-wrap')) closeRowMenus();
        }, { signal: signal });

        root.addEventListener('input', function (e) {
            if (e.target && e.target.id === 'serverSearch') {
                state.search = e.target.value.trim();
                applyFilter();
            }
        }, { signal: signal });

        var autoEl = $('#autoRefresh', root);
        if (autoEl) {
            autoEl.addEventListener('change', setupAutoRefresh, { signal: signal });
        }

        root.addEventListener('submit', function (e) {
            var form = e.target;
            if (form.classList.contains('public-toggle-form')) {
                e.preventDefault();
                togglePublic(form);
                return;
            }
            if (form.id === 'showPlayersToggleForm') {
                e.preventDefault();
                submitShowPlayersToggle(form);
                return;
            }
            if (form.id === 'mkBindForm') {
                e.preventDefault();
                submitMinekuaiBind();
                return;
            }
            if (form.id === 'mkCmdForm') {
                e.preventDefault();
                submitMinekuaiCommand(form);
            }
        }, { signal: signal });

        var saveBtn = $('#editSaveBtn', root);
        if (saveBtn) {
            saveBtn.addEventListener('click', function () {
                var form = document.getElementById('editForm');
                if (form) form.submit();
            }, { signal: signal });
        }

        var mq = window.matchMedia('(max-width: 719px)');
        var onMq = function () { applyView(); };
        if (mq.addEventListener) mq.addEventListener('change', onMq, { signal: signal });

        window.addEventListener('scroll', closeRowMenus, { passive: true, signal: signal });
        window.addEventListener('resize', closeRowMenus, { signal: signal });

        document.addEventListener('ui:escape', function () {
            closeRowMenus();
            closeSheet('settings');
            closeChart();
            closeAllModals();
            closeSort();
        }, { signal: signal });
    }

    function closeRowMenus() {
        $all('.row-menu').forEach(function (m) { m.classList.add('hidden'); });
        $all('.btn-row-menu').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    }

    // 表格容器有横向滚动，行内菜单用 fixed 定位避免被裁切
    function positionRowMenu(menu, btn) {
        var rect = btn.getBoundingClientRect();
        menu.style.top = '0px';
        menu.style.left = '0px';
        var w = menu.offsetWidth;
        var h = menu.offsetHeight;
        var left = Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8));
        var top = rect.bottom + 6;
        if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 6);
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';
    }

    // ============================================================
    // 视图切换
    // ============================================================
    function isNarrow() {
        return window.matchMedia('(max-width: 719px)').matches;
    }

    function restoreView() {
        try {
            var saved = localStorage.getItem(VIEW_KEY);
            if (saved === 'cards' || saved === 'table') state.view = saved;
        } catch (e) { /* ignore */ }
        applyView();
    }

    function setView(view, persist) {
        if (view !== 'cards' && view !== 'table') return;
        state.view = view;
        if (persist) {
            try { localStorage.setItem(VIEW_KEY, view); } catch (e) { /* ignore */ }
        }
        applyView();
    }

    function applyView() {
        var list = document.getElementById('serverList');
        if (!list) return;
        list.setAttribute('data-view', isNarrow() ? 'cards' : state.view);
        $all('.view-toggle [data-view]').forEach(function (b) {
            b.classList.toggle('is-active', b.getAttribute('data-view') === list.getAttribute('data-view'));
        });
    }

    // ============================================================
    // 搜索 / 筛选
    // ============================================================
    function applyFilter() {
        var items = $all('.server-item');
        var visibleIds = {};
        var q = state.search.toLowerCase();

        items.forEach(function (item) {
            var ok = state.filter === 'all' || item.dataset.status === state.filter;

            if (ok && state.group !== 'all') {
                var gid = item.dataset.groupId || '';
                if (state.group === 'none') ok = (gid === '');
                else ok = (gid === state.group);
            }

            if (ok && q) {
                var nameEl = item.querySelector('.server-name-cell');
                var addrEl = item.querySelector('.server-addr-cell');
                var name = nameEl ? nameEl.textContent.toLowerCase() : '';
                var addr = addrEl ? addrEl.textContent.toLowerCase() : '';
                ok = name.indexOf(q) !== -1 || addr.indexOf(q) !== -1;
            }

            item.classList.toggle('is-hidden', !ok);
            if (ok) visibleIds[item.dataset.serverId] = true;
        });

        var total = $all('.server-card-item').length;
        var visible = Object.keys(visibleIds).length;
        var label = document.getElementById('serverCountLabel');
        if (label) label.textContent = '显示 ' + visible + ' / ' + total + ' 台服务器';
    }

    // ============================================================
    // 状态刷新
    // ============================================================
    function fmtTime(d) {
        return d.toLocaleString('zh-CN', { hour12: false });
    }

    function setStatus(item, online) {
        var statusEl = item.querySelector('.server-status');
        if (statusEl) {
            statusEl.className = 'server-status ' + (online ? 'status-online' : 'status-offline');
            statusEl.textContent = online ? '在线' : '离线';
        }
        item.dataset.status = online ? 'online' : 'offline';
    }

    function setPublicUI(item, isPublic) {
        item.dataset.isPublic = isPublic ? '1' : '0';
        var btn = item.querySelector('.btn-public-toggle');
        if (!btn) return;
        var use = btn.querySelector('use');
        if (use) use.setAttribute('href', isPublic ? '#i-lock' : '#i-unlock');
        var label = btn.querySelector('.btn-label');
        if (label) label.textContent = isPublic ? '设为私有' : '设为公开';
    }

    function updateItems(data) {
        var byId = {};
        (data.servers || []).forEach(function (s) { byId[s.id] = s; });

        $all('.server-item').forEach(function (item) {
            var id = parseInt(item.dataset.serverId, 10);
            var info = byId[id];
            if (!info) return;

            setStatus(item, !!info.online);

            var versionEl = item.querySelector('.meta-version');
            if (versionEl) versionEl.textContent = info.version || '—';

            var playersEl = item.querySelector('.meta-players');
            if (playersEl) {
                playersEl.textContent = (info.players_online === null || info.players_online === undefined)
                    ? '—'
                    : info.players_online + ' / ' + (info.players_max === null || info.players_max === undefined ? '?' : info.players_max);
            }

            var latencyEl = item.querySelector('.meta-latency');
            if (latencyEl) {
                latencyEl.textContent = (info.online && info.latency_ms !== null && info.latency_ms !== undefined)
                    ? info.latency_ms + ' ms'
                    : '—';
            }

            var badge = item.querySelector('.protocol-badge');
            if (badge && info.protocol) badge.textContent = info.protocol.toUpperCase();

            if (info.players_sample && info.players_sample.length) {
                item.dataset.playersSample = JSON.stringify(info.players_sample);
            } else {
                delete item.dataset.playersSample;
            }
            item.dataset.showPlayers = info.show_players ? '1' : '0';
            setPublicUI(item, !!info.is_public);
        });
    }

    function refresh(manual) {
        var root = state.root;
        if (!root) return;
        var btn = document.getElementById('refreshBtn');
        if (btn) btn.disabled = true;

        fetch(root.getAttribute('data-api-status'), { cache: 'no-store', headers: { 'Accept': 'application/json' } })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (data) {
                var set = function (id, val) {
                    var el = document.getElementById(id);
                    if (el) el.textContent = val;
                };
                set('statTotal', data.total);
                set('statOnline', data.online);
                set('statOffline', data.offline);
                set('statPlayers', data.total_players);
                updateItems(data);
                applyFilter();
                var last = document.getElementById('lastRefresh');
                if (last) last.textContent = '最后刷新：' + fmtTime(new Date());
                if (manual) showToast('刷新成功', 'success');
            })
            .catch(function (err) {
                var last = document.getElementById('lastRefresh');
                if (last) last.textContent = '刷新失败：' + err.message;
                if (manual) showToast('刷新失败：' + err.message, 'error');
            })
            .finally(function () {
                if (btn) btn.disabled = false;
            });
    }

    function setupAutoRefresh() {
        if (state.refreshTimer) clearInterval(state.refreshTimer);
        var auto = document.getElementById('autoRefresh');
        if (auto && auto.checked) {
            state.refreshTimer = setInterval(function () { refresh(false); }, 30000);
        }
    }

    // ============================================================
    // 设置抽屉
    // ============================================================
    function openSettings(section) {
        var overlay = document.getElementById('settingsOverlay');
        if (!overlay) return;
        overlay.classList.remove('hidden');
        document.body.classList.add('has-sheet');
        if (section === 'add') {
            var block = document.getElementById('settingsAdd');
            var input = document.getElementById('addName');
            if (block && block.scrollIntoView) block.scrollIntoView({ block: 'start' });
            if (input) input.focus();
        }
    }

    function closeSheet(name) {
        var overlay = document.getElementById(name === 'settings' ? 'settingsOverlay' : 'chartOverlay');
        if (overlay) overlay.classList.add('hidden');
        if (!document.querySelector('.sheet-overlay:not(.hidden)')) {
            document.body.classList.remove('has-sheet');
        }
    }

    // ============================================================
    // 图表 slide-over（同一时间只保留一个 Chart 实例）
    // ============================================================
    function ensureChartLib() {
        if (window.Chart) return Promise.resolve(window.Chart);
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = CHART_CDN;
            s.onload = function () { resolve(window.Chart); };
            s.onerror = function () { reject(new Error('Chart.js 加载失败')); };
            document.head.appendChild(s);
        });
    }

    function cssVar(name, fallback) {
        var v = getComputedStyle(document.body).getPropertyValue(name);
        return (v || '').trim() || fallback;
    }

    function destroyChart() {
        if (state.chart) {
            try { state.chart.destroy(); } catch (e) { /* ignore */ }
            state.chart = null;
        }
    }

    function resolveHistoryUrl(serverId) {
        var root = state.root;
        var base = root ? root.getAttribute('data-history-base') : '/api/server/1/history';
        return base.replace(/\/\d+\/history/, '/' + serverId + '/history');
    }

    function findItem(serverId) {
        return document.querySelector('.server-item[data-server-id="' + serverId + '"]');
    }

    function openChart(serverId) {
        var item = findItem(serverId);
        var overlay = document.getElementById('chartOverlay');
        if (!overlay) return;
        state.chartServerId = serverId;

        var title = document.getElementById('chartSheetTitle');
        var sub = document.getElementById('chartSheetSub');
        if (title) title.textContent = (item && item.querySelector('.server-name-cell')
            ? item.querySelector('.server-name-cell').textContent.trim() : '服务器 #' + serverId) + ' · 状态历史';
        if (sub) sub.textContent = '最近 60 次采集';

        overlay.classList.remove('hidden');
        document.body.classList.add('has-sheet');

        ensureChartLib().then(function () {
            return fetch(resolveHistoryUrl(serverId) + '?limit=60', {
                cache: 'no-store',
                headers: { 'Accept': 'application/json' }
            });
        }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }).then(function (data) {
            state.chartData = data.history || [];
            renderChart();
        }).catch(function (err) {
            var empty = document.getElementById('chartEmpty');
            if (empty) {
                empty.textContent = '加载失败：' + err.message;
                empty.classList.remove('hidden');
            }
        });
    }

    function renderChart() {
        var history = state.chartData || [];
        var wrap = document.getElementById('chartCanvasWrap');
        var empty = document.getElementById('chartEmpty');
        var canvas = document.getElementById('serverChart');

        destroyChart();

        if (!history.length) {
            if (wrap) wrap.classList.add('hidden');
            if (empty) {
                empty.textContent = '暂无历史数据，后台采集启动后会自动记录。';
                empty.classList.remove('hidden');
            }
            return;
        }

        var hasSample = history.some(function (h) {
            return h.online || h.latency_ms !== null && h.latency_ms !== undefined;
        });
        if (!hasSample) {
            if (wrap) wrap.classList.add('hidden');
            if (empty) {
                empty.textContent = '最近 60 次采集均为离线，暂无可用曲线。';
                empty.classList.remove('hidden');
            }
            return;
        }
        if (wrap) wrap.classList.remove('hidden');
        if (empty) empty.classList.add('hidden');
        if (!canvas || !window.Chart) return;

        var dark = document.body.classList.contains('dark-mode');
        var gridColor = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
        var textColor = cssVar('--c-text-secondary', '#6b6f8a');
        var okColor = cssVar('--c-success', '#4caf50');
        var accentColor = cssVar('--c-accent', '#6c8dff');
        var surfaceColor = cssVar('--c-surface', '#fff');

        var labels = history.map(function (h) {
            var d = new Date(String(h.checked_at).replace(' ', 'T'));
            return isNaN(d.getTime()) ? h.checked_at
                : d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
        }).reverse();
        var onlineData = history.map(function (h) {
            return h.online ? (h.players_online || 0) : null;
        }).reverse();
        var latencyData = history.map(function (h) { return h.latency_ms; }).reverse();

        state.chart = new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: '在线人数',
                        data: onlineData,
                        borderColor: okColor,
                        backgroundColor: dark ? 'rgba(90,209,154,0.12)' : 'rgba(76,175,80,0.10)',
                        borderWidth: 2,
                        pointRadius: history.length > 30 ? 0 : 3,
                        pointHoverRadius: 5,
                        tension: 0.3,
                        fill: true,
                        spanGaps: false
                    },
                    {
                        label: '延迟 (ms)',
                        data: latencyData,
                        borderColor: accentColor,
                        backgroundColor: 'transparent',
                        borderWidth: 1.5,
                        pointRadius: 0,
                        pointHoverRadius: 4,
                        tension: 0.3,
                        yAxisID: 'y1'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        backgroundColor: surfaceColor,
                        titleColor: textColor,
                        bodyColor: textColor,
                        borderColor: gridColor,
                        borderWidth: 1,
                        callbacks: {
                            title: function (items) { return items[0] ? items[0].label : ''; },
                            label: function (ctx) {
                                if (ctx.datasetIndex === 0) {
                                    return ctx.raw === null ? '离线' : '在线人数: ' + ctx.raw;
                                }
                                return '延迟: ' + ctx.raw + ' ms';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: gridColor },
                        ticks: { maxTicksLimit: 8, font: { size: 10 }, color: textColor, maxRotation: 0 }
                    },
                    y: {
                        min: 0,
                        grid: { color: gridColor },
                        ticks: { font: { size: 10 }, color: textColor, stepSize: 1, precision: 0 },
                        title: { display: true, text: '在线人数', color: textColor, font: { size: 10 } }
                    },
                    y1: {
                        position: 'right',
                        min: 0,
                        grid: { drawOnChartArea: false },
                        ticks: { font: { size: 10 }, color: textColor, precision: 0 },
                        title: { display: true, text: '延迟 (ms)', color: textColor, font: { size: 10 } }
                    }
                }
            }
        });
    }

    function closeChart() {
        destroyChart();
        state.chartData = null;
        state.chartServerId = null;
        var overlay = document.getElementById('chartOverlay');
        if (overlay) overlay.classList.add('hidden');
        if (!document.querySelector('.sheet-overlay:not(.hidden)')) {
            document.body.classList.remove('has-sheet');
        }
    }

    // ============================================================
    // 弹窗
    // ============================================================
    function closeModal(id) {
        var m = document.getElementById(id);
        if (m) m.classList.add('hidden');
    }

    function openModal(id) {
        var m = document.getElementById(id);
        if (m) m.classList.remove('hidden');
    }

    function closeAllModals() {
        $all('.modal-overlay').forEach(function (m) { m.classList.add('hidden'); });
    }

    // ---- 在线玩家 ----
    var currentPlayersServerId = null;

    function openPlayers(serverId) {
        currentPlayersServerId = serverId;
        var item = findItem(serverId);
        var container = document.getElementById('playersListContainer');
        var title = document.getElementById('playersModalTitle');
        var nameEl = item ? item.querySelector('.server-name-cell') : null;
        if (title) title.textContent = (nameEl ? nameEl.textContent.trim() : '服务器') + ' 在线玩家';

        var form = document.getElementById('showPlayersToggleForm');
        if (form) form.action = '/server/' + serverId + '/toggle-show-players';

        renderShowPlayersToggle(item && item.dataset.showPlayers === '1');

        if (!container) return;
        var raw = item ? item.dataset.playersSample : null;
        var players = [];
        if (raw) {
            try { players = JSON.parse(raw) || []; } catch (e) { players = []; }
        }
        if (!players.length) {
            container.innerHTML = '<span class="hint">' + (raw ? '当前没有玩家在线' : '暂无玩家数据') + '</span>';
        } else {
            container.innerHTML = players.map(function (p) {
                var name = (typeof p === 'string') ? p : (p && p.name ? p.name : '');
                return name ? '<span class="player-name-tag">' + escapeHtml(name) + '</span>' : '';
            }).join('');
        }
        openModal('playersModal');
    }

    function renderShowPlayersToggle(show) {
        var btn = document.getElementById('showPlayersToggleBtn');
        if (!btn) return;
        btn.disabled = false;
        btn.textContent = show ? '已开启' : '已关闭';
        btn.classList.toggle('is-on', !!show);
    }

    function submitShowPlayersToggle(form) {
        if (!currentPlayersServerId) return;
        var btn = document.getElementById('showPlayersToggleBtn');
        if (btn) btn.disabled = true;
        fetch(form.action, {
            method: 'POST',
            body: new FormData(form),
            headers: { 'Accept': 'application/json' }
        }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }).then(function (data) {
            var item = findItem(currentPlayersServerId);
            if (item) item.dataset.showPlayers = data.show_players ? '1' : '0';
            renderShowPlayersToggle(!!data.show_players);
            showToast('显示玩家设置已更新', 'success');
        }).catch(function () {
            form.submit();
        }).finally(function () {
            if (btn) btn.disabled = false;
        });
    }

    // ---- 公开 / 私有 ----
    function togglePublic(form) {
        var btn = form.querySelector('button');
        if (btn) btn.disabled = true;
        fetch(form.action, {
            method: 'POST',
            body: new FormData(form),
            headers: { 'Accept': 'application/json' }
        }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }).then(function (data) {
            var id = parseInt(form.dataset.serverId, 10);
            var item = findItem(id);
            if (item) setPublicUI(item, !!data.is_public);
            showToast('可见性设置已更新', 'success');
        }).catch(function () {
            form.submit();
        }).finally(function () {
            if (btn) btn.disabled = false;
        });
    }

    // ---- 编辑 ----
    function openEdit(serverId) {
        var item = findItem(serverId);
        if (!item) return;
        var nameEl = item.querySelector('.server-name-cell');
        var set = function (id, val) {
            var el = document.getElementById(id);
            if (el) el.value = val;
        };
        set('editName', nameEl ? nameEl.textContent.trim() : '');
        set('editHost', item.dataset.host || '');
        set('editPort', item.dataset.port || '25565');
        set('editProtocol', item.dataset.protocol || 'java');
        var form = document.getElementById('editForm');
        if (form) form.action = '/server/' + serverId + '/edit';
        openModal('editModal');
    }

    // ---- 麦块联机 ----
    var currentMkServerId = null;

    function openMinekuai(serverId) {
        var item = findItem(serverId);
        if (!item) return;
        currentMkServerId = serverId;
        var nameEl = item.querySelector('.server-name-cell');
        var nameElTarget = document.getElementById('mkServerName');
        var instanceId = item.dataset.minekuaiInstanceId || '';
        if (nameElTarget) nameElTarget.textContent = nameEl ? nameEl.textContent.trim() : '服务器 #' + serverId;
        var input = document.getElementById('mkInstanceId');
        if (input) input.value = instanceId;
        var status = document.getElementById('mkStatusLabel');
        if (status) status.textContent = instanceId ? ('已绑定实例: ' + instanceId) : '尚未绑定实例 ID';
        writeMkOutput('');
        var cmd = document.getElementById('mkCmdInput');
        if (cmd) cmd.value = '';
        openModal('minekuaiModal');
    }

    function writeMkOutput(text) {
        var box = document.getElementById('mkOutput');
        if (!box) return;
        box.textContent = text || '';
        box.classList.toggle('hidden', !text);
    }

    function appendMkOutput(text) {
        var box = document.getElementById('mkOutput');
        if (!box) return;
        box.textContent = box.textContent ? (box.textContent + '\n' + text) : text;
        box.classList.remove('hidden');
    }

    function submitMinekuaiBind() {
        if (!currentMkServerId) return;
        var input = document.getElementById('mkInstanceId');
        var btn = document.getElementById('mkBindBtn');
        var form = document.getElementById('mkBindForm');
        var val = input ? input.value.trim() : '';
        if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }

        var body = new FormData();
        var token = form ? form.querySelector('input[name="_csrf_token"]') : null;
        if (token) body.append('_csrf_token', token.value);
        body.append('instance_id', val);

        fetch('/server/' + currentMkServerId + '/bind-instance', {
            method: 'POST',
            body: body,
            headers: { 'Accept': 'application/json' }
        }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        }).then(function (data) {
            var instanceId = data.minekuai_instance_id || '';
            var item = findItem(currentMkServerId);
            if (item) item.dataset.minekuaiInstanceId = instanceId;
            if (input) input.value = instanceId;
            var status = document.getElementById('mkStatusLabel');
            if (status) status.textContent = instanceId ? ('已绑定实例: ' + instanceId) : '尚未绑定实例 ID';
            appendMkOutput('[实例绑定] ' + (data.message || '成功'));
        }).catch(function (err) {
            appendMkOutput('[实例绑定] 失败: ' + err.message);
        }).finally(function () {
            if (btn) { btn.disabled = false; btn.textContent = '保存'; }
        });
    }

    function runMinekuaiPower(btn) {
        if (!currentMkServerId) return;
        var action = btn.getAttribute('data-action');
        var oldText = btn.textContent;
        btn.disabled = true;
        btn.textContent = '…';

        var opts;
        if (action === 'resources') {
            opts = { method: 'GET', headers: { 'Accept': 'application/json' } };
        } else {
            opts = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-CSRF-Token': csrfToken()
                },
                body: JSON.stringify({ signal: action })
            };
        }
        var url = '/api/minekuai/servers/' + currentMkServerId + '/' + (action === 'resources' ? 'resources' : 'power');

        fetch(url, opts).then(function (res) {
            if (action !== 'resources') {
                writeMkOutput('[' + action.toUpperCase() + '] ' + (res.ok ? '发送成功' : '发送失败'));
                return null;
            }
            return res.json().catch(function () { return { raw: res.statusText }; }).then(function (data) {
                var out = '[RESOURCES] ' + (res.ok ? '发送成功' : '发送失败');
                if (data && data.raw) out += ' ' + data.raw;
                if (data && typeof data === 'object' && res.ok) out += '\n' + JSON.stringify(data, null, 2);
                writeMkOutput(out);
                return null;
            });
        }).catch(function (err) {
            writeMkOutput('[' + action.toUpperCase() + '] 失败: ' + err.message);
        }).finally(function () {
            btn.disabled = false;
            btn.textContent = oldText;
        });
    }

    function submitMinekuaiCommand(form) {
        if (!currentMkServerId) return;
        var input = document.getElementById('mkCmdInput');
        var cmd = input ? input.value.trim() : '';
        if (!cmd) return;
        var btn = form.querySelector('button');
        if (btn) btn.disabled = true;

        fetch('/api/minekuai/servers/' + currentMkServerId + '/command', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-CSRF-Token': csrfToken()
            },
            body: JSON.stringify({ command: cmd })
        }).then(function (res) {
            writeMkOutput('[COMMAND] ' + cmd + ' ' + (res.ok ? '发送成功' : '发送失败'));
            if (input) input.value = '';
        }).catch(function (err) {
            writeMkOutput('[COMMAND] 失败: ' + err.message);
        }).finally(function () {
            if (btn) btn.disabled = false;
        });
    }

    // ============================================================
    // 排序弹窗
    // ============================================================
    function openSort() {
        var tbody = document.getElementById('serverTableBody');
        var listEl = document.getElementById('sortList');
        if (!tbody || !listEl) return;
        listEl.innerHTML = '';
        $all('.server-row', tbody).forEach(function (row, i) {
            var nameEl = row.querySelector('.server-name-cell');
            if (!nameEl) return;
            var li = document.createElement('li');
            li.className = 'sort-item';
            li.dataset.serverId = row.dataset.serverId;
            li.innerHTML = '<span class="sort-order">' + (i + 1) + '</span>'
                + '<span class="sort-name">' + escapeHtml(nameEl.textContent.trim()) + '</span>'
                + '<span class="sort-arrows">'
                + '<button type="button" class="btn btn-sm btn-ghost sort-arrow" data-dir="-1" title="上移" aria-label="上移">▲</button>'
                + '<button type="button" class="btn btn-sm btn-ghost sort-arrow" data-dir="1" title="下移" aria-label="下移">▼</button>'
                + '</span>';
            listEl.appendChild(li);
        });
        openModal('sortModal');
    }

    function closeSort() {
        closeModal('sortModal');
    }

    function moveSortItem(btn) {
        var li = btn.closest('.sort-item');
        var listEl = document.getElementById('sortList');
        if (!li || !listEl) return;
        var dir = parseInt(btn.getAttribute('data-dir'), 10);
        var items = Array.prototype.slice.call(listEl.querySelectorAll('.sort-item'));
        var idx = items.indexOf(li);
        var newIdx = idx + dir;
        if (newIdx < 0 || newIdx >= items.length) return;
        if (dir < 0) listEl.insertBefore(li, items[newIdx]);
        else listEl.insertBefore(li, items[newIdx].nextSibling);
        items = Array.prototype.slice.call(listEl.querySelectorAll('.sort-order'));
        items.forEach(function (el, i) { el.textContent = i + 1; });
    }

    function submitSort() {
        var order = $all('#sortList .sort-item').map(function (li) {
            return parseInt(li.dataset.serverId, 10);
        });
        fetch('/server/reorder', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-CSRF-Token': csrfToken()
            },
            body: JSON.stringify({ order: order })
        }).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            try {
                sessionStorage.setItem('_flash_msg', '排序已保存');
                sessionStorage.setItem('_flash_type', 'success');
            } catch (e) { /* ignore */ }
            location.reload();
        }).catch(function () {
            showToast('排序保存失败', 'error');
        });
    }

    // ============================================================
    // 全局（只注册一次）
    // ============================================================
    document.addEventListener('theme:change', function () {
        if (!state.root || !state.chartServerId || !state.chartData) return;
        renderChart();
    });

    document.addEventListener('pjax:load', function () { initDashboard(); });

    window.addEventListener('pagehide', function () { teardown(); });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { initDashboard(); });
    } else {
        initDashboard();
    }
})();
