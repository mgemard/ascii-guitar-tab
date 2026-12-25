import * as vscode from 'vscode';

export function getWebviewContent(
  webview: vscode.Webview,
  extensionUri: vscode.Uri
): string {
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'webview.js')
  );

  const nonce = getNonce();

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta http-equiv="Content-Security-Policy"
        content="
          default-src 'none';
          style-src 'unsafe-inline' ${webview.cspSource};
          script-src 'nonce-${nonce}';
        "
      />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>AsciiTab Viewer & Audio Engine</title>
      <style>
        body {
          font-family: var(--vscode-font-family);
          color: var(--vscode-editor-foreground);
          background-color: var(--vscode-editor-background);
          padding: 16px;
        }
        .controls {
          display: flex;
          gap: 10px;
          align-items: center;
          margin-bottom: 16px;
        }
        button {
          background: var(--vscode-button-background);
          color: var(--vscode-button-foreground);
          border: none;
          padding: 6px 14px;
          border-radius: 3px;
          cursor: pointer;
          font-weight: 600;
        }
        button:hover {
          background: var(--vscode-button-hoverBackground);
        }
        #svgContainer {
          border: 1px solid var(--vscode-panel-border);
          border-radius: 6px;
          padding: 16px;
          margin-bottom: 20px;
          overflow-x: auto;
        }
        .tab-header h2 {
          margin: 0 0 4px 0;
          font-size: 1.25rem;
        }
        .tab-header h2 span {
          font-weight: normal;
          opacity: 0.8;
        }
        .tab-meta {
          margin: 0 0 16px 0;
          font-size: 0.85rem;
          opacity: 0.75;
        }
        .section-title {
          font-weight: bold;
          color: var(--vscode-textLink-foreground);
          margin: 14px 0 6px 0;
          font-size: 0.95rem;
        }
        .tab-system-svg {
          display: block;
          margin-bottom: 12px;
          font-family: var(--vscode-editor-font-family, monospace);
        }
        .string-line, .bar-line {
          stroke: var(--vscode-editor-foreground);
          stroke-opacity: 0.35;
          stroke-width: 1;
        }
        .bar-line {
          stroke-opacity: 0.65;
          stroke-width: 1.5;
        }
        .string-name {
          fill: var(--vscode-editor-foreground);
          opacity: 0.7;
          font-size: 12px;
          font-weight: bold;
        }
        .chord-label {
          fill: var(--vscode-textLink-foreground);
          font-size: 13px;
          font-weight: bold;
        }
        .strum-arrow {
          fill: var(--vscode-charts-orange, #d18616);
          font-size: 13px;
          font-weight: bold;
        }
        .note-bg {
          fill: var(--vscode-editor-background);
        }
        .note-text {
          fill: var(--vscode-editor-foreground);
          font-size: 12px;
          font-weight: 600;
        }
        .harmonic-text {
          fill: var(--vscode-charts-blue, #3794ff);
          font-size: 11px;
          font-weight: bold;
        }
        .slap-text {
          fill: var(--vscode-charts-red, #f14c4c);
          font-size: 12px;
          font-weight: bold;
        }
        .legato-arc, .slide-line {
          stroke: var(--vscode-editor-foreground);
          stroke-width: 1.2;
          fill: none;
        }
      </style>
    </head>

    <body>
      <div class="controls">
        <button id="playBtn">Play</button>
      </div>

      <!-- Rendered SVG Tab -->
      <div id="svgContainer"></div>

      <script nonce="${nonce}" src="${scriptUri}"></script>
    </body>
    </html>
  `;
}

function getNonce() {
  let text = '';
  const possible =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}