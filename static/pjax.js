/**
 * PJAX - 无刷新页面加载
 * 拦截内部链接点击，通过 AJAX 加载服务端返回的「标题 + 顶栏片段 + 内容」，
 * 分别替换标题、.topbar-inner 与 #pjax-container，最后派发 pjax:load 事件。
 * 页面脚本统一监听 pjax:load 做幂等初始化，不再依赖容器内脚本重复执行。
 */
(function () {
    'use strict';

    var container = document.getElementById('pjax-container');
    if (!container) return;

    var currentUrl = location.href;
    var loading = false;
    var pendingLoad = null;

    // 记录初始历史记录，保证第一次「后退」也能走 PJAX
    if (history.replaceState) {
        history.replaceState({ pjax: true, url: currentUrl }, '', currentUrl);
    }

    // 进度条
    var bar = document.createElement('div');
    bar.className = 'pjax-bar';
    bar.innerHTML = '<div class="pjax-bar-inner"></div>';
    document.body.appendChild(bar);
    var barInner = bar.querySelector('.pjax-bar-inner');

    function showLoading() {
        bar.classList.add('pjax-bar-active');
        barInner.style.transition = 'none';
        barInner.style.width = '0';
        barInner.offsetHeight; // force reflow
        barInner.style.transition = 'width 0.8s ease';
        barInner.style.width = '70%';
    }

    function hideLoading() {
        barInner.style.width = '100%';
        setTimeout(function () {
            bar.classList.remove('pjax-bar-active');
            barInner.style.width = '0';
        }, 250);
    }

    function autoDismissBanners(root) {
        root.querySelectorAll('.flash-banner').forEach(function (b) {
            setTimeout(function () {
                b.classList.add('hide');
                setTimeout(function () { if (b.parentElement) b.remove(); }, 300);
            }, 4000);
        });
    }

    function syncTopbar(doc) {
        var newTopbar = doc.querySelector('#pjax-topbar > .topbar-inner');
        var oldTopbar = document.querySelector('.topbar-inner');
        if (newTopbar && oldTopbar) {
            oldTopbar.parentNode.replaceChild(newTopbar, oldTopbar);
        }
    }

    function syncFlash(doc) {
        var newFlash = doc.querySelector('#pjax-flash .flash-banner-container');
        var oldFlash = document.querySelector('.flash-banner-container');
        if (!newFlash) return;
        if (oldFlash) oldFlash.remove();
        var header = document.querySelector('.topbar');
        if (header && header.parentNode) {
            header.parentNode.insertBefore(newFlash, header.nextSibling);
        } else {
            document.body.insertBefore(newFlash, document.body.firstChild);
        }
        autoDismissBanners(newFlash);
    }

    function executeScripts(root) {
        root.querySelectorAll('script').forEach(function (oldScript) {
            var newScript = document.createElement('script');
            Array.from(oldScript.attributes).forEach(function (attr) {
                newScript.setAttribute(attr.name, attr.value);
            });
            newScript.textContent = oldScript.textContent;
            oldScript.parentNode.replaceChild(newScript, oldScript);
        });
    }

    function updatePage(html, url) {
        // 标题
        var titleMatch = html.match(/<title>([^<]*)<\/title>/);
        if (titleMatch) {
            document.title = titleMatch[1];
            html = html.replace(/<title>[^<]*<\/title>/, '');
        }

        var doc = new DOMParser().parseFromString(html, 'text/html');

        // CSRF token
        var newCsrf = doc.querySelector('meta[name="csrf-token"]');
        var meta = document.querySelector('meta[name="csrf-token"]');
        if (newCsrf && meta) meta.setAttribute('content', newCsrf.getAttribute('content'));

        // 顶栏（导航高亮 / 登录态 / 告警铃铛）
        syncTopbar(doc);

        // 提示横幅
        syncFlash(doc);

        // 片段容器不进入内容区
        var stale = doc.querySelectorAll('#pjax-topbar, #pjax-flash, meta[name="csrf-token"]');
        stale.forEach(function (node) { node.remove(); });

        container.innerHTML = doc.body.innerHTML;
        executeScripts(container);

        window.scrollTo({ top: 0, behavior: 'auto' });

        if (url && url !== currentUrl) {
            history.pushState({ pjax: true, url: url }, '', url);
            currentUrl = url;
        }

        document.dispatchEvent(new CustomEvent('pjax:load', { detail: { url: url || location.href } }));
    }

    function loadPage(url, addHistory) {
        if (loading) {
            // 加载中再次导航（常见于快速前进/后退）：排队，等当前请求结束后执行
            pendingLoad = { url: url, addHistory: addHistory };
            return;
        }
        loading = true;
        showLoading();

        fetch(url, {
            headers: {
                'X-PJAX': 'true',
                'X-Requested-With': 'XMLHttpRequest'
            }
        })
        .then(function (res) {
            if (res.status >= 400) {
                // 错误页面直接跳转
                window.location.href = url;
                return null;
            }
            if (res.redirected && res.url !== url) {
                // 服务端重定向（如登录过期），完整跳转
                window.location.href = res.url;
                return null;
            }
            return res.text();
        })
        .then(function (html) {
            if (html !== null) {
                updatePage(html, addHistory ? url : null);
            }
            hideLoading();
            loading = false;
            if (pendingLoad) {
                var next = pendingLoad;
                pendingLoad = null;
                loadPage(next.url, next.addHistory);
            }
        })
        .catch(function () {
            loading = false;
            window.location.href = url;
        });
    }

    // 拦截链接点击
    document.addEventListener('click', function (e) {
        if (e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        var link = e.target.closest('a');
        if (!link) return;

        var href = link.getAttribute('href');
        if (!href || href === '#') return;
        if (href.startsWith('javascript:')) return;
        if (href.startsWith('mailto:')) return;
        if (link.getAttribute('target') === '_blank') return;
        if (link.getAttribute('download') !== null) return;
        if (link.getAttribute('data-no-pjax') !== null) return;
        if (link.closest('form')) return; // 表单内的链接不拦截

        // 只拦截同源链接
        var isExternal = href.startsWith('http://') || href.startsWith('https://');
        if (isExternal && href.indexOf(location.host) === -1) return;

        e.preventDefault();
        loadPage(href, true);
    });

    // 浏览器前进/后退
    window.addEventListener('popstate', function (e) {
        if (e.state && e.state.pjax && e.state.url) {
            currentUrl = e.state.url;
            loadPage(e.state.url, false);
        }
    });
})();
