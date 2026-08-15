import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import App from "./App.vue";
import GalleryView from "./views/GalleryView.vue";
import ViewerView from "./views/ViewerView.vue";
// PROTOTYPE — throwaway GPU spike page (wayfinder render-perf ticket 02)
import SpikeGpuLines from "./views/SpikeGpuLines.vue";
import "./style.css";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: GalleryView },
    { path: "/view/:name?", component: ViewerView, props: true },
    { path: "/spike/gpu-lines", component: SpikeGpuLines },
  ],
});

createApp(App).use(router).mount("#app");
