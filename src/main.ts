import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import App from "./App.vue";
import GalleryView from "./views/GalleryView.vue";
import ViewerView from "./views/ViewerView.vue";
import { renderClient, type RenderEvent } from "./pipeline/client";
import { state } from "./state/store";
import "./style.css";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: GalleryView },
    { path: "/view/:name?", component: ViewerView, props: true },
  ],
});

createApp(App).use(router).mount("#app");

// Perf-gate bridge (bun run test:render, dev server only): the headed harness
// correlates input timing against render-client events and worker GPU submits.
// exportPng additionally serves `bun run og` (full-res render through the
// existing export path, no download UI).
declare global {
  interface Window {
    __pf?: {
      renderEvents: () => RenderEvent[];
      stats: () => Promise<{ submits: number }>;
      exportPng: () => Promise<Blob>;
    };
  }
}
if (import.meta.env.DEV) {
  window.__pf = {
    renderEvents: () => renderClient.renderEvents(),
    stats: () => renderClient.stats(),
    exportPng: () => renderClient.exportPng(state.config),
  };
}
