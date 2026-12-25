// webview/main.ts

import { parseAsciiTab, ToneTabPlayer } from "../audio/tonePlayer";
import { renderTabToSvg } from "../renderer/svgRenderer";

const vscode = acquireVsCodeApi();
const player = new ToneTabPlayer();

let isPlaying = false;
let currentTabText = "";

window.addEventListener("DOMContentLoaded", () => {
  const playBtn = document.getElementById("playBtn") as HTMLButtonElement | null;
  const svgContainer = document.getElementById("svgContainer") as HTMLDivElement | null;

  function refreshSvg() {
    if (!svgContainer) return;
    if (!currentTabText.trim()) {
      svgContainer.innerHTML = "";
      return;
    }
    try {
      const ast = parseAsciiTab(currentTabText);
      renderTabToSvg(ast, svgContainer);
    } catch (err) {
      console.error("Failed to render SVG tab:", err);
    }
  }

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.type === "updateTab" && typeof message.text === "string") {
      currentTabText = message.text;
      if (isPlaying) {
        player.stop();
        isPlaying = false;
        if (playBtn) playBtn.textContent = "Play";
      }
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

    if (!currentTabText.trim()) {
      return;
    }

    try {
      isPlaying = true;
      playBtn.textContent = "Stop";

      const ast = parseAsciiTab(currentTabText);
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