import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import App from "./App.vue";
import GalleryView from "./views/GalleryView.vue";
import ViewerView from "./views/ViewerView.vue";
import "./style.css";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: GalleryView },
    { path: "/view/:name?", component: ViewerView, props: true },
  ],
});

createApp(App).use(router).mount("#app");
