// webview/main.ts

import { parseAsciiTab, ToneTabPlayer } from "../audio/tonePlayer";
import { renderTabToSvg } from "../renderer/svgRenderer";

const vscode = acquireVsCodeApi();
const player = new ToneTabPlayer();

let isPlaying = false;

window.addEventListener("DOMContentLoaded", () => {
  const playBtn = document.getElementById("playBtn") as HTMLButtonElement | null;
  const textarea = document.getElementById("tabInput") as HTMLTextAreaElement | null;
  const svgContainer = document.getElementById("svgContainer") as HTMLDivElement | null;

  function refreshSvg() {
    if (!textarea || !svgContainer) return;
    try {
      const ast = parseAsciiTab(textarea.value);
      renderTabToSvg(ast, svgContainer);
    } catch (err) {
      console.error("Failed to render SVG tab:", err);
    }
  }

  // Initial render
  refreshSvg();

  // Live re-render when editing raw text
  textarea?.addEventListener("input", refreshSvg);

  // Receive tab content automatically if extension.ts posts it on load/edit
  window.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.type === "updateTab" && textarea) {
      textarea.value = message.text;
      refreshSvg();
    }
  });

  playBtn?.addEventListener("click", async () => {
    if (isPlaying) {
      player.stop();
      playBtn.textContent = "Play";
      isPlaying = false;
      return;
    }

    if (!textarea || !textarea.value.trim()) {
      return;
    }

    try {
      isPlaying = true;
      playBtn.textContent = "Stop";

      const ast = parseAsciiTab(textarea.value);
      await player.play(ast);
    } catch (err) {
      console.error("Failed to play tab:", err);
    } finally {
      playBtn.textContent = "Play";
      isPlaying = false;
    }
  });

  vscode.postMessage({ type: "ready" });
});
