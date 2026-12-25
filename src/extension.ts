import * as vscode from 'vscode';
import { getWebviewContent } from './renderer/webview';

interface PanelState {
  trackedDoc: vscode.TextDocument | undefined;
  ready: boolean;
}

let sidePanel: vscode.WebviewPanel | undefined;
const panelStates = new WeakMap<vscode.WebviewPanel, PanelState>();

export function activate(context: vscode.ExtensionContext) {
  console.log('AsciiTab extension activated');

  const extensionUri = context.extensionUri;

  context.subscriptions.push(
    vscode.commands.registerCommand('asciitab.openAudioPanel', () => {
      createOrShowPanel('current', context, extensionUri);
    }),
    vscode.commands.registerCommand('asciitab.openAudioPanelToSide', () => {
      createOrShowPanel('side', context, extensionUri);
    })
  );
}

function createOrShowPanel(
  location: 'side' | 'current',
  context: vscode.ExtensionContext,
  extensionUri: vscode.Uri
): vscode.WebviewPanel {
  console.log(`location ${location}`);

  // Capture before creating/revealing the webview steals focus
  const activeDoc = vscode.window.activeTextEditor?.document;
  const column =
    location === 'side'
      ? vscode.ViewColumn.Beside
      : vscode.window.activeTextEditor?.viewColumn || vscode.ViewColumn.One;

  if (location === 'current') {
    return createWebviewPanel('AsciiTab Audio', column, context, extensionUri, activeDoc);
  }

  if (sidePanel) {
    const state = panelStates.get(sidePanel);
    if (state && activeDoc) {
      state.trackedDoc = activeDoc;
    }
    sidePanel.reveal(column);
    if (state?.ready && state.trackedDoc) {
      postTab(sidePanel, state.trackedDoc);
    }
    return sidePanel;
  }

  sidePanel = createWebviewPanel('AsciiTab Audio', column, context, extensionUri, activeDoc);
  return sidePanel;
}

function postTab(panel: vscode.WebviewPanel, doc: vscode.TextDocument) {
  panel.webview.postMessage({
    type: 'updateTab',
    text: doc.getText()
  });
}

function createWebviewPanel(
  title: string,
  column: vscode.ViewColumn,
  context: vscode.ExtensionContext,
  extensionUri: vscode.Uri,
  initialDoc: vscode.TextDocument | undefined
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    'asciitabAudio',
    title,
    column,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist')]
    }
  );

  const state: PanelState = {
    trackedDoc: initialDoc,
    ready: false
  };
  panelStates.set(panel, state);

  panel.webview.html = getWebviewContent(panel.webview, extensionUri);

  const messageSub = panel.webview.onDidReceiveMessage((msg) => {
    if (msg?.type === 'ready') {
      state.ready = true;
      if (state.trackedDoc) {
        postTab(panel, state.trackedDoc);
      }
    }
  });

  const saveSub = vscode.workspace.onDidSaveTextDocument((doc) => {
    if (state.trackedDoc && doc.uri.toString() === state.trackedDoc.uri.toString()) {
      state.trackedDoc = doc;
      postTab(panel, doc);
    }
  });

  panel.onDidDispose(() => {
    messageSub.dispose();
    saveSub.dispose();
    panelStates.delete(panel);
    if (sidePanel === panel) {
      sidePanel = undefined;
    }
  });

  context.subscriptions.push(messageSub, saveSub);
  return panel;
}

export function deactivate() {}