/// <reference types="vite/client" />

type ScriptlyDesktopRuntime = {
  apiUrl?: string;
};

declare global {
  interface Window {
    __SCRIPTLY_API_URL__?: string;
    __SCRIPTLY_DESKTOP_RUNTIME__?: ScriptlyDesktopRuntime;
  }
}

export {};
