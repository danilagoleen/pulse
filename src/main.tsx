import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { MixerWindow } from "./views/MixerWindow";
import { VoiceWindow } from "./views/VoiceWindow";
import { listen,emitTo } from "@tauri-apps/api/event";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import "./index.css";

// Native Edit shortcuts follow the focused window. Text editing keeps
// the WebView's own undo stack; musical history lives only in Main.
if(isTauri())void listen<'undo'|'redo'>('pulse-edit-command',event=>{
  const active=document.activeElement;
  const editable=active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLInputElement && !['range','checkbox','radio','button','submit','color'].includes(active.type)) ||
    (active instanceof HTMLElement && active.isContentEditable);
  if(editable){document.execCommand(event.payload);return;}
  void emitTo('main','pulse-project-command',event.payload);
});
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isTauri() && getCurrentWebviewWindow().label==="mixer" ? <MixerWindow/> : isTauri() && getCurrentWebviewWindow().label==="voice" ? <VoiceWindow/> : <App/>}
  </React.StrictMode>,
);
