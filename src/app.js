import { createApp, h, onMounted, onUnmounted } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import NewsDialog from './ui/NewsDialog.vue';

const router = createRouter({
    history: createMemoryHistory(),
    routes: [
        { path: '/', components: {} },
        { path: '/news', component: NewsDialog }
    ]
});

const app = createApp({
    setup() {
        const badge = document.getElementById('newsBadge');
        const openNews = () => router.replace('/news');
        // The beta maintenance screen replaces the menu and its badge.
        onMounted(() => badge?.addEventListener('click', openNews));
        onUnmounted(() => badge?.removeEventListener('click', openNews));
        return () => h(RouterView);
    }
});

function mount() {
    app.use(router);
    app.mount('#newsApp');
}

// Vite can move the bundled module into the head. Wait for the classic scripts.
if (document.readyState === 'loading' || document.readyState === 'interactive') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
} else {
    mount();
}

if (import.meta.hot) {
    import.meta.hot.accept();
    import.meta.hot.dispose(() => {
        document.removeEventListener('DOMContentLoaded', mount);
        app.unmount();
    });
}
