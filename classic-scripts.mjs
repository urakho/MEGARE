const scripts = [
    "src/game-loading.js?v=2",
    "src/pause-menu.js?v=2",
    "src/terrain.js?v=3.5.14",
    "src/mode-map.js",
    "src/admin.js",
    "src/container-art.js?v=2",
    "src/profile-background-art.js?v=2",
    "src/title-art.js",
    "src/emblem-art.js",
    "src/league-background-art.js",
    "src/progression-art.js?v=10",
    "src/main.js?v=3.5.30",
    "src/cosmetic-shop.js?v=2",
    "src/mechs.js",
    "src/rank.js?v=3.4.3",
    "src/tanks.js?v=3.3.5",
    "src/tank-road.js?v=3.4.4",
    "src/league-rewards.js?v=3",
    "src/physics.js?v=3.3.6",
    "src/bot.js?v=3.8.3",
    "src/win-lose.js?v=3",
    "src/mapeditor.js?v=3.5.5",
    "src/ui-icons.js?v=2"
];

export function classicScripts(developerTools) {
    return scripts.filter(url => developerTools || url !== 'src/admin.js');
}
