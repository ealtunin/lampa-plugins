/*
 * Lampa plugin: яркость / контраст / насыщенность для внутреннего плеера
 * v2: автоскрытие иконки, управление с пульта
 *
 * Планшет: тап по солнцу -> ползунки.
 * ТВ/пульт: кнопка с солнцем в нижней панели плеера, либо кнопка 0 / жёлтая кнопка пульта / клавиша B.
 *   В открытой панели: Влево/Вправо - значение, Вверх/Вниз - выбор строки,
 *   OK - закрыть (или нажать "Сброс"), Назад - закрыть.
 */
(function () {
    'use strict';

    if (window.plugin_player_bright) return;
    window.plugin_player_bright = true;

    var KEY = 'player_bright_settings';
    var DEF = { b: 100, c: 100, s: 100 };
    var LIM = { b: [50, 250], c: [50, 150], s: [0, 200] };
    var STEP = 5;
    var HIDE_MS = 5500;
    var DEBUG_KEYS = false; // true = показывать на экране коды нажатых кнопок пульта

    function load() {
        try {
            var o = JSON.parse(localStorage.getItem(KEY) || '{}');
            return {
                b: o.b || DEF.b,
                c: o.c || DEF.c,
                s: o.s === 0 ? 0 : (o.s || DEF.s)
            };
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
    var rows = [];      // {key, input, val, el}
    var buttons = [];   // reset, close
    var focusIdx = 0;
    var hideTimer = null;
    var scheduled = false;
    var lastToggle = 0;

    var SVG_SUN = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    var SVG_SUN_PANEL = '<svg viewBox="0 0 24 24" style="width:1.7em;height:1.7em;display:block" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

    function injectStyle() {
        if (document.getElementById('pb-style')) return;
        var st = document.createElement('style');
        st.id = 'pb-style';
        st.textContent =
            '#pb-root{position:fixed;top:12px;right:12px;z-index:99999;font-family:sans-serif;transition:opacity .4s;}' +
            '#pb-root.pb-hidden{opacity:0;pointer-events:none;}' +
            '#pb-btn{width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,.45);border:none;display:flex;align-items:center;justify-content:center;opacity:.6;padding:0;}' +
            '#pb-root.pb-open #pb-btn{opacity:1;}' +
            '#pb-panel{display:none;position:absolute;top:56px;right:0;width:320px;padding:14px 16px;border-radius:14px;background:rgba(20,20,20,.94);color:#fff;}' +
            '#pb-root.pb-open #pb-panel{display:block;}' +
            '.pb-row{margin-bottom:10px;padding:6px 8px;border-radius:8px;border:2px solid transparent;}' +
            '.pb-row label{display:flex;justify-content:space-between;font-size:15px;margin-bottom:4px;}' +
            '.pb-row input[type=range]{width:100%;height:32px;}' +
            '#pb-actions{display:flex;gap:10px;}' +
            '#pb-actions button{flex:1;padding:10px;border:2px solid transparent;border-radius:8px;background:#3a3a3a;color:#fff;font-size:15px;}' +
            '.pb-focus{border-color:#fff !important;background-color:rgba(255,255,255,.12);}';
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

    function isOpen() {
        return !!(root && root.classList.contains('pb-open'));
    }

    // ---------- автоскрытие иконки ----------
    function wake() {
        if (!root) return;
        root.classList.remove('pb-hidden');
        clearTimeout(hideTimer);
        if (!isOpen()) {
            hideTimer = setTimeout(function () {
                if (root && !isOpen()) root.classList.add('pb-hidden');
            }, HIDE_MS);
        }
    }

    // ---------- открыть / закрыть ----------
    function openPanel() {
        if (!root) return;
        root.classList.add('pb-open');
        setFocus(0);
        wake();
    }

    function closePanel() {
        if (!root) return;
        root.classList.remove('pb-open');
        wake();
    }

    function toggle() {
        var now = Date.now();
        if (now - lastToggle < 350) return; // защита от двойного срабатывания (click + hover:enter)
        lastToggle = now;
        if (isOpen()) closePanel(); else openPanel();
    }

    // ---------- значения ----------
    function setValue(key, v) {
        v = Math.max(LIM[key][0], Math.min(LIM[key][1], v));
        cfg[key] = v;
        for (var i = 0; i < rows.length; i++) {
            if (rows[i].key === key) {
                rows[i].input.value = v;
                rows[i].val.textContent = v + '%';
            }
        }
        applyFilter(currentVideo);
    }

    function resetAll() {
        setValue('b', DEF.b);
        setValue('c', DEF.c);
        setValue('s', DEF.s);
        save();
    }

    // ---------- фокус для пульта ----------
    function setFocus(i) {
        var total = rows.length + buttons.length;
        focusIdx = Math.max(0, Math.min(total - 1, i));
        var k;
        for (k = 0; k < rows.length; k++) rows[k].el.classList.toggle('pb-focus', k === focusIdx);
        for (k = 0; k < buttons.length; k++) buttons[k].classList.toggle('pb-focus', rows.length + k === focusIdx);
    }

    function stopKey(e) {
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }

    function isBack(e) {
        var c = e.keyCode;
        return c === 27 || c === 8 || c === 4 || c === 10009 || c === 461 || c === 166 || e.key === 'Escape' || e.key === 'GoBack';
    }

    // Кнопки быстрого вызова: 0 на пульте, жёлтая (разные коды у разных ТВ), клавиша B
    function isToggleKey(e) {
        var c = e.keyCode;
        return c === 48 || c === 96 || c === 66 || c === 405 || c === 185 ||
               e.key === 'ColorF2Yellow' || e.key === 'Yellow' || e.key === 'ProgYellow';
    }

    function debugToast(e) {
        var t = document.getElementById('pb-debug');
        if (!t) {
            t = document.createElement('div');
            t.id = 'pb-debug';
            t.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99999;background:rgba(0,0,0,.8);color:#fff;font:18px sans-serif;padding:10px 14px;border-radius:8px;';
            document.body.appendChild(t);
        }
        t.textContent = 'keyCode=' + e.keyCode + '  key=' + e.key + '  code=' + e.code;
        clearTimeout(t._h);
        t._h = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 4000);
    }

    function onKey(e) {
        if (DEBUG_KEYS) debugToast(e);
        if (!root) return;
        var c = e.keyCode;

        if (!isOpen()) {
            // быстрый вызов: жёлтая кнопка пульта (405) или клавиша B
            if (isToggleKey(e)) {
                stopKey(e);
                toggle();
            }
            return;
        }

        wake();

        if (isBack(e)) { stopKey(e); closePanel(); return; }
        if (isToggleKey(e)) { stopKey(e); closePanel(); return; }

        if (c === 38) { stopKey(e); setFocus(focusIdx - 1); return; }
        if (c === 40) { stopKey(e); setFocus(focusIdx + 1); return; }

        if (c === 37 || c === 39) {
            stopKey(e);
            if (focusIdx < rows.length) {
                var r = rows[focusIdx];
                setValue(r.key, cfg[r.key] + (c === 39 ? STEP : -STEP));
                save();
            } else {
                setFocus(focusIdx + (c === 39 ? 1 : -1));
            }
            return;
        }

        if (c === 13 || c === 23 || e.key === 'Enter') {
            stopKey(e);
            if (focusIdx === rows.length) resetAll();       // "Сброс"
            else closePanel();                              // остальное - закрыть
            return;
        }

        // всё остальное, пока панель открыта, не пускаем в плеер
        if (c >= 37 && c <= 40) stopKey(e);
    }

    // ---------- UI ----------
    function makeRow(label, key) {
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
        input.min = LIM[key][0];
        input.max = LIM[key][1];
        input.step = STEP;
        input.value = cfg[key];
        input.tabIndex = -1;

        input.addEventListener('input', function () {
            setValue(key, parseInt(input.value, 10));
        });
        input.addEventListener('change', save);

        row.appendChild(lab);
        row.appendChild(input);
        rows.push({ key: key, input: input, val: val, el: row });
        return row;
    }

    function mountUI() {
        if (root && document.body.contains(root)) return;
        injectStyle();
        rows = [];
        buttons = [];

        root = document.createElement('div');
        root.id = 'pb-root';

        var btn = document.createElement('button');
        btn.id = 'pb-btn';
        btn.type = 'button';
        btn.tabIndex = -1;
        btn.innerHTML = SVG_SUN;
        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            toggle();
        });

        panel = document.createElement('div');
        panel.id = 'pb-panel';
        panel.appendChild(makeRow('Яркость', 'b'));
        panel.appendChild(makeRow('Контраст', 'c'));
        panel.appendChild(makeRow('Насыщенность', 's'));

        var actions = document.createElement('div');
        actions.id = 'pb-actions';

        var reset = document.createElement('button');
        reset.type = 'button';
        reset.tabIndex = -1;
        reset.textContent = 'Сброс';
        reset.addEventListener('click', resetAll);

        var close = document.createElement('button');
        close.type = 'button';
        close.tabIndex = -1;
        close.textContent = 'Закрыть';
        close.addEventListener('click', closePanel);

        buttons.push(reset, close);
        actions.appendChild(reset);
        actions.appendChild(close);
        panel.appendChild(actions);

        root.appendChild(btn);
        root.appendChild(panel);

        ['click', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel'].forEach(function (ev) {
            root.addEventListener(ev, function (e) { e.stopPropagation(); });
        });

        document.body.appendChild(root);
        wake();
    }

    function unmountUI() {
        clearTimeout(hideTimer);
        if (root && root.parentNode) root.parentNode.removeChild(root);
        root = null;
        panel = null;
        rows = [];
        buttons = [];
    }

    // Кнопка в нижней панели плеера Lampa (доступна пультом)
    function mountPanelButton() {
        var host = document.querySelector('.player-panel__right') ||
                   document.querySelector('.player-panel__center');
        if (!host || host.querySelector('.player-panel__bright')) return;

        var el = document.createElement('div');
        el.className = 'player-panel__bright button selector';
        el.innerHTML = SVG_SUN_PANEL;

        if (window.$) window.$(el).on('hover:enter', toggle);
        el.addEventListener('click', function (e) {
            e.stopPropagation();
            toggle();
        });

        host.insertBefore(el, host.firstChild);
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
            mountPanelButton();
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

        // клавиши ловим раньше Lampa (capture на window)
        window.addEventListener('keydown', onKey, true);

        // любая активность пользователя показывает иконку снова
        ['touchstart', 'pointerdown', 'mousemove', 'click', 'keydown'].forEach(function (ev) {
            document.addEventListener(ev, wake, true);
        });

        tick();
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
