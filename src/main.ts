import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import App from "./App.vue";
import GalleryView from "./views/GalleryView.vue";
import ViewerView from "./views/ViewerView.vue";
// PROTOTYPE — throwaway GPU spike pages (wayfinder render-perf tickets 02–04)
import SpikeGpuLines from "./views/SpikeGpuLines.vue";
import SpikeScheduling from "./views/SpikeScheduling.vue";
import "./style.css";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: GalleryView },
    { path: "/view/:name?", component: ViewerView, props: true },
    { path: "/spike/gpu-lines", component: SpikeGpuLines },
    { path: "/spike/scheduling", component: SpikeScheduling },
  ],
});

createApp(App).use(router).mount("#app");
