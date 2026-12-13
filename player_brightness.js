/*
 * Lampa plugin: яркость / контраст / насыщенность для внутреннего плеера
 * Работает через CSS-фильтр на <video>. Значения сохраняются.
 */
(function () {
    'use strict';

    if (window.plugin_player_bright) return;
    window.plugin_player_bright = true;

    var KEY = 'player_bright_settings';
    var DEF = { b: 100, c: 100, s: 100 };

    function load() {
        try {
            var o = JSON.parse(localStorage.getItem(KEY) || '{}');
            return { b: o.b || DEF.b, c: o.c || DEF.c, s: o.s === 0 ? 0 : (o.s || DEF.s) };
        } catch (e) {
            return { b: DEF.b, c: DEF.c, s: DEF.s };
        }
    }

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {}
    }

    var cfg = load();
    var currentVideo = null;
    var root = null;
    var panel = null;
    var scheduled = false;

    var SVG_SUN = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

    function injectStyle() {
        if (document.getElementById('pb-style')) return;
        var st = document.createElement('style');
        st.id = 'pb-style';
        st.textContent =
            '#pb-root{position:fixed;top:12px;right:12px;z-index:99999;font-family:sans-serif;}' +
            '#pb-btn{width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,.45);border:none;display:flex;align-items:center;justify-content:center;opacity:.45;transition:opacity .2s;padding:0;}' +
            '#pb-btn:active,#pb-root.pb-open #pb-btn{opacity:1;}' +
            '#pb-panel{display:none;position:absolute;top:56px;right:0;width:300px;padding:14px 16px;border-radius:14px;background:rgba(20,20,20,.92);color:#fff;}' +
            '#pb-root.pb-open #pb-panel{display:block;}' +
            '.pb-row{margin-bottom:12px;}' +
            '.pb-row label{display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px;}' +
            '.pb-row input[type=range]{width:100%;height:32px;}' +
            '#pb-actions{display:flex;gap:10px;}' +
            '#pb-actions button{flex:1;padding:10px;border:none;border-radius:8px;background:#3a3a3a;color:#fff;font-size:14px;}';
        document.head.appendChild(st);
    }

    function applyFilter(video) {
        if (!video) return;
        if (cfg.b === 100 && cfg.c === 100 && cfg.s === 100) {
            video.style.filter = '';
        } else {
            video.style.filter = 'brightness(' + (cfg.b / 100) + ') contrast(' + (cfg.c / 100) + ') saturate(' + (cfg.s / 100) + ')';
        }
    }

    function stop(e) { e.stopPropagation(); }

    function makeRow(label, key, min, max) {
        var row = document.createElement('div');
        row.className = 'pb-row';

        var lab = document.createElement('label');
        var name = document.createElement('span');
        name.textContent = label;
        var val = document.createElement('span');
        val.textContent = cfg[key] + '%';
        lab.appendChild(name);
        lab.appendChild(val);

        var input = document.createElement('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = 5;
        input.value = cfg[key];
        input.setAttribute('data-key', key);

        input.addEventListener('input', function () {
            cfg[key] = parseInt(input.value, 10);
            val.textContent = cfg[key] + '%';
            applyFilter(currentVideo);
        });
        input.addEventListener('change', save);

        row.appendChild(lab);
        row.appendChild(input);
        return row;
    }

    function refreshInputs() {
        if (!panel) return;
        var inputs = panel.querySelectorAll('input[type=range]');
        for (var i = 0; i < inputs.length; i++) {
            var k = inputs[i].getAttribute('data-key');
            inputs[i].value = cfg[k];
            inputs[i].parentNode.querySelector('label span:last-child').textContent = cfg[k] + '%';
        }
    }

    function mountUI() {
        if (root && document.body.contains(root)) return;
        injectStyle();

        root = document.createElement('div');
        root.id = 'pb-root';

        var btn = document.createElement('button');
        btn.id = 'pb-btn';
        btn.type = 'button';
        btn.innerHTML = SVG_SUN;
        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            root.classList.toggle('pb-open');
        });

        panel = document.createElement('div');
        panel.id = 'pb-panel';
        panel.appendChild(makeRow('Яркость', 'b', 50, 250));
        panel.appendChild(makeRow('Контраст', 'c', 50, 150));
        panel.appendChild(makeRow('Насыщенность', 's', 0, 200));

        var actions = document.createElement('div');
        actions.id = 'pb-actions';

        var reset = document.createElement('button');
        reset.type = 'button';
        reset.textContent = 'Сброс';
        reset.addEventListener('click', function () {
            cfg = { b: DEF.b, c: DEF.c, s: DEF.s };
            save();
            applyFilter(currentVideo);
            refreshInputs();
        });

        var close = document.createElement('button');
        close.type = 'button';
        close.textContent = 'Закрыть';
        close.addEventListener('click', function () {
            root.classList.remove('pb-open');
        });

        actions.appendChild(reset);
        actions.appendChild(close);
        panel.appendChild(actions);

        root.appendChild(btn);
        root.appendChild(panel);

        // не пускаем события в плеер Lampa, чтобы тапы не переключали панель/паузу
        ['click', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel'].forEach(function (ev) {
            root.addEventListener(ev, stop);
        });

        document.body.appendChild(root);
    }

    function unmountUI() {
        if (root && root.parentNode) root.parentNode.removeChild(root);
        root = null;
        panel = null;
    }

    function findVideo() {
        return document.querySelector('.player video') || document.querySelector('.player-video video');
    }

    function tick() {
        var v = findVideo();
        if (v) {
            currentVideo = v;
            applyFilter(v);
            mountUI();
        } else if (currentVideo || root) {
            currentVideo = null;
            unmountUI();
        }
    }

    function start() {
        new MutationObserver(function () {
            if (scheduled) return;
            scheduled = true;
            setTimeout(function () {
                scheduled = false;
                tick();
            }, 200);
        }).observe(document.body, { childList: true, subtree: true });

        tick();
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
