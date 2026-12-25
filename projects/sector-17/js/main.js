/* ============================================================
   СЕКТОР 17: Эхо Гелиоса — точка входа.
   ============================================================ */

import { Game } from "./game.js";

function showBootError(err) {
  console.error("[Сектор 17] Ошибка запуска:", err);
  const app = document.getElementById("app");
  if (!app) return;
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:32px;background:#070a09;color:#e7e1cf;font-family:Manrope,system-ui,sans-serif;text-align:center";
  box.innerHTML = `<div style="max-width:560px"><div style="font-family:'Russo One',Impact,sans-serif;font-size:28px;letter-spacing:.06em;color:#f2ad55;margin-bottom:14px">СЕКТОР 17</div><div style="font-size:15px;line-height:1.6;color:#b9b7a8;margin-bottom:18px">Не удалось запустить игру. Обнови страницу или открой её в современном браузере (Chrome, Edge, Firefox, Safari).</div><button onclick="location.reload()" style="padding:12px 22px;border-radius:8px;border:1px solid #f2ad55;background:rgba(242,173,85,.12);color:#f2d9a4;font:inherit;cursor:pointer">Перезапустить</button><details style="margin-top:22px;text-align:left;font-family:monospace;font-size:11px;color:#8a8b80"><summary style="cursor:pointer">Технические детали</summary><pre style="white-space:pre-wrap;margin-top:8px">${String(err && err.stack || err).replace(/</g, "&lt;")}</pre></details></div>`;
  app.appendChild(box);
}

async function boot() {
  const game = new Game();
  window.__game = game;
  window.__sector17 = game;
  game.init();

  let ui = null;
  let uiReady = false;
  try {
    const mod = await import("./ui.js");
    if (mod && mod.GameUI) {
      ui = new mod.GameUI(game);
      game.attachUI(ui);
      ui.showTitle(game.hasSave());
      uiReady = true;
    } else {
      console.warn("[Сектор 17] ui.js не экспортирует GameUI");
    }
  } catch (err) {
    console.error("[Сектор 17] Не удалось загрузить интерфейс:", err);
    showBootError(err);
    return;
  }
  if (!uiReady) {
    showBootError(new Error("UI не инициализирован"));
    return;
  }

  // Автостарт и отладочные параметры (для QA/скриншотов).
  const params = new URLSearchParams(location.search);
  const auto = params.get("autostart");
  if (auto) {
    setTimeout(() => {
      try {
        if (auto === "continue" && game.hasSave()) {
          game.continueGame();
        } else {
          game.startNewGame();
        }
        setTimeout(() => {
          try {
            if (params.get("hour")) game.debugSetTime(Number(params.get("hour")));
            if (params.get("weather") && game.state) { game.state.time.weather = params.get("weather"); game.state.time.weatherName = params.get("weather"); }
            if (params.get("x") && params.get("y")) game.debugTeleport(Number(params.get("x")), Number(params.get("y")));
            if (params.get("quest")) game.debugStartQuest(params.get("quest"));
            if (params.get("give")) for (const pair of params.get("give").split(",")) { const [id, n] = pair.split(":"); game.debugGive(id, Number(n || 1)); }
            if (params.get("time")) game.debugSetTime(Number(params.get("time")));
            if (params.get("panel")) game.debugOpenPanel(params.get("panel"));
            if (params.get("emission") === "warning") game.debugEmission();
            if (params.get("damage")) game.debugDamage(Number(params.get("damage")));
            if (params.get("spawn")) { const [id, sx, sy] = params.get("spawn").split(":"); game.debugSpawn(id, sx ? Number(sx) : undefined, sy ? Number(sy) : undefined); }
          } catch (err) { console.warn("debug params", err); }
        }, 380);
      } catch (err) {
        console.error("autostart failed", err);
      }
    }, 260);
  }

  // Полезные хуки для тестирования.
  window.__sectorUI = ui;

  // PWA: установка и офлайн-старт (необязательно; тихо игнорируем ошибки).
  try {
    const swAllowed = "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1");
    if (swAllowed) {
      const register = () => {
        navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
      };
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
    }
  } catch (e) { /* ignore */ }
}

boot().catch((err) => showBootError(err));
