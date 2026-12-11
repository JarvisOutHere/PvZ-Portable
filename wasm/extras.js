// PvZ web extras: game speed button and developer cheat keys toggle.
"use strict";
(function () {
    const SPEEDS = [1, 1.5, 2, 3];
    const store = {
        get(k, d) { try { const v = localStorage.getItem("pvzp-" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem("pvzp-" + k, JSON.stringify(v)); } catch (e) {} },
    };
    let speed = store.get("speed", 1);
    let cheats = store.get("cheats", false) || /[?&]cheats=1\b/.test(location.search);
    let autoSun = store.get("autosun", false);
    const ui = {};

    function apply() {
        if (typeof Module === "undefined" || !Module._pvzp_set_speed) return false;
        if (!document.body.classList.contains("game-mode")) return false;
        Module._pvzp_set_speed(speed);
        Module._pvzp_set_cheats(cheats ? 1 : 0);
        if (Module._pvzp_set_auto_sun) Module._pvzp_set_auto_sun(autoSun ? 1 : 0);
        return true;
    }

    function refocusGame() {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        if (typeof Module !== "undefined" && Module.canvas) Module.canvas.focus();
    }

    function render() {
        ui.speed.textContent = "⏩ " + speed + "×";
        ui.speed.classList.toggle("pvzx-on", speed !== 1);
        ui.cheat.textContent = cheats ? "🧪 Cheats on" : "🧪 Cheats";
        ui.sun.textContent = autoSun ? "☀️ Auto sun on" : "☀️ Auto sun";
        ui.sun.classList.toggle("pvzx-on", autoSun);
        ui.cheat.classList.toggle("pvzx-on", cheats);
        ui.help.style.display = cheats && ui.helpOpen ? "block" : "none";
    }

    function build() {
        const bar = document.getElementById("save-toolbar");
        if (!bar) return;
        ui.speed = document.createElement("button");
        ui.speed.title = "Game speed — click to change";
        ui.speed.onclick = () => {
            speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] || 1;
            store.set("speed", speed); apply(); render(); refocusGame();
        };
        ui.cheat = document.createElement("button");
        ui.cheat.title = "Turn PopCap's hidden developer cheat keys on or off";
        ui.cheat.onclick = () => {
            cheats = !cheats; ui.helpOpen = cheats;
            store.set("cheats", cheats); apply(); render(); refocusGame();
        };
        ui.sun = document.createElement("button");
        ui.sun.title = "Collect sun automatically";
        ui.sun.onclick = () => {
            autoSun = !autoSun;
            store.set("autosun", autoSun); apply(); render(); refocusGame();
        };
        bar.insertBefore(ui.cheat, bar.firstChild);
        bar.insertBefore(ui.sun, bar.firstChild);
        bar.insertBefore(ui.speed, bar.firstChild);

        ui.help = document.createElement("div");
        ui.help.id = "pvzx-help";
        ui.help.innerHTML =
            '<div class="pvzx-t">Cheat keys <button id="pvzx-x" title="Hide">✕</button></div>' +
            '<div class="pvzx-s">On the main menu</div>' +
            '<div><kbd>U</kbd> Unlock everything (all modes, Adventure done, 50,000 coins)</div>' +
            '<div class="pvzx-s">During a level</div>' +
            '<div><kbd>0</kbd> +100 sun &nbsp; <kbd>9</kbd> lots of sun</div>' +
            '<div><kbd>8</kbd> Free planting on/off (no sun, no recharge)</div>' +
            '<div><kbd>!</kbd> Win the level now</div>' +
            '<div><kbd>L</kbd> Jump to any level</div>' +
            '<div><kbd>$</kbd> +100 coins</div>' +
            '<div class="pvzx-n">Tip: use a separate player name for cheating to keep your real progress clean. Click the game first so it receives your keys.</div>';
        document.getElementById("canvas-container").appendChild(ui.help);
        ui.help.querySelector("#pvzx-x").onclick = () => { ui.helpOpen = false; render(); refocusGame(); };

        const css = document.createElement("style");
        css.textContent =
            ".pvzx-on{color:#ffd23f!important;border-color:#ffd23f!important}" +
            "#pvzx-help{display:none;position:absolute;top:44px;left:8px;width:300px;z-index:11;background:rgba(20,20,35,.94);" +
            "border:1px solid #ffd23f;border-radius:10px;padding:10px 12px;color:#ddd;font:13px/1.6 -apple-system,BlinkMacSystemFont,sans-serif}" +
            "#pvzx-help .pvzx-t{font-weight:700;color:#ffd23f;display:flex;justify-content:space-between;align-items:center}" +
            "#pvzx-help .pvzx-s{margin-top:6px;color:#aaa;font-size:12px}#pvzx-help .pvzx-n{margin-top:6px;color:#999;font-size:12px;line-height:1.4}" +
            "#pvzx-help kbd{display:inline-block;min-width:16px;text-align:center;background:#333;border:1px solid #555;border-radius:4px;padding:0 4px;color:#fff}" +
            "#pvzx-x{background:none;border:0;color:#aaa;cursor:pointer;font-size:14px}";
        document.head.appendChild(css);
        ui.helpOpen = false;
        render();

        // Apply saved settings once the game is running.
        setInterval(apply, 2000);
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
    else build();
})();
