/**
 * ui.js —— 全站外壳交互（只加载一次，PJAX 之后依然有效）
 * 1. 主题切换（深浅 + theme:change 事件）
 * 2. Toast 通知
 * 3. 下拉菜单：用户菜单 / 告警铃铛（click 展开，桌面额外支持悬停）
 * 4. 告警铃铛：未读数轮询 + 未读列表 + 确认
 * 5. 通用确认框（表单 data-confirm）
 * 6. Tab 切换（[data-tabs]）
 * 7. 提示横幅关闭
 */
(function () {
    'use strict';

    var THEME_KEY = 'mcmonitor_dark_mode';
    var ALERT_POLL_MS = 30000;

    function csrfToken() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.getAttribute('content') : '';
    }

    function el(id) { return document.getElementById(id); }

    // ---------------- 主题 ----------------
    function isDark() {
        return document.body.classList.contains('dark-mode');
    }

    function syncThemeButton() {
        var btn = el('darkModeToggle');
        if (btn) btn.setAttribute('aria-pressed', isDark() ? 'true' : 'false');
    }

    function applyTheme(dark, persist) {
        document.body.classList.toggle('dark-mode', dark);
        if (persist) {
            try { localStorage.setItem(THEME_KEY, dark ? '1' : '0'); } catch (e) { /* ignore */ }
        }
        syncThemeButton();
        document.dispatchEvent(new CustomEvent('theme:change', { detail: { dark: dark } }));
    }

    function initTheme() {
        try {
            var saved = localStorage.getItem(THEME_KEY);
            var dark = saved === null
                ? window.matchMedia('(prefers-color-scheme: dark)').matches
                : saved === '1';
            if (dark !== isDark()) document.body.classList.toggle('dark-mode', dark);
        } catch (e) { /* ignore */ }
        syncThemeButton();
    }

    // ---------------- Toast ----------------
    var TOAST_ICONS = { success: '✓', error: '✗', info: 'ℹ' };

    function showToast(msg, type) {
        var c = el('toastContainer');
        if (!c) {
            c = document.createElement('div');
            c.id = 'toastContainer';
            c.className = 'toast-container';
            document.body.appendChild(c);
        }
        var t = document.createElement('div');
        t.className = 'toast toast-' + (type || 'info');
        var icon = document.createElement('span');
        icon.className = 'toast-icon';
        icon.textContent = TOAST_ICONS[type] || '';
        var text = document.createElement('span');
        text.className = 'toast-msg';
        text.textContent = msg;
        var close = document.createElement('span');
        close.className = 'toast-close';
        close.textContent = '✕';
        close.addEventListener('click', function () { t.remove(); });
        t.appendChild(icon);
        t.appendChild(text);
        t.appendChild(close);
        c.appendChild(t);
        setTimeout(function () {
            t.classList.add('toast-out');
            setTimeout(function () { if (t.parentElement) t.remove(); }, 300);
        }, 4000);
    }

    // ---------------- 下拉菜单 ----------------
    function closeMenus(except) {
        ['userDropdown', 'alertsBellWrap'].forEach(function (id) {
            var wrap = el(id);
            if (!wrap || wrap === except) return;
            wrap.classList.remove('is-open');
            var trigger = wrap.querySelector('[aria-expanded]');
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
            var panel = wrap.querySelector('.alerts-dropdown');
            if (panel) panel.classList.add('hidden');
        });
    }

    function toggleMenu(wrapId, triggerId) {
        var wrap = el(wrapId);
        var trigger = el(triggerId);
        if (!wrap || !trigger) return false;
        var open = !wrap.classList.contains('is-open');
        closeMenus(wrap);
        wrap.classList.toggle('is-open', open);
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        var panel = wrap.querySelector('.alerts-dropdown');
        if (panel) panel.classList.toggle('hidden', !open);
        return open;
    }

    // ---------------- 告警铃铛 ----------------
    var alertsTimer = null;

    function relativeTime(iso) {
        var d = new Date(String(iso).replace(' ', 'T'));
        if (isNaN(d.getTime())) return iso || '';
        var diff = Math.floor((Date.now() - d.getTime()) / 1000);
        if (diff < 60) return '刚刚';
        if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
        if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
        return d.toLocaleDateString('zh-CN');
    }

    function renderAlerts(alerts) {
        var list = el('alertsList');
        if (!list) return;
        list.textContent = '';
        if (!alerts.length) {
            var empty = document.createElement('div');
            empty.className = 'alerts-empty';
            empty.textContent = '暂无未读告警';
            list.appendChild(empty);
            return;
        }
        alerts.forEach(function (a) {
            var item = document.createElement('button');
            item.type = 'button';
            item.className = 'alert-item' + (a.event_type === 'offline' ? ' is-bad' : ' is-ok');
            item.setAttribute('data-alert-id', a.id);

            var icon = document.createElement('span');
            icon.className = 'alert-ic';
            icon.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#'
                + (a.event_type === 'offline' ? 'i-alert' : 'i-check') + '"/></svg>';

            var body = document.createElement('span');
            body.className = 'alert-body';
            var msg = document.createElement('span');
            msg.className = 'alert-msg';
            msg.textContent = a.message || '';
            var meta = document.createElement('span');
            meta.className = 'alert-meta';
            meta.textContent = (a.server_name || '') + ' · ' + relativeTime(a.created_at);
            body.appendChild(msg);
            body.appendChild(meta);

            item.appendChild(icon);
            item.appendChild(body);
            list.appendChild(item);
        });
    }

    function setBadge(count) {
        var badge = el('alertsBadge');
        var counter = el('alertsCount');
        if (counter) counter.textContent = count;
        if (!badge) return;
        if (count > 0) {
            badge.textContent = count > 99 ? '99+' : String(count);
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }

    function refreshAlertCount() {
        if (!el('alertsBadge')) return;
        fetch('/api/alerts/count', { headers: { 'Accept': 'application/json' }, cache: 'no-store' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (data) { if (data) setBadge(data.count || 0); })
            .catch(function () { /* 离线时静默 */ });
    }

    function loadAlerts() {
        var list = el('alertsList');
        if (!list) return;
        fetch('/api/alerts', { headers: { 'Accept': 'application/json' }, cache: 'no-store' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (data) {
                if (!data) return;
                var alerts = data.alerts || [];
                setBadge(alerts.length);
                renderAlerts(alerts);
            })
            .catch(function () {
                if (list) list.textContent = '加载告警失败';
            });
    }

    function acknowledge(ids) {
        return fetch('/api/alerts/acknowledge', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-CSRF-Token': csrfToken()
            },
            body: JSON.stringify(ids ? { alert_ids: ids } : {})
        });
    }

    function startAlertPolling() {
        if (alertsTimer) clearInterval(alertsTimer);
        alertsTimer = setInterval(refreshAlertCount, ALERT_POLL_MS);
        refreshAlertCount();
    }

    // ---------------- 通用确认框 ----------------
    var confirmState = null;

    function confirmDialog(message) {
        return new Promise(function (resolve) {
            var overlay = el('confirmOverlay');
            if (!overlay) {
                resolve(window.confirm(message));
                return;
            }
            confirmState = resolve;
            var msgEl = el('confirmMsg');
            if (msgEl) msgEl.textContent = message;
            overlay.classList.remove('hidden');
            overlay.setAttribute('aria-hidden', 'false');
            var ok = el('confirmOkBtn');
            if (ok) ok.focus();
        });
    }

    function closeConfirm(result) {
        var overlay = el('confirmOverlay');
        if (overlay) {
            overlay.classList.add('hidden');
            overlay.setAttribute('aria-hidden', 'true');
        }
        if (confirmState) {
            var resolve = confirmState;
            confirmState = null;
            resolve(result);
        }
    }

    window.showToast = showToast;

    // ---------------- 事件绑定（document 级委托，PJAX 后无需重绑） ----------------
    document.addEventListener('click', function (e) {
        var t = e.target;

        if (t.closest('#darkModeToggle')) {
            applyTheme(!isDark(), true);
            return;
        }

        if (t.closest('#alertsBell')) {
            if (toggleMenu('alertsBellWrap', 'alertsBell')) loadAlerts();
            return;
        }

        if (t.closest('#userMenuBtn')) {
            toggleMenu('userDropdown', 'userMenuBtn');
            return;
        }

        var ackAll = t.closest('#ackAllAlerts');
        if (ackAll) {
            e.stopPropagation();
            acknowledge(null).then(function (res) {
                showToast(res.ok ? '已全部忽略' : '操作失败', res.ok ? 'success' : 'error');
                loadAlerts();
            }).catch(function () { showToast('操作失败', 'error'); });
            return;
        }

        var alertItem = t.closest('.alert-item[data-alert-id]');
        if (alertItem) {
            var id = parseInt(alertItem.getAttribute('data-alert-id'), 10);
            acknowledge([id]).then(function (res) {
                if (res.ok) {
                    alertItem.remove();
                    refreshAlertCount();
                    var list = el('alertsList');
                    if (list && !list.querySelector('.alert-item')) renderAlerts([]);
                } else {
                    showToast('操作失败', 'error');
                }
            }).catch(function () { showToast('操作失败', 'error'); });
            return;
        }

        // 点击菜单外部关闭（点击哪个菜单内部就保留哪个）
        var insideUser = !!t.closest('#userDropdown');
        var insideBell = !!t.closest('#alertsBellWrap');
        if (!insideUser && !insideBell) {
            closeMenus(null);
        } else {
            closeMenus(insideUser ? el('userDropdown') : el('alertsBellWrap'));
        }

        // 提示横幅关闭
        if (t.closest('[data-banner-close]')) {
            var banner = t.closest('.flash-banner');
            if (banner) {
                banner.classList.add('hide');
                setTimeout(function () { if (banner.parentElement) banner.remove(); }, 300);
            }
        }

        // 通用 Tab
        var tabBtn = t.closest('[data-tab-target]');
        if (tabBtn) {
            e.preventDefault();
            var group = tabBtn.closest('[data-tabs]');
            if (group) {
                var target = tabBtn.getAttribute('data-tab-target');
                group.querySelectorAll('[data-tab-target]').forEach(function (b) {
                    var on = b === tabBtn;
                    b.classList.toggle('is-active', on);
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                });
                group.querySelectorAll('[data-tab-panel]').forEach(function (p) {
                    p.classList.toggle('hidden', p.getAttribute('data-tab-panel') !== target);
                });
            }
        }

        // 确认框
        if (t.closest('#confirmOkBtn')) { closeConfirm(true); return; }
        if (t.closest('[data-confirm-cancel]')) { closeConfirm(false); return; }
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            closeMenus(null);
            closeConfirm(false);
            document.dispatchEvent(new CustomEvent('ui:escape'));
        }
    });

    // 表单二次确认：<form data-confirm="确定删除？">
    document.addEventListener('submit', function (e) {
        var form = e.target;
        var msg = form.getAttribute && form.getAttribute('data-confirm');
        if (!msg) return;
        if (form.dataset.confirmed === '1') return;
        e.preventDefault();
        confirmDialog(msg).then(function (ok) {
            if (!ok) {
                // 取消时撤掉提交按钮的加载态，避免按钮停在「处理中」
                Array.prototype.forEach.call(form.querySelectorAll('.btn-saving'), function (btn) {
                    btn.classList.remove('btn-saving');
                });
                return;
            }
            form.dataset.confirmed = '1';
            form.submit();
        });
    });

    // 提交按钮加载态
    document.addEventListener('submit', function (e) {
        var form = e.target;
        if (!form || !form.querySelector) return;
        // AJAX 表单自带按钮状态，避免加载动画卡住
        if (form.id === 'mkCmdForm' || form.id === 'showPlayersToggleForm') return;
        var btn = form.querySelector('button[type="submit"]');
        if (!btn || btn.classList.contains('btn-saving')) return;
        btn.classList.add('btn-saving');
    });

    document.addEventListener('DOMContentLoaded', function () {
        initTheme();
        startAlertPolling();
    });

    // PJAX 之后顶栏被替换，重新同步按钮状态与轮询
    document.addEventListener('pjax:load', function () {
        syncThemeButton();
        startAlertPolling();
        closeMenus(null);
    });

    if (document.readyState !== 'loading') {
        initTheme();
        startAlertPolling();
    }
})();
