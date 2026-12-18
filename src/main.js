/**
 * КЛАССИЧЕСКИЕ ТАНКИ С ПРОЦЕДУРНЫМИ СТЕНАМИ
 * Логика: Генерация длинных препятствий с проверкой путей
 */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
// Display size — fill the window
let DISPLAY_W = window.innerWidth, DISPLAY_H = window.innerHeight;
canvas.width = DISPLAY_W;
canvas.height = DISPLAY_H;
canvas.style.width = '100vw';
canvas.style.height = '100vh';
canvas.style.position = 'fixed';
canvas.style.top = '0';
canvas.style.left = '0';
function resizeGameCanvas() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (canvas.width === width && canvas.height === height &&
        DISPLAY_W === width && DISPLAY_H === height) return;
    DISPLAY_W = width;
    DISPLAY_H = height;
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
}
window.addEventListener('resize', resizeGameCanvas);
// World size (can be larger than display for big maps like War)
let worldWidth = DISPLAY_W, worldHeight = DISPLAY_H;

// Command input element
const commandInput = document.getElementById('commandInput');
const commandModal = document.getElementById('commandModal');

// Глобальное состояние
const keys = {};
let objects = [];
let particles = [];
let bullets = [];
let flames = [];
let soundWaves = [];
let illusions = [];
let electricRays = [];  // Electric chain lightning beams
let novaZones = [];  // Active nova damage zones (center, radius, life, ownerTeam)
let enemies = [];
let allies = [];
let playerDrones = []; // Active combat drones (robot tank ultimate)
let enemyDrones = []; // Combat drones spawned by enemy robot tanks
let medicalZones = []; // Healing zones from medical tank ability
let buratinoBarrages = []; // Rocket barrage projectiles (buratino ultimate)
let musicalSoundWaves = []; // Sound ricochet projectiles (musical tank ultimate)
let mines = [];        // Placed landmines (landmine tank)
let kamikazeGhosts = []; // Death ghosts from Kamikaze passive
let gameState = 'menu';
let menuSpectator = null;
let menuBattleEndsAt = 0;
let menuBattleStartedAt = 0;
let menuBattleLastAction = 0;
const menuBattlePositions = new Map();
const menuObserver = { x: -500, y: -500, w: 38, h: 38, hp: 0, alive: false, team: 0 };
let menuMusic = new Audio('music/main-menu.wav');
menuMusic.loop = true;
menuMusic.volume = 0.5;
let fightMusic = new Audio('music/mp3/fight.mp3');
fightMusic.loop = true;
fightMusic.volume = 0.5;
let duelMusic = new Audio('music/mp3/duel.mp3');
duelMusic.loop = true;
duelMusic.volume = 0.5;
let teamMusic = new Audio('music/mp3/team.mp3');
teamMusic.loop = true;
teamMusic.volume = 0.5;
let tankMusic = new Audio('music/mp3/tank.mp3');
tankMusic.loop = true;
tankMusic.volume = 0.5;
let exfightMusic = new Audio('music/mp3/exfight.mp3');
exfightMusic.loop = true;
exfightMusic.volume = 0.5;
let bossMusic = new Audio('music/mp3/boss.mp3');
bossMusic.loop = true;
bossMusic.volume = 0.5;
let angryBossMusic = new Audio('music/mp3/angryboss.mp3');
angryBossMusic.loop = true;
angryBossMusic.volume = 0.5;
let currentMode = 'menu';
window.currentMode = currentMode;
let duelState = null;
let battleSessionId = 0;
let trophyLossBattleId = null;

// Battle metrics tracking
let gameStartTime = null;
let playerDamageTaken = 0;
let playerMaxHpAtStart = 0;
let battleEnemyCount = 0;

// Throttling AI counters
let globalPathBudget = 0;
let allyPathReserve = 0;
const MAX_PATH_BUDGET = 2; // max A* searches per frame
const MAX_PATH_BUDGET_ONEVSALL = 1; // reduced for one vs all mode
// Показать отладочные линии AI (true — показать отладочные трассы)
const SHOW_AI_DEBUG = false;

// Навигационная сетка для A* (перестраивается при перемещении ящиков)
let navGrid = null;
let navCols = 0, navRows = 0, navCell = 25;
// Размер агента, используемый при построении безопасных ячеек
let navAgentW = 38, navAgentH = 38;
let navNeedsRebuild = true;

// Boss Fight mode: active meteors array
let bossMeteors = [];

// God mode: makes tank invincible with 100000 HP and 1000 damage
let godMode = false;

// Глобальная перезарядка в тиках (1 тик = 1/60s)
const FIRE_COOLDOWN = 20; // ~333ms at 60fps
// Базовая вероятность успешного уклонения AI (0..1)
const DODGE_BASE_ACCURACY = 0.8;

// ─── Profile (multi-account) system ──────────────────────────────────────────
// All per-profile data is stored under localStorage key 'megare_profiles'
// (an array of profile objects) and 'megare_activeProfile' (index).
// The legacy flat keys (tankCoins, etc.) are automatically migrated into
// profile 0 on first load.

const PROFILE_SAVE_KEYS = [
    'tankCoins','tankTokens','tankGems','tankParts','tankTrophies',
    'tankClaimedRewards','tankUnlockedTanks','tankUpgrades',
    'tankTrophiesData','tankSelected','achievementData','tankDevUnlocked',
    'tankAvatarUnlocks','tankBackgroundUnlocks','tankPromoUsed','tankSelectedAvatars',
    'playerTitle','playerTitleUnlocks','pendingFreeContainers','cosmeticShop','tankRoadProgress','secretLeagueVisible','inhumanLeagueVisible','megareAlphaRewardV2'
];

const COSMETIC_SHOP_TITLES = {
    'shop-collector': { name: 'Коллекционер', color: '#e6bf58' },
    'shop-iron-commander': { name: 'Железный командир', color: '#b9d0db' },
    'shop-battle-veteran': { name: 'Ветеран сражений', color: '#e9a66a' },
    'shop-steel-ghost': { name: 'Стальной призрак', color: '#9cdbda' },
    'shop-arena-legend': { name: 'Легенда арены', color: '#cf9cff' },
    'shop-front-storm': { name: 'Гроза фронта', color: '#e86a58' },
    'shop-border-keeper': { name: 'Хранитель рубежа', color: '#8bcd9d' },
    'shop-armored-fist': { name: 'Броневой кулак', color: '#caa776' },
    'shop-vanguard': { name: 'Командир авангарда', color: '#e4c56a' },
    'shop-ash-marshal': { name: 'Пепельный маршал', color: '#d4a38d' },
    'shop-night-scout': { name: 'Ночной разведчик', color: '#8fb8dc' },
    'shop-unbroken': { name: 'Неукротимый', color: '#e59776' },
    'shop-fortress-guard': { name: 'Защитник крепости', color: '#b9c5a1' },
    'shop-trophy-hunter': { name: 'Охотник за трофеями', color: '#e6c16c' },
    'shop-wasteland-guard': { name: 'Страж пустошей', color: '#c4ab82' },
    'shop-last-bastion': { name: 'Последний бастион', color: '#c0d4db' },
    'shop-armor-master': { name: 'Повелитель брони', color: '#b9b4d9' },
    'shop-frost-patrol': { name: 'Ледяной дозор', color: '#a0dbf0' },
    'shop-steel-storm': { name: 'Стальной шторм', color: '#9ebad1' },
    'shop-desert-storm': { name: 'Гроза пустыни', color: '#e6b87d' }
};
window.COSMETIC_SHOP_TITLES = COSMETIC_SHOP_TITLES;

// Atmospheric titles unlocked at 8000 trophies per tank
const TANK_ATMOSPHERIC_TITLES = {
    normal:      { name: 'Выживший',                           color: '#9b59b6' },
    fire:        { name: 'Испепелитель',                       color: '#ff4500' },
    ice:         { name: 'Вечная Мерзлота',                    color: '#00cfff' },
    electric:    { name: 'Грозовой Удар',                      color: '#f1c40f' },
    plasma:      { name: 'Плазменный Убийца',                  color: '#bf00ff' },
    toxic:       { name: 'Доктор Яд',                          color: '#39d353' },
    egyptian:    { name: 'Владыка',                            color: '#c9a227' },
    mine:        { name: 'Минное Поле',                        color: '#e74c3c' },
    mirror:      { name: 'Отражение Гнева',                    color: '#b0c4de' },
    time:        { name: 'Хронолог',                           color: '#00bcd4' },
    imitator:    { name: 'Мимик II порядка',                   color: '#ab47bc' },
    robot:       { name: 'Боевой Разум',                       color: '#1e88e5' },
    roman:       { name: 'Центурион',                          color: '#d4af37' },
    spartan:     { name: 'Однажды в Фермопильском ущелье...', color: '#8b4513' },
    illuminat:   { name: 'Всевидящее Oкo',                     color: '#f0e130' },
    machinegun:  { name: 'Шквал',                              color: '#ff6600' },
    buckshot:    { name: 'Картечник',                          color: '#cd7f32' },
    waterjet:    { name: 'Цунами',                             color: '#006994' },
    buratino:    { name: 'Буря Огня',                          color: '#ff3300' },
    air:         { name: 'Торнадо',                            color: '#87ceeb' },
    kamikaze:    { name: 'За Императора!',                     color: '#ff1744' },
    musical:     { name: 'Резонатор',                          color: '#e040fb' },
    medical:     { name: 'Военный Хирург',                     color: '#2ecc71' },
    pyro:        { name: 'Пироманьяк',                         color: '#ff6347' },
    burovoy:     { name: 'Бури, Детка! Бури!',                 color: '#a0522d' },
    mechDiy:     { name: 'Механический Страж',                 color: '#607d8b' },
    mechShield:  { name: 'Энергетическая Стена',               color: '#3f51b5' },
    mechRocket:  { name: 'Гранатомётчик',                      color: '#ff5722' },
    kvant:       { name: 'Квантовое Разрушение',                color: '#00e5ff' },
    myasnoy:     { name: 'Что это такое?',                     color: '#cc2020' },
};
window.TANK_ATMOSPHERIC_TITLES = TANK_ATMOSPHERIC_TITLES;

// Trophies threshold for unique tank title
const TANK_TITLE_TROPHY_THRESHOLD = 8000;

function _profilesLoad() {
    try { return JSON.parse(localStorage.getItem('megare_profiles') || 'null'); } catch(e) { return null; }
}
function _profilesSave(profiles) {
    try { localStorage.setItem('megare_profiles', JSON.stringify(profiles)); } catch(e) {}
}
function _getActiveIdx() {
    const v = parseInt(localStorage.getItem('megare_activeProfile'));
    return isNaN(v) ? 0 : v;
}
function _setActiveIdx(idx) {
    localStorage.setItem('megare_activeProfile', idx);
}

// Build a snapshot of the current flat keys as a profile data object
function _snapshotCurrentData() {
    const snap = {};
    for (const k of PROFILE_SAVE_KEYS) {
        const v = localStorage.getItem(k);
        if (v !== null) snap[k] = v;
    }
    return snap;
}

// Restore flat keys from a profile data object
function _restoreProfileData(data) {
    for (const k of PROFILE_SAVE_KEYS) {
        if (data && data[k] !== undefined && data[k] !== null) {
            localStorage.setItem(k, data[k]);
        } else {
            localStorage.removeItem(k);
        }
    }
    // Ensure tankTrophies is a number
    const trophiesStr = localStorage.getItem('tankTrophies');
    if (!trophiesStr || isNaN(parseInt(trophiesStr))) {
        localStorage.setItem('tankTrophies', '0');
    }
    // Ensure tankTrophiesData is valid JSON
    const trophiesData = localStorage.getItem('tankTrophiesData');
    if (!trophiesData || !trophiesData.startsWith('{')) {
        localStorage.setItem('tankTrophiesData', '{}');
    }
    try {
        JSON.parse(localStorage.getItem('tankTrophiesData'));
    } catch (e) {
        localStorage.setItem('tankTrophiesData', '{}');
    }
}

// Initialise profiles on startup: migrate legacy data if needed
(function _initProfiles() {
    let profiles = _profilesLoad();
    if (!profiles || !Array.isArray(profiles) || profiles.length === 0) {
        // First run — migrate existing flat data into profile 0
        const snap = _snapshotCurrentData();
        const name = snap['tankPlayerName'] || 'Игрок 1';
        profiles = [{ name: 'Игрок 1', avatar: '🎮', createdAt: Date.now(), data: snap }];
        _profilesSave(profiles);
        _setActiveIdx(0);
    } else {
        // Verify each profile has proper trophy data
        profiles.forEach(profile => {
            if (profile.data) {
                if (profile.data.tankTrophies === undefined || profile.data.tankTrophies === null) {
                    profile.data.tankTrophies = '0';
                }
                if (profile.data.tankTrophiesData === undefined || profile.data.tankTrophiesData === null) {
                    profile.data.tankTrophiesData = '{}';
                } else {
                    try { JSON.parse(profile.data.tankTrophiesData); }
                    catch (e) { profile.data.tankTrophiesData = '{}'; }
                }
                if (profile.data.tankSelectedAvatars === undefined || profile.data.tankSelectedAvatars === null) {
                    profile.data.tankSelectedAvatars = '{}';
                }
                if (profile.background && profile.background !== 'default') {
                    let backgrounds;
                    try { backgrounds = JSON.parse(profile.data.tankBackgroundUnlocks || '[]'); } catch (e) { backgrounds = []; }
                    if (!Array.isArray(backgrounds)) backgrounds = [];
                    if (!backgrounds.includes(profile.background)) backgrounds.push(profile.background);
                    profile.data.tankBackgroundUnlocks = JSON.stringify(backgrounds);
                }
            }
        });
        _profilesSave(profiles);

        // CRITICAL FIX: always overwrite flat localStorage keys from the active profile.
        // This ensures that even if clearance failed on mobile before reload,
        // the correct profile data is loaded.
        const activeIdx = _getActiveIdx();
        const activeProfile = profiles[activeIdx] || profiles[0];
        if (activeProfile && activeProfile.data) {
            _restoreProfileData(activeProfile.data);
        }
    }
})();

// ── Public profile API ────────────────────────────────────────────────────────

/** Save current flat keys into the active profile slot */
window.saveActiveProfile = function() {
    if (window._isProfileSwitching) return;
    const profiles = _profilesLoad() || [];
    const idx = _getActiveIdx();
    if (!profiles[idx]) return;
    profiles[idx].data = _snapshotCurrentData();
    _profilesSave(profiles);
};

/** Switch to profile at index, persisting current first */
window.switchProfile = function(idx) {
    if (window._isProfileSwitching) return false;
    // Flush current state to in-memory first (saveProgress called by caller)
    const profiles = _profilesLoad() || [];
    if (!profiles[idx]) return false;
    
    window._isProfileSwitching = true;
    
    // Save current profile data
    const curIdx = _getActiveIdx();
    if (profiles[curIdx]) {
        profiles[curIdx].data = _snapshotCurrentData();
        _profilesSave(profiles);
    }
    // Clear ALL profile-related localStorage keys completely before restoring new profile
    for (const k of PROFILE_SAVE_KEYS) {
        localStorage.removeItem(k);
    }
    // Restore new profile with full validation
    if (profiles[idx].data) {
        _restoreProfileData(profiles[idx].data);
    } else {
        // Fallback for corrupted profiles
        localStorage.setItem('tankTrophies', '0');
        localStorage.setItem('tankTrophiesData', '{}');
    }
    _setActiveIdx(idx);
    // Hard reload bypassing bfcache (fixes mobile browsers where location.reload()
    // restores JS variable state from memory instead of re-executing scripts)
    window.location.replace(window.location.pathname + '?_p=' + Date.now());
    return true;
};

/** Create a new profile with given name and avatar */
window.createProfile = function(name, avatar, background) {
    if (window._isProfileSwitching) return;
    
    // Save current first BEFORE we set the flag, but we already know _isProfileSwitching is false
    const profiles = _profilesLoad() || [];
    const curIdx = _getActiveIdx();
    if (profiles[curIdx]) profiles[curIdx].data = _snapshotCurrentData();
    
    window._isProfileSwitching = true;
    
    // New blank profile — absolutely no resources, only normal tank unlocked
    const blank = { tankCoins:'0', tankTokens:'0', tankGems:'0', tankParts:'0', tankTrophies:'0',
                    tankClaimedRewards:'[]', tankUnlockedTanks:'["normal"]',
                    tankUpgrades:'{}', tankTrophiesData:'{}',
                    tankSelected:'normal', achievementData:'{}', tankDevUnlocked:'false',
                    tankAvatarUnlocks:'[]', tankBackgroundUnlocks:'[]', tankPromoUsed:'[]', tankSelectedAvatars:'{}' };
    profiles.push({ name: name || ('Игрок ' + (profiles.length + 1)), avatar: avatar || '🎮', background: background || 'default', createdAt: Date.now(), data: blank });
    _profilesSave(profiles);
    
    // Aggressive localStorage cleanup: clear ALL keys that might contain game data
    // Delete all profile-related keys
    for (const k of PROFILE_SAVE_KEYS) {
        localStorage.removeItem(k);
    }
    // Delete any remaining game data keys (backup cleanup)
    const keysToDelete = ['tankCoins', 'tankGems', 'tankParts', 'tankTrophies', 'tankClaimedRewards',
                          'tankUnlockedTanks', 'tankUpgrades', 'tankTrophiesData', 'tankSelected', 
                          'achievementData', 'tankDevUnlocked', 'tankAvatarUnlocks', 'tankPromoUsed',
                          'tankSelectedAvatars', 'containerQueue', 'savedMapName', 'savedMapData'];
    keysToDelete.forEach(k => localStorage.removeItem(k));
    
    // Verify cleanup worked
    for (const k of PROFILE_SAVE_KEYS) {
        if (localStorage.getItem(k) !== null) {
            localStorage.removeItem(k);
        }
    }
    
    // Now restore ONLY blank profile data for new profile
    const newIdx = profiles.length - 1;
    for (const k of PROFILE_SAVE_KEYS) {
        if (blank[k] !== undefined) {
            localStorage.setItem(k, blank[k]);
        }
    }
    _setActiveIdx(newIdx);
    
    // Save profiles one more time to ensure it's saved
    _profilesSave(profiles);
    
    // Hard reload bypassing bfcache (fixes mobile browsers)
    window.location.replace(window.location.pathname + '?_p=' + Date.now());
};

/** Edit profile name and/or avatar at index */
window.editProfile = function(idx, newName, newAvatar, background) {
    const profiles = _profilesLoad() || [];
    if (!profiles[idx]) return;
    if (newName && newName.trim()) profiles[idx].name = newName.trim();
    if (newAvatar)               profiles[idx].avatar = newAvatar;
    if (background)              profiles[idx].background = background;
    _profilesSave(profiles);
};

/** Rename profile at index (kept for backwards compat) */
window.renameProfile = function(idx, newName) {
    window.editProfile(idx, newName, null);
};

/** Delete profile at index (cannot delete if only one left) */
window.deleteProfile = function(idx) {
    if (window._isProfileSwitching) return false;
    const profiles = _profilesLoad() || [];
    if (profiles.length <= 1) return false;
    window._isProfileSwitching = true;
    const curIdx = _getActiveIdx();
    profiles.splice(idx, 1);
    _profilesSave(profiles);
    // Switch to profile 0 (or last remaining) and reload
    const nextIdx = Math.min(0, profiles.length - 1);
    _restoreProfileData(profiles[nextIdx].data);
    _setActiveIdx(nextIdx);
    // Hard reload bypassing bfcache (fixes mobile browsers)
    window.location.replace(window.location.pathname + '?_p=' + Date.now());
    return true;
};

/** Get list of profiles for display: [{name, avatar, trophies, idx, active}] */
window.getProfileList = function() {
    const profiles = _profilesLoad() || [];
    const activeIdx = _getActiveIdx();
    return profiles.map((p, i) => {
        // Ensure profile data is present and has trophy info
        if (!p.data) {
            p.data = { tankTrophies: '0', tankTrophiesData: '{}' };
        }
        return {
            idx: i,
            name: p.name,
            avatar: p.avatar || '🎮',
            background: p.background || 'default',
            backgroundUnlocks: (() => { try { const items = JSON.parse(p.data.tankBackgroundUnlocks || '[]'); return Array.isArray(items) ? items : []; } catch (e) { return []; } })(),
            trophies: parseInt((p.data.tankTrophies) || '0') || 0,
            active: i === activeIdx,
            createdAt: p.createdAt || 0
        };
    });
};

/** Get active profile index */
window.getActiveProfileIdx = function() { return _getActiveIdx(); };

/** Get active profile name */
window.getActiveProfileName = function() {
    const profiles = _profilesLoad() || [];
    const idx = _getActiveIdx();
    return (profiles[idx] && profiles[idx].name) || 'Игрок';
};
// ─────────────────────────────────────────────────────────────────────────────

// Глобальная валюта
let coins = parseInt(localStorage.getItem('tankCoins')) || 0;
let tokens = Math.max(0, parseInt(localStorage.getItem('tankTokens'), 10) || 0);
const VICTORY_TOKEN_REWARDS = { single: 10, team: 15, duel: 5, onevsall: 25, bossfight: 100 };
const BATTLE_TROPHY_REWARDS = {
    single: { win: 5, bonus: 2, loss: 1 },
    duel: { win: 2, bonus: 1, loss: 1 },
    team: { win: 8, bonus: 3, loss: 3 },
    onevsall: { win: 20, bonus: 5, loss: 5 },
    bossfight: { win: 40, bonus: 10, loss: 15 }
};
const BOSS_BONUS_TOKENS = 35;
const CONTAINER_TOKEN_PRICES = { mini: 10, bronze: 40, glitch: 180, legendary: 220, mythic: 380, omega: 650, alpha: 2000, mechParts: 180 };
function awardVictoryTokens(mode, bonus = false) {
    tokens += bonus ? BOSS_BONUS_TOKENS : (VICTORY_TOKEN_REWARDS[mode] || 0);
}

function awardVictoryTrophies(mode, bonus = false) {
    if (window._customMapActive) return;
    const rewards = BATTLE_TROPHY_REWARDS[mode];
    if (!rewards) return;
    const amount = bonus ? rewards.bonus : rewards.win;
    trophies += amount;
    addIndividualTankTrophies(tankType, amount);
}

let gems = parseInt(localStorage.getItem('tankGems')) || 0;
// Новая валюта: детали (пока недоступны в наградах)
let parts = parseInt(localStorage.getItem('tankParts')) || 0;
// Developer commands unlock flag — managed by src/admin.js (devCommandsUnlocked is declared there)

// ─── Tank characteristic upgrades ────────────────────────────────────────────
// Structure: { [tankType]: { hp: 0-3, dmg: 0-3, spd: 0-3 } }
let tankUpgrades = JSON.parse(localStorage.getItem('tankUpgrades') || '{}');
function getTankUpgrade(type, stat) {
    return (tankUpgrades[type] && tankUpgrades[type][stat]) || 0;
}
function saveTankUpgrades() {
    if (window._isProfileSwitching) return;
    localStorage.setItem('tankUpgrades', JSON.stringify(tankUpgrades));
    if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
}
// Returns damage multiplier for the player's current tank type
// lvl 0→1.0, lvl 1→1.1, lvl 2→1.3, lvl 3→1.6
const DMG_MULT_TABLE = [1.0, 1.1, 1.3, 1.6];
function getPlayerDmgMult() {
    const type = typeof tankType !== 'undefined' ? tankType : 'normal';
    return DMG_MULT_TABLE[getTankUpgrade(type, 'dmg')] || 1.0;
}
// Speed increments per upgrade level: level1 +0.2, level2 +0.2, level3 +0.3
const SPEED_INCREMENTS = [0.2, 0.2, 0.3];
function getTankSpeedBonus(type) {
    const lvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade(type, 'spd') : 0;
    let sum = 0;
    for (let i = 0; i < lvl; i++) sum += (SPEED_INCREMENTS[i] || 0);
    return parseFloat(sum.toFixed(2));
}
// ─────────────────────────────────────────────────────────────────────────────

let trophies = parseInt(localStorage.getItem('tankTrophies')) || 0;
let claimedRewards = JSON.parse(localStorage.getItem('tankClaimedRewards')) || [];

// Trophy Road Rewards
const trophyRoadRewards = [
    { trophies: 0, type: 'start', reward: 'Старт', claimed: false },
    { trophies: 5, type: 'container', level: 'mini', reward: 'Мини-контейнер', claimed: false },
    { trophies: 10, type: 'coins', amount: 150, reward: '150 монет', claimed: false },
    { trophies: 15, type: 'container', level: 'mini', reward: 'Мини-контейнер', claimed: false },
    { trophies: 20, type: 'container', level: 'normal', reward: 'Обычный контейнер', claimed: false },
    { trophies: 25, type: 'gems', amount: 5, reward: '5 гемов', claimed: false },
    { trophies: 30, type: 'gems', amount: 10, reward: '10 гемов', claimed: false },
    { trophies: 40, type: 'coins', amount: 250, reward: '250 монет', claimed: false },
    { trophies: 50, type: 'container', level: 'normal', reward: 'Обычный контейнер', claimed: false },
    { trophies: 60, type: 'container', level: 'mini', reward: 'Мини-контейнер', claimed: false },
    { trophies: 70, type: 'gems', amount: 10, reward: '10 гемов', claimed: false },
    { trophies: 80, type: 'container', level: 'normal', reward: 'Обычный контейнер', claimed: false },
    { trophies: 90, type: 'gems', amount: 15, reward: '15 гемов', claimed: false },
    { trophies: 100, type: 'container', level: 'super', reward: 'Супер-контейнер', claimed: false },
    { trophies: 125, type: 'tank', tank: 'ice', compensation: 100, reward: 'Ледяной танк', claimed: false },
    { trophies: 150, type: 'coins', amount: 400, reward: '400 монет', claimed: false },
    { trophies: 175, type: 'container', level: 'normal', reward: 'Обычный контейнер', claimed: false },
    { trophies: 200, type: 'gems', amount: 25, reward: '25 гемов', claimed: false },
    { trophies: 250, type: 'containers', level: 'normal', amount: 2, reward: '2 обычных контейнера', claimed: false },
    { trophies: 300, type: 'container', level: 'super', reward: 'Супер-контейнер', claimed: false },
    { trophies: 350, type: 'coins', amount: 600, reward: '600 монет', claimed: false },
    { trophies: 400, type: 'choice', options: ['machinegun', 'buckshot'], reward: 'Пулеметный или Дробовой на выбор', claimed: false },
    { trophies: 450, type: 'gems', amount: 40, reward: '40 гемов', claimed: false },
    { trophies: 500, type: 'container', level: 'omega', reward: 'Омега-контейнер', claimed: false },
    { trophies: 575, type: 'container', level: 'super', reward: 'Супер-контейнер', claimed: false },
    { trophies: 650, type: 'coins', amount: 800, reward: '800 монет', claimed: false },
    { trophies: 725, type: 'gems', amount: 50, reward: '50 гемов', claimed: false },

    // 🔴 Этап истины (800–1200)
    { trophies: 900, type: 'coins', amount: 1000, reward: '1000 монет', claimed: false },
    { trophies: 1000, type: 'container', level: 'omega', reward: 'Омега-контейнер', claimed: false },
    { trophies: 1100, type: 'container', level: 'super', reward: 'Супер-контейнер', claimed: false },
    { trophies: 1200, type: 'coins', amount: 1200, reward: '1200 монет', claimed: false },

    // ⚫ Этап легенд
    { trophies: 1350, type: 'gems', amount: 75, reward: '75 гемов', claimed: false },
    { trophies: 1500, type: 'choice', options: ['time', 'imitator'], reward: 'Временной или Имитатор на выбор', claimed: false },
    { trophies: 1650, type: 'coins', amount: 1000, reward: '1000 монет', claimed: false },
    { trophies: 1800, type: 'coins', amount: 3000, reward: '3000 монет', claimed: false }
];
// League boundaries also protect progress when a reward has not been claimed.
const TROPHY_LEAGUES = [
    { id: 0, base: 0, name: 'Без лиги', color: '#9eacb5' },
    { id: 12, base: 100, name: 'Новичок', color: '#9aaa81' },
    { id: 13, base: 400, name: 'Любитель', color: '#6eaca6' },
    { id: 14, base: 900, name: 'Ученик', color: '#809bcc' },
    { id: 1, base: 1600, name: 'Бронза', color: '#cd8a53' },
    { id: 2, base: 2500, name: 'Серебро', color: '#c2d0dc' },
    { id: 3, base: 3500, name: 'Золото', color: '#efc75e' },
    { id: 6, base: 5000, name: 'Платина', color: '#b6e4d6' },
    { id: 4, base: 6500, name: 'Сапфир', color: '#568fed' },
    { id: 5, base: 8000, name: 'Алмаз', color: '#72d8e5' },
    { id: 10, base: 10000, name: 'Слава MEGARE', color: '#f4db87' },
    { id: 11, base: 50000, name: 'Секретная', color: '#c35b70', revealAt: 20000, discoveryKey: 'secretLeagueVisible' },
    { id: 15, base: 100000, name: 'Нечеловеческая', color: '#beb0cb', revealAt: 80000, discoveryKey: 'inhumanLeagueVisible' }
];
function getTrophyLeague(count) {
    return TROPHY_LEAGUES.reduce((current, league) => count >= league.base ? league : current, TROPHY_LEAGUES[0]);
}
function isTrophyLeagueVisible(league) {
    return !league.discoveryKey || trophies >= league.revealAt || localStorage.getItem(league.discoveryKey) === 'true';
}
function getVisibleTrophyLeagues() {
    return TROPHY_LEAGUES.filter(isTrophyLeagueVisible);
}
function isTrophyRewardVisible(reward) {
    return !reward.retired && isTrophyLeagueVisible(getTrophyLeague(reward.trophies));
}

// Existing reward indices stay stable for older profiles.
[
    [2000, 'glitch'], [2250, 'mechParts'],
    [2500, 'omega'], [2750, 'mythic'],
    [3000, 'glitch'], [3250, 'omega'],
    [3500, 'alpha'], [3750, 'mechParts'],
    [4000, 'mythic'], [4250, 'glitch'],
    [4500, 'omega'], [4750, 'mythic'],
    [5000, 'alpha'], [5250, 'mechParts'],
    [5500, 'omega'], [5750, 'glitch'],
    [6000, 'mythic'], [6250, 'omega'],
    [6500, 'alpha'], [6750, 'glitch'],
    [7000, 'omega'], [7250, 'mechParts'],
    [7500, 'mythic'], [7750, 'omega'],
    [8000, 'alpha'], [8250, 'glitch'],
    [8500, 'omega'], [8750, 'mechParts'],
    [9000, 'alpha'], [9250, 'mythic'],
    [9500, 'omega'], [9750, 'glitch'],
    [10000, 'alpha']
].forEach(([count, level]) => {
    const labels = { glitch: 'Глитч-контейнер', mechParts: 'Контейнер деталей', omega: 'Омега-контейнер', mythic: 'Мифический контейнер', alpha: 'Альфа-контейнер' };
    trophyRoadRewards.push({ trophies: count, type: 'container', level, reward: labels[level] });
});
// Additional resource rewards retain stable indices across saved profiles.
for (let count = 2125; count < 10000; count += 250) {
    const gemsReward = count % 500 === 125;
    trophyRoadRewards.push({ trophies: count, type: gemsReward ? 'gems' : 'coins', amount: gemsReward ? 30 : 1000, reward: gemsReward ? '30 гемов' : '1000 монет' });
}
function addLeagueReward(league) {
    trophyRoadRewards.push({ trophies: league.base, type: 'league', leagueId: league.id, reward: 'Уникальные иконка и фон — ' + league.name });
}
// Keep old slots and trophy floors for profiles that already claimed them.
const previousLeagueThresholds = [0, 100, 400, 900, 1600, 2500, 3500, 5000, 6500, 8000, 10000, 50000];
for (let id = 1; id < previousLeagueThresholds.length; id++) {
    const base = previousLeagueThresholds[id];
    const league = TROPHY_LEAGUES.find(item => item.id === id && item.base === base);
    if (league) addLeagueReward(league);
    else trophyRoadRewards.push({ trophies: base, type: 'league', retired: true });
}
const megareAlphaReward = trophyRoadRewards.find(reward => reward.trophies === 10000 && reward.level === 'alpha');
Object.assign(megareAlphaReward, { type: 'containers', amount: 3, reward: '3 альфа-контейнера' });
// Append rewards so saved claim indices from earlier versions stay unchanged.
[
    { trophies: 2200, type: 'choice', options: ['medical', 'musical'], reward: 'Медицинский или Музыкальный танк на выбор' },
    { trophies: 4000, type: 'choice', options: ['robot', 'egyptian'], reward: 'Танк-робот или Танк-фараон на выбор' },
    { trophies: 6000, type: 'choice', options: ['electric', 'burovoy'], reward: 'Электрический или Буровой танк на выбор' },
    { trophies: 8500, type: 'choice', options: ['illuminat', 'plasma'], reward: 'Иллюминат или Плазменный танк на выбор' },
    ...[[750, 50], [2000, 100], [4000, 150], [6500, 200], [9000, 300]].map(([trophies, amount]) =>
        ({ trophies, type: 'tokens', amount, reward: `${amount} жетонов` })),
    { trophies: 1200, type: 'avatar', avatar: 'new-icon:rare-helmet', reward: 'Иконка профиля «Бронешлем»' },
    { trophies: 3000, type: 'avatar', avatar: 'new-icon:rare-hawk', reward: 'Иконка профиля «Боевой орёл»' },
    { trophies: 5500, type: 'avatar', avatar: 'new-icon:unique-wolf', reward: 'Иконка профиля «Бронированный волк»' },
    { trophies: 8000, type: 'avatar', avatar: 'new-icon:animated-phoenix', reward: 'Иконка профиля «Солнечный феникс»' }
].forEach(reward => trophyRoadRewards.push(reward));
for (const league of TROPHY_LEAGUES) {
    if (league.id && previousLeagueThresholds[league.id] !== league.base) addLeagueReward(league);
}
// Append late-game milestones after all existing claim slots.
[
    { trophies: 10500, type: 'coins', amount: 4000, reward: '4000 монет' },
    { trophies: 11000, type: 'container', level: 'mechParts', reward: 'Контейнер деталей' },
    { trophies: 11500, type: 'gems', amount: 75, reward: '75 гемов' },
    { trophies: 12000, type: 'tokens', amount: 350, reward: '350 жетонов' },
    { trophies: 12500, type: 'containers', level: 'omega', amount: 2, reward: '2 омега-контейнера' },
    { trophies: 13000, type: 'coins', amount: 6000, reward: '6000 монет' },
    { trophies: 13500, type: 'gems', amount: 100, reward: '100 гемов' },
    { trophies: 14000, type: 'containers', level: 'mythic', amount: 2, reward: '2 мифических контейнера' },
    { trophies: 14500, type: 'tokens', amount: 500, reward: '500 жетонов' },
    { trophies: 15000, type: 'containers', level: 'alpha', amount: 4, reward: '4 альфа-контейнера' },
    { trophies: 50000, type: 'containers', level: 'alpha', amount: 5, reward: '5 альфа-контейнеров' },
    { trophies: 60000, type: 'gems', amount: 300, reward: '300 гемов' },
    { trophies: 70000, type: 'containers', level: 'mechParts', amount: 4, reward: '4 контейнера деталей' },
    { trophies: 80000, type: 'tokens', amount: 1200, reward: '1200 жетонов' },
    { trophies: 90000, type: 'containers', level: 'alpha', amount: 6, reward: '6 альфа-контейнеров' },
    { trophies: 100000, type: 'containers', level: 'alpha', amount: 8, reward: '8 альфа-контейнеров' },
    { trophies: 105000, type: 'coins', amount: 25000, reward: '25000 монет' },
    { trophies: 110000, type: 'containers', level: 'mechParts', amount: 6, reward: '6 контейнеров деталей' },
    { trophies: 115000, type: 'gems', amount: 500, reward: '500 гемов' },
    { trophies: 120000, type: 'tokens', amount: 2000, reward: '2000 жетонов' },
    { trophies: 125000, type: 'containers', level: 'alpha', amount: 10, reward: '10 альфа-контейнеров' }
].forEach(reward => trophyRoadRewards.push(reward));
// Unlocked tanks list
let unlockedTanks = JSON.parse(localStorage.getItem('tankUnlockedTanks')) || ['normal'];

// Initialize claimed rewards on game load
function initializeTrophySystem() {
    claimedRewards = JSON.parse(localStorage.getItem('tankClaimedRewards')) || [];
    checkTrophyRewards();
}

const tankGemPrices = {
    'normal': 0,
    'ice': 500,       // Эпический
    'machinegun': 150,// Редкий
    'buckshot': 150,  // Редкий
    'pyro': 150,      // Редкий
    'air': 150,       // Редкий
    'spartan': 300,   // Сверхредкий
    'fire': 300,      // Сверхредкий
    'waterjet': 300,  // Сверхредкий
    'mine': 300,      // Сверхредкий
    'buratino': 500,  // Эпический
    'medical': 500,   // Эпический
    'musical': 500,   // Эпический
    'toxic': 650,     // Легендарный
    'mirror': 650,    // Легендарный
    'egyptian': 650,  // Легендарный
    'illuminat': 800, // Мифический
    'plasma': 800,    // Мифический
    'burovoy': 800,   // Мифический
    'time': 800,      // Хроматический
    'imitator': 800,  // Имитатор (same tier as Time)
    'electric': 800,  // Электрический (Шаровая молния с цепочкой хит)
    'robot': 650,     // Легендарный (Рельсотрон + дроны)
    'roman': 800,     // Хроматический
    'kvant': 800,        // Хроматический
    'kamikaze': 400,   // Лимитированный
    'myasnoy':  500    // Лимитированный
};

// Функция для определения минимального уровня трофеев (последняя полученная награда)
function getMinimumTrophyLevel() {
    let maxClaimedLevel = getTrophyLeague(trophies).base;
    for (const rewardIndex of claimedRewards) {
        const reward = trophyRoadRewards[rewardIndex];
        if (reward && reward.trophies > maxClaimedLevel) {
            maxClaimedLevel = reward.trophies;
        }
    }
    return maxClaimedLevel;
}

// Функция для безопасного снятия глобальных трофеев (с защитой от опускания ниже полученных наград)
function loseTrophies(amount = 1) {
    if (window._isProfileSwitching) return;
    const minLevel = getMinimumTrophyLevel();
    const newTrophyCount = Math.max(minLevel, trophies - amount);
    let changed = false;
    
    if (newTrophyCount < trophies) {
        trophies = newTrophyCount;
        changed = true;
        console.log(`Трофеи снижены до ${trophies} (минимум: ${minLevel})`);
    }
    
    if (loseIndividualTankTrophies(tankType, amount)) {
        changed = true;
    }
    
    if (changed) {
        saveProgress();
    }
}

// Снятие трофеев с конкретного танка (возвращает true если трофеи убавились)
function loseIndividualTankTrophies(tType, amount) {
    if (window._isProfileSwitching) return false;
    try {
        const tankTrophiesData = JSON.parse(localStorage.getItem('tankTrophiesData')) || {};
        let currentTankTrophies = tankTrophiesData[tType] || 0;
        if (window.recordTankRoadProgress) window.recordTankRoadProgress(tType, currentTankTrophies);
        let newTankTrophies = Math.max(0, currentTankTrophies - amount);
        
        if (newTankTrophies < currentTankTrophies) {
            tankTrophiesData[tType] = newTankTrophies;
            localStorage.setItem('tankTrophiesData', JSON.stringify(tankTrophiesData));
            console.log(`Танку ${tType} снято ${currentTankTrophies - newTankTrophies} трофеев (всего: ${newTankTrophies})`);
            return true;
        }
    } catch (e) {
        console.error('Error saving tank trophies:', e);
    }
    return false;
}

// Get per-tank trophies from localStorage
function getTankTrophies(tankType) {
    try {
        const tankTrophiesData = JSON.parse(localStorage.getItem('tankTrophiesData')) || {};
        return tankTrophiesData[tankType] || 0;
    } catch (e) {
        console.error('Error reading tank trophies:', e);
        return 0;
    }
}

// Migrate legacy title keys (e.g. 'ai' → 'kvant') in localStorage
(function _migrateTitleKeys() {
    const MAP = { 'ai': 'kvant' };
    try {
        let changed = false;
        const unlocks = JSON.parse(localStorage.getItem('playerTitleUnlocks') || '[]');
        const migrated = unlocks.map(k => { if (MAP[k]) { changed = true; return MAP[k]; } return k; });
        if (changed) localStorage.setItem('playerTitleUnlocks', JSON.stringify(migrated));
        const active = localStorage.getItem('playerTitle');
        if (active && MAP[active]) localStorage.setItem('playerTitle', MAP[active]);
    } catch(e) {}
})();

// Get list of unlocked tank title IDs (e.g. ['fire','egyptian'])
function _getUnlockedTitles() {
    try { return JSON.parse(localStorage.getItem('playerTitleUnlocks') || '[]'); } catch(e) { return []; }
}

// Get the atmospheric title name string for a tank type
function _getAtmosphericTitle(tankType) {
    const t = window.getTankRoadTitle?.(tankType) || window.TANK_ATMOSPHERIC_TITLES?.[tankType] || window.COSMETIC_SHOP_TITLES?.[tankType];
    return t ? t.name : null;
}
window._getAtmosphericTitle = _getAtmosphericTitle;

// Get the atmospheric title color for a tank type
function _getAtmosphericTitleColor(tankType) {
    const t = window.getTankRoadTitle?.(tankType) || window.TANK_ATMOSPHERIC_TITLES?.[tankType] || window.COSMETIC_SHOP_TITLES?.[tankType];
    return t ? t.color : '#f1c40f';
}
window._getAtmosphericTitleColor = _getAtmosphericTitleColor;

// Get label for a stored title ID (tankType key)
function _getTitleLabel(titleId) {
    if (!titleId || titleId === 'none') return '';
    const t = _getAtmosphericTitle(titleId);
    if (t) return '«' + t + '»';
    // Legacy: legend / champion title from trophy road
    if (titleId === 'legend') return '«ЛЕГЕНДА»';
    if (titleId === 'champion') return '«ЧЕМПИОН»';
    return '';
}
window._getTitleLabel = _getTitleLabel;

// Unlock the tank-specific title at 8000 trophies
function _unlockTankTitle(tankType) {
    const titleName = _getAtmosphericTitle(tankType);
    if (!titleName) return;
    const unlocked = _getUnlockedTitles();
    if (unlocked.includes(tankType)) return; // already unlocked
    unlocked.push(tankType);
    try { localStorage.setItem('playerTitleUnlocks', JSON.stringify(unlocked)); } catch(e) {}
    if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
    showNotification('👑 Звание разблокировано: «' + titleName + '»! Выберите его в профиле.', '#f1c40f', 4000);
}
window._unlockTankTitle = _unlockTankTitle;

// Restore missing titles for tanks that already reached the threshold.
function _autoUnlockExistingTitles() {
    try {
        if (localStorage.getItem('tankRoadProgress') !== null) return;
        const tankTrophiesData = JSON.parse(localStorage.getItem('tankTrophiesData') || '{}');
        const unlocked = _getUnlockedTitles();
        let changed = false;
        for (const [tt, count] of Object.entries(tankTrophiesData)) {
            if (count >= TANK_TITLE_TROPHY_THRESHOLD && !unlocked.includes(tt) && TANK_ATMOSPHERIC_TITLES[tt]) {
                unlocked.push(tt);
                changed = true;
            }
        }
        if (changed) {
            localStorage.setItem('playerTitleUnlocks', JSON.stringify(unlocked));
            if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
        }
    } catch(e) {}
}
_autoUnlockExistingTitles();
function addIndividualTankTrophies(tankType, amount) {
    if (window._isProfileSwitching) return;
    try {
        const tankTrophiesData = JSON.parse(localStorage.getItem('tankTrophiesData')) || {};
        const prevTrophies = tankTrophiesData[tankType] || 0;
        tankTrophiesData[tankType] = prevTrophies + amount;
        localStorage.setItem('tankTrophiesData', JSON.stringify(tankTrophiesData));
        console.log(`Танку ${tankType} добавлено ${amount} трофеев (всего: ${tankTrophiesData[tankType]})`);

    } catch (e) {
        console.error('Error saving tank trophies:', e);
    }
}

function loseModeTrophies() {
    if (currentMode === 'training') return;
    if (currentMode === 'trial') return; // no trophy loss on trial
    if (window._customMapActive) return; // no trophy loss on custom maps
    // A direct hit and its explosion can both report the same defeat.
    if (trophyLossBattleId === battleSessionId) return;
    trophyLossBattleId = battleSessionId;
    loseTrophies(BATTLE_TROPHY_REWARDS[currentMode]?.loss ?? 1);
}

function saveProgress() {
    if (window._isProfileSwitching) return;
    for (const league of TROPHY_LEAGUES) {
        if (league.discoveryKey && trophies >= league.revealAt && localStorage.getItem(league.discoveryKey) !== 'true') {
            localStorage.setItem(league.discoveryKey, 'true');
        }
    }
    localStorage.setItem('tankCoins', coins);
    localStorage.setItem('tankTokens', tokens);
    localStorage.setItem('tankGems', gems);
    localStorage.setItem('tankParts', parts);
    localStorage.setItem('tankUpgrades', JSON.stringify(tankUpgrades));
    localStorage.setItem('tankTrophies', trophies);
    localStorage.setItem('tankClaimedRewards', JSON.stringify(claimedRewards));
    localStorage.setItem('tankUnlockedTanks', JSON.stringify(unlockedTanks));
    // Persist into the active profile slot
    if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
}

// Camera follow flag — always on so player sees their tank
let cameraFollow = true;

// Тип танка игрока
let tankType = localStorage.getItem('tankSelected') || 'normal';

// REMOVED: triggerAntiCheat function and all anti-cheat system code
// The following 230 lines have been removed:
// - Anti-cheat visual effects (glitch overlay, falling text, scanlines, screen shake, brightness flicker)
// - Anti-cheat audio (idiotMusic playback and replay logic)
// - Anti-cheat punishment (progress wipe, localStorage clear)
// - Dev command gating logic (processDevCommand anti-cheat check)
// - Warning modal event listeners

// Placeholder for structure - removed code used to be here (lines 234-464)

// Tank HP based on type
const tankMaxHpByType = {
    'normal': 300,
    'ice': 300,
    'fire': 600,
    'buratino': 350,
    'toxic': 250,
    'plasma': 300,
    'musical': 400,
    'illuminat': 300,
    'mirror': 400,
    'egyptian': 250,
    'time': 200,
    'machinegun': 300,
    'buckshot': 350,
    'waterjet': 300,
    'imitator': 250,
    'electric': 400,
    'robot': 450,
    'medical': 275,
    'mine': 350,
    'burovoy': 700,
    'roman': 350,
    'kvant': 350,
    'pyro': 420,
    'spartan': 320,
    'kamikaze': 300,
    'air': 200,
    'myasnoy': 320,
    'boss_hell': 7500
};

function isCustomMapTankType(type) {
    return typeof type === 'string' && type !== 'boss_hell' &&
        (Object.hasOwn(tankMaxHpByType, type) || Object.hasOwn(window.mechMaxHpByType || {}, type));
}

function setTankHP(type) {
    const base = tankMaxHpByType[type] || window.mechMaxHpByType?.[type] || 300;
    const hp = base + getTankUpgrade(type, 'hp') * 50;
    tank.hp = hp;
    tank.maxHp = hp;
    return hp;
}

// Tank max speed by type
const tankMaxSpeedByType = {
    'normal': 3.2,
    'ice': 3.0,
    'fire': 2.5,
    'buratino': 2.8,
    'toxic': 3.5,
    'plasma': 3.2,
    'musical': 3.5,
    'illuminat': 3.0,
    'mirror': 3.0,
    'egyptian': 3.2,
    'time': 3.7,
    'machinegun': 3.2,
    'buckshot': 2.7,
    'waterjet': 3.2,
    'imitator': 3.5,
    'electric': 2.6,
    'robot': 2.7,
    'medical': 3.4,
    'mine': 3.1,
    'burovoy': 2.3,
    'roman': 3.0,
    'kvant': 3.0,
    'pyro': 2.75,
    'spartan': 3.0,
    'kamikaze': 3.0,
    'air': 3.4,
    'myasnoy': 3.0
};

function setTankSpeed(type) {
    const base = tankMaxSpeedByType[type] || window.mechMaxSpeedByType?.[type] || 3.2;
    const bonus = (typeof getTankSpeedBonus === 'function') ? getTankSpeedBonus(type) : ((getTankUpgrade(type, 'spd') || 0) * 0.4);
    const speed = parseFloat((base + bonus).toFixed(2));
    tank.speed = speed;
    return speed;
}

// Find free spot for spawning units (checks collision with objects and tanks)
function findFreeSpot(x, y, w, h, maxRadius = 200, step = 16, ignoreEntity = null, edgeMargin = 100) {
    // clamp initial with margin from edges
    const margin = edgeMargin;
    x = Math.max(margin, Math.min(worldWidth - w - margin, x));
    y = Math.max(margin, Math.min(worldHeight - h - margin, y));
    // quick check
    function collides(px, py) {
        const rect = { x: px, y: py, w: w, h: h };
        for (const o of objects) if (checkRectCollision(rect, o)) return true;
        const overlapsEntity = (entity) => {
            if (!entity || entity === ignoreEntity) return false;
            if (entity.alive === false) return false;
            if (entity.life !== undefined && entity.life <= 0) return false;
            return checkRectCollision(rect, entity);
        };
        if (overlapsEntity(tank)) return true;
        for (const enemy of enemies) if (overlapsEntity(enemy)) return true;
        for (const ally of allies) if (overlapsEntity(ally)) return true;
        for (const illusion of illusions) if (overlapsEntity(illusion)) return true;
        return false;
    }
    if (!collides(x, y)) return { x, y };
    // search in expanding square/spiral
    for (let r = step; r <= maxRadius; r += step) {
        for (let dx = -r; dx <= r; dx += step) {
            for (let dy of [-r, r]) {
                const nx = Math.max(margin, Math.min(worldWidth - w - margin, x + dx));
                const ny = Math.max(margin, Math.min(worldHeight - h - margin, y + dy));
                if (!collides(nx, ny)) return { x: nx, y: ny };
            }
        }
        for (let dy = -r + step; dy <= r - step; dy += step) {
            for (let dx of [-r, r]) {
                const nx = Math.max(margin, Math.min(worldWidth - w - margin, x + dx));
                const ny = Math.max(margin, Math.min(worldHeight - h - margin, y + dy));
                if (!collides(nx, ny)) return { x: nx, y: ny };
            }
        }
    }
    // fallback clamp
    const fx = Math.max(margin, Math.min(worldWidth - w - margin, x));
    const fy = Math.max(margin, Math.min(worldHeight - h - margin, y));
    if (!collides(fx, fy)) return { x: fx, y: fy };
    // if still collides, return null
    return null;
}

function sanitizeSpawnEntity(entity, maxRadius = 0, step = 16) {
    if (!entity || entity.alive === false) return;
    const radius = maxRadius > 0 ? maxRadius : Math.max(worldWidth, worldHeight);
    const safeSpot = findFreeSpot(entity.x, entity.y, entity.w || 38, entity.h || 38, radius, step, entity, 0);
    if (!safeSpot) return;
    entity.x = safeSpot.x;
    entity.y = safeSpot.y;
}

function sanitizeBattleSpawns() {
    const radius = Math.max(worldWidth, worldHeight);
    sanitizeSpawnEntity(tank, radius, 16);
    for (const unit of [...allies, ...enemies]) {
        unit.maxHp ??= unit.hp;
        sanitizeSpawnEntity(unit, radius, 16);
    }
}

let tank = {
    x: 50,
    y: 50,
    w: 38,
    h: 38,
    speed: 3.2,
    turretAngle: 0,
    baseAngle: 0,
    color: '#0000FF',
    trackOffset: 0,
    hp: 3,
    maxHp: 3,
    team: 0,
    fireCooldown: 0,
    // Autopilot / ultimate ability flags
    isAutopilotActive: false,
    autoPilotTimer: 0,
    autoPilotCooldown: 0,
    // Ultimate (Electric): stop then nova
    isUltimateActive: false,
    ultimateTimer: 0,
    ultimateCooldown: 0,
    // (removed sport ultimate fields)
    // Robot tank drone cooldown
    robotDroneCooldown: 0,
    // Medical tank zone
    medicalZoneCooldown: 0,
    // Buratino barrage cooldown
    barrageCooldown: 0,
    // Musical tank sound ricochet cooldown
    soundRicochetCooldown: 0,
    // Roman reinforcements; old shield fields stay inactive.
    romanLegionCooldown: 0,
    romanBanner: null,
    romanShieldActive: false,
    romanShieldTimer: 0,
    romanShieldCooldown: 0,
    // Pharaoh tank curse swarm ultimate
    egyptianSwarmActive: false,
    egyptianSwarmTimer: 0,
    egyptianSwarmCooldown: 0,
    // Drill tank underground ultimate
    burovoyUltCooldown: 0,
    burovoyBurrowActive: false,
    burovoyBurrowTimer: 0,
    burovoyBurrowDuration: 180,
    sandNoShootTimer: 0,
    // mechDiy energy and burst
    mechEnergy: 110,
    mechMaxEnergy: 110,
    mechBurstShots: 0,
    mechBurstDelay: 0,
    mechBurstCannon: 0,
    // mechShield energy and shield state
    mechShieldActive: false,
    mechShieldFadeTimer: 0,
    mechShieldHP: 300,
    mechShieldMaxHP: 300,
    mechShieldDamagePercent: 0,  // 0-100, for red color when damaged
    // mechRocket state
    mechRocketUltCooldown: 0,
    // Myasnoy separation ultimate
    myasnoyUltActive: false,
    myasnoyUltTimer: 0,
    myasnoyUltCooldown: 0,
    myasnoyBurstFrames: 0,
    myasnoyReloading: false,
    myasnoyBodyBot: null,
    myasnoyEyeUltCooldown: 0,
    myasnoyAttackTimer: 0,
    myasnoyAttackAngle: 0,
    myasnoyAttackHitTargets: null,
    myasnoyHypnoBeamTimer: 0,
};

const EGYPTIAN_SWARM_DURATION = 300;
const EGYPTIAN_SWARM_COOLDOWN = 900;
const BUROVOY_ULT_COOLDOWN = 720;

function roundMyasnoyFormHp(value, minValue = 10) {
    const rounded = Math.round((value || 0) / 10) * 10;
    return Math.max(minValue, rounded);
}

const MYASNOY_EYE_ATTACK_DURATION = 18;
const MYASNOY_EYE_ATTACK_HALF_ARC = Math.PI * 0.65;
const MYASNOY_EYE_ATTACK_RANGE_MULT = 2.2;

function updateMyasnoyEyeAttackSweep(unit) {
    const timer = unit.myasnoyAttackTimer || 0;
    if (timer <= 0) {
        unit.myasnoyAttackHitTargets = null;
        return;
    }

    const centerX = unit.x + unit.w / 2;
    const centerY = unit.y + unit.h / 2;
    const range = unit.w * MYASNOY_EYE_ATTACK_RANGE_MULT;
    const facing = unit.myasnoyAttackAngle ?? unit.turretAngle;
    const progress = Math.min(1, (MYASNOY_EYE_ATTACK_DURATION + 1 - timer) / MYASNOY_EYE_ATTACK_DURATION);
    const sweptAngle = -MYASNOY_EYE_ATTACK_HALF_ARC + progress * MYASNOY_EYE_ATTACK_HALF_ARC * 2;
    const hitTargets = unit.myasnoyAttackHitTargets || (unit.myasnoyAttackHitTargets = new Set());
    const withinSweep = (target) => {
        const dx = target.x + (target.w || 0) / 2 - centerX;
        const dy = target.y + (target.h || 0) / 2 - centerY;
        if (Math.hypot(dx, dy) > range) return false;
        const relativeAngle = Math.atan2(dy, dx) - facing;
        const angle = Math.atan2(Math.sin(relativeAngle), Math.cos(relativeAngle));
        return angle >= -MYASNOY_EYE_ATTACK_HALF_ARC && angle <= sweptAngle;
    };

    if (unit._botEyeForm) {
        const targets = filterTargetsByVision(unit, [tank, ...allies, ...enemies, ...playerDrones, ...enemyDrones]);
        for (const target of targets) {
            if (target.romanSummon === 'banner' || hitTargets.has(target) || !withinSweep(target)) continue;
            hitTargets.add(target);
            const point = botCenter(target);
            applyDamage(point.x, point.y, 1, 100, unit.team, unit);
        }
        return;
    }

    const damage = Math.round(100 * getPlayerDmgMult());
    for (let index = enemies.length - 1; index >= 0; index--) {
        const enemy = enemies[index];
        if (!enemy || !enemy.alive || hitTargets.has(enemy) || !withinSweep(enemy)) continue;
        hitTargets.add(enemy);
        if (!(enemy.kamikazeUltActive && enemy.kamikazeInvincible)) { enemy.hp -= damage; }
        enemy.hitFlashTime = Date.now();
        for (let particle = 0; particle < 6; particle++) {
            spawnParticle(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, '#cc0000', 0.9);
        }
        if (enemy.hp <= 0) {
            if (typeof spawnExplosion === 'function') spawnExplosion(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, 40, 'tank', enemy);
            enemies.splice(index, 1);
            if (typeof gainTrophies === 'function') gainTrophies(1);
        }
    }
    forEachHostileDrone(unit.team, drone => {
        if (hitTargets.has(drone) || !withinSweep(drone)) return;
        hitTargets.add(drone);
        damageCombatDrone(drone, damage);
    });
    for (let index = objects.length - 1; index >= 0; index--) {
        const object = objects[index];
        if (!object || (object.type !== 'woodenWall' && object.type !== 'box' && object.type !== 'barrel') ||
            hitTargets.has(object) || !withinSweep(object)) continue;
        if (object.type === 'woodenWall') {
            hitTargets.add(object);
            if (typeof damageWoodenWall === 'function') damageWoodenWall(object, damage, { hitColor: '#cc2200', hitParticles: 4, hitX: centerX, hitY: centerY });
        } else if (object.type === 'box') {
            hitTargets.add(object);
            for (let particle = 0; particle < 5; particle++) spawnParticle(object.x + object.w / 2, object.y + object.h / 2, '#cc8800', 0.9);
            objects.splice(index, 1);
            if (typeof navNeedsRebuild !== 'undefined') navNeedsRebuild = true;
        } else if (object.type === 'barrel') {
            hitTargets.add(object);
            if (typeof explodeBarrel === 'function') explodeBarrel(object);
        }
    }
}

function resetTankMatchUltState(unit) {
    if (!unit) return;

    unit.robotDroneCooldown = 0;

    unit.megaGasUsed = false;
    unit.plasmaBlastUsed = 0;
    unit.inversionUsed = 0;
    unit.illuminatVisualStart = 0;
    unit.illuminatVisualUntil = 0;
    unit.teleportCooldown = 0;
    unit.medicalZoneCooldown = 0;
    unit.barrageCooldown = 0;
    unit.soundRicochetCooldown = 0;

    unit.mirrorShieldActive = false;
    unit.mirrorShieldTimer = 0;
    unit.mirrorShieldCooldown = 0;

    unit.kamikazeUltActive = false;
    unit._kamikazeTrailThisTick = false;
    unit.kamikazeUltCooldown = 0;
    unit.kamikazeInvincible = false;
    unit.kamikazeInvincibleTimer = 0;
    unit.kamikazeDashTimer = 0;
    unit.kamikazeRecoveryTimer = 0;

    unit.egyptianSwarmActive = false;
    unit.egyptianSwarmTimer = 0;
    unit.egyptianSwarmCooldown = 0;

    unit.burovoyUltCooldown = 0;
    unit.burovoyBurrowActive = false;
    unit.burovoyBurrowTimer = 0;
    unit.burovoyBurrowDuration = 180;

    unit.imitatorActive = false;
    unit.imitatorTimer = 0;
    unit.imitatorCooldown = 0;
    unit.originalTankType = null;
    unit.originalMaxHp = 250;

    unit.isUltimateActive = false;
    unit.ultimateTimer = 0;
    unit.ultimateCooldown = 0;
    unit.iceUltimate = false;

    unit.mechRocketUltCooldown = 0;

    unit.romanLegionCooldown = 0;
    unit.romanBanner = null;
    unit.romanShieldActive = false;
    unit.romanShieldTimer = 0;
    unit.romanShieldCooldown = 0;

    unit.myasnoyUltActive = false;
    unit.myasnoyUltTimer = 0;
    unit.myasnoyUltCooldown = 0;
    unit.myasnoyBurstFrames = 0;
    unit.myasnoyReloading = false;
    unit.myasnoyBodyBot = null;
    unit.myasnoyEyeUltCooldown = 0;
    unit.myasnoyAttackTimer = 0;
    unit.myasnoyAttackAngle = 0;
    unit.myasnoyAttackHitTargets = null;
    unit.myasnoyHypnoBeamTimer = 0;
    unit.myasnoyHypnoTimer = 0;
    unit.myasnoyHypnoSource = null;
    unit.myasnoySeparationAnim = 0;
    unit.myasnoySeparationAnimMax = 0;
    unit.myasnoySeparationStartX = 0;
    unit.myasnoySeparationStartY = 0;
    unit.myasnoySeparationTargetX = 0;
    unit.myasnoySeparationTargetY = 0;
}

function resetTankBattleEffects(unit) {
    unit._immersionHeatFrame = undefined;
    unit._immersionIlluminatFrame = undefined;
    unit._immersionElectricFrame = undefined;
    unit._immersionWaterFrame = undefined;
    unit._immersionImpactFrame = undefined;
    unit._immersionMusicFrame = undefined;
    unit._immersionBarrageFrame = undefined;
    unit._immersionAirFrame = undefined;
    unit._immersionAirAngle = undefined;
    unit.embeddedProjectiles = [];
    unit._oilTrailX = undefined;
    unit._oilTrailY = undefined;
    unit._oilDripTicks = 0;
    unit._oilPool = null;
    unit._damageEffectTick = 0;
    unit.heat = 0;
    unit.overheated = false;
    unit._kvantOverload = false;
    unit._kvantOverloadTimer = 0;
    unit._kvantBaseSpeed = null;
    unit.kvantUltActive = false;
    unit.kvantUltTimer = 0;
    unit.kvantUltCooldown = 0;
    unit.mechBurstCooldown = 0;
    unit.mechPowerStunTime = 0;
    unit.mechLowEnergyLatched = false;
    unit.history = [];
    unit.hitFlashTime = 0;
    unit._vx = 0;
    unit._vy = 0;
    unit.baseAngle = 0;
    unit.trackOffset = 0;
    unit.kamikazeDashAngle = 0;
    unit.kamikazeDashStartAngle = 0;
}

// Apply saved tank type properties
setTankHP(tankType);
setTankSpeed(tankType);

// Слушатели событий
window.onkeydown = (e) => {
    // Не регистрировать клавишу если зажаты модификаторы (Ctrl, Cmd) или если фокус на командном вводе
    const commandModalVisible = !!commandModal && getComputedStyle(commandModal).display !== 'none';
    if (e.ctrlKey || e.metaKey || (document.activeElement === commandInput && commandModalVisible)) {
        return;
    }
    keys[e.code] = true;
    if (e.code === 'Space' && gameState === 'playing') e.preventDefault();
    // V + Alt для открытия информации о версии
    if ((e.code === 'KeyV' || e.code === 'keyV') && e.altKey) {
        const versionModal = document.getElementById('versionModal');
        if (versionModal) {
            versionModal.style.display = 'flex';
        }
    }
    // Command input toggle with / (only when admin console is enabled)
    if (e.code === 'Slash' && !e.shiftKey && gameState === 'menu' && typeof ADMIN_ENABLED !== 'undefined' && ADMIN_ENABLED === 'on') {
        e.preventDefault();
        const commandModal = document.getElementById('commandModal');
        if (commandModal) {
            commandModal.style.display = 'flex';
            commandInput.value = '/';
            commandInput.focus();
        }
    }
    // F5 to return to main menu
    if (e.code === 'F5') {
        e.preventDefault();
        if (typeof window.goToMenuNoReload === 'function') window.goToMenuNoReload();
    }
};
window.onkeyup = (e) => {
    keys[e.code] = false;
    if (e.code === 'Space' && gameState === 'playing') e.preventDefault();
};

// ========================
// SETTINGS
// ========================
window.effectsEnabled = localStorage.getItem('settingEffects') !== 'false';
window.immersionEnabled = localStorage.getItem('settingImmersion') === 'true';
window.deviceModeMobile = localStorage.getItem('settingMobile') === 'true';
// Offline mode: when true, app will avoid full page reloads when returning to menu
window.offlineMode = localStorage.getItem('settingOffline') === 'true';
// Read saved music volume. Use explicit null/isNaN checks so 0 is preserved.
{
    const sv = localStorage.getItem('settingMusicVolume');
    if (sv === null) {
        window.musicVolume = 0.5;
    } else {
        const v = parseFloat(sv);
        window.musicVolume = Number.isFinite(v) ? v : 0.5;
    }
}

(function initSettings() {
    const btn   = document.getElementById('settingsBtn');
    const cmdBtn = document.getElementById('cmdBtn');

    const mapEditorMobileBtn = document.getElementById('mapEditorMobileBtn');
    const mapEditorBtn = document.getElementById('mapEditorBtn');

    // Show/hide buttons based on mobile mode setting
    function updateCmdBtnVisibility() {
        // Use setProperty with !important to override display:flex !important from .btn-settings class
        if (window.deviceModeMobile) {
            // Mobile mode: hide command button (accessible via settings), show mobile editor button
            cmdBtn?.style.setProperty('display', 'none', 'important');
            mapEditorMobileBtn?.style.setProperty('display', 'flex', 'important');
            mapEditorBtn?.style.setProperty('display', 'none', 'important');
        } else {
            cmdBtn?.style.setProperty('display', 'none', 'important');
            mapEditorMobileBtn?.style.setProperty('display', 'none', 'important');
            mapEditorBtn?.style.removeProperty('display');
        }
    }
    updateCmdBtnVisibility();

    // Open command modal on tap
    if (cmdBtn) {
        cmdBtn.addEventListener('click', () => {
            const commandModal = document.getElementById('commandModal');
            if (commandModal) {
                commandModal.style.display = 'flex';
                const ci = document.getElementById('commandInput');
                if (ci) { ci.value = '/'; ci.focus(); }
            }
        });
    }
    const modal = document.getElementById('settingsModal');
    const closeBtn = document.getElementById('settingsClose');
    const cancelBtn = document.getElementById('settingsCancel');
    const chkEffects = document.getElementById('settingEffects');
    const chkImmersion = document.getElementById('settingImmersion');
    const chkMobile  = document.getElementById('settingMobile');
    const chkMusicVolume = document.getElementById('settingMusicVolume');
    const chkOffline = document.getElementById('settingOffline');
    if (!btn || !modal) return;

    let originalVolume = window.musicVolume;
    function applyMusicVolume(vol) {
        window.musicVolume = vol;
        menuMusic.volume = vol;
        fightMusic.volume = vol;
        duelMusic.volume = vol;
        exfightMusic.volume = vol;
        teamMusic.volume = vol;
        tankMusic.volume = vol;
        // Ensure tracks pause/resume immediately according to volume
        if (typeof updateMusic === 'function') updateMusic();
    }

    // Volume is previewed while editing and restored on cancellation.
    chkMusicVolume.addEventListener('input', () => applyMusicVolume(chkMusicVolume.value / 100));

    btn.addEventListener('click', () => {
        originalVolume = window.musicVolume;
        chkEffects.checked = window.effectsEnabled;
        if (chkImmersion) chkImmersion.checked = window.immersionEnabled;
        chkMobile.checked = window.deviceModeMobile;
        chkMusicVolume.value = Math.round(originalVolume * 100);
        if (chkOffline) chkOffline.checked = !!window.offlineMode;
        modal.style.display = 'flex';
    });

    function cancelSettings() {
        applyMusicVolume(originalVolume);
        modal.style.display = 'none';
    }
    if (cancelBtn) cancelBtn.addEventListener('click', cancelSettings);

    // Commands button inside settings modal (only when admin console is enabled)
    const settingsCommandBtn = document.getElementById('settingsCommandBtn');
    if (settingsCommandBtn && (typeof ADMIN_ENABLED === 'undefined' || ADMIN_ENABLED === 'on')) {
        settingsCommandBtn.addEventListener('click', () => {
            cancelSettings();
            const commandModal = document.getElementById('commandModal');
            if (commandModal) {
                commandModal.style.display = 'flex';
                const ci = document.getElementById('commandInput');
                if (ci) { ci.value = '/'; ci.focus(); }
            }
        });
    }

    closeBtn.addEventListener('click', () => {
        window.effectsEnabled   = chkEffects.checked;
        if (!window.effectsEnabled) particles.length = 0;
        window.dispatchEvent(new Event('effectschange'));
        if (chkImmersion) {
            window.immersionEnabled = chkImmersion.checked;
            localStorage.setItem('settingImmersion', chkImmersion.checked);
        }
        window.deviceModeMobile = chkMobile.checked;
        window.musicVolume = chkMusicVolume.value / 100;
        if (chkOffline) {
            window.offlineMode = chkOffline.checked;
            localStorage.setItem('settingOffline', chkOffline.checked);
        }
        localStorage.setItem('settingEffects', chkEffects.checked);
        localStorage.setItem('settingMobile',  chkMobile.checked);
        localStorage.setItem('settingMusicVolume', window.musicVolume);
        menuMusic.volume = window.musicVolume;
        fightMusic.volume = window.musicVolume;
        duelMusic.volume = window.musicVolume;
        exfightMusic.volume = window.musicVolume;
        teamMusic.volume = window.musicVolume;
        tankMusic.volume = window.musicVolume;
        updateCmdBtnVisibility();
        if (typeof _updateMobileCloseButtons === 'function') _updateMobileCloseButtons();
        modal.style.display = 'none';
    });
})();

    // --- Offline helpers: if offline mode enabled, do not perform full page reloads
    window.isOfflineModeEnabled = function() {
        return !!window.offlineMode;
    };

    window.goToMenuNoReload = function() {
        // Restore original tank if returning from a trial/preview battle
        if (window._preTankType) { tankType = window._preTankType; window._preTankType = null; }
        if (typeof saveProgress === 'function') saveProgress();
        try {
            if (typeof window.closePauseMenu === 'function') window.closePauseMenu();
            window._customMapActive = false;
            gameState = 'menu';
            window.currentTerrain = 'forest';
            currentMode = 'menu';
            window.currentMode = currentMode;
            _lastMusicKey = '';
            const mainMenuEl = document.getElementById('mainMenu');
            if (mainMenuEl) mainMenuEl.style.display = 'flex';
            // Hide other overlays except settings modal so user can still change settings
            const overlays = document.querySelectorAll('.modal-overlay');
            overlays.forEach(o => {
                if (!o.id) return;
                if (o.id === 'mainMenu' || o.id === 'settingsModal' || o.id === '_megWipeOverlay') return;
                o.style.display = 'none';
            });
            const trainingExitBtn = document.getElementById('trainingExitBtn');
            if (trainingExitBtn) trainingExitBtn.style.display = 'none';
        } catch (err) {
            console.warn('goToMenuNoReload error', err);
        }
    };

    window.maybeReload = function() {
        if (window.offlineMode) {
            window.goToMenuNoReload();
        } else {
            location.reload();
        }
    };

// Apply initial music volume
menuMusic.volume = window.musicVolume;
fightMusic.volume = window.musicVolume;
duelMusic.volume = window.musicVolume;
teamMusic.volume = window.musicVolume;
tankMusic.volume = window.musicVolume;
exfightMusic.volume = window.musicVolume;

// Music management
let _lastMusicKey = '';
let _musicPlaybackBlocked = false;
let _musicPendingTrack = null;
let _musicRetryAt = 0;

function _getTargetMusicKey() {
    if (gameState === 'menu') return 'menu';
    if (gameState === 'playing') {
        if (currentMode === 'bossfight') {
            // Check if boss is in phase 3 (hp <= 2500)
            const boss = enemies.find(e => e.isBoss && e.alive);
            if (boss && boss.phase === 3) return 'bossfight_phase3';
            return 'bossfight';
        }
        if (currentMode === 'trial') return 'exfight';
        if (currentMode === 'onevsall') return 'fight';
        if (currentMode === 'duel') return 'duel';
        if (currentMode === 'team') return 'team';
        if (currentMode === 'single') return 'tank';
    }
    return 'none';
}

function _getMusicTrack(key) {
    if (key === 'menu') return menuMusic;
    if (key === 'fight') return fightMusic;
    if (key === 'duel') return duelMusic;
    if (key === 'team') return teamMusic;
    if (key === 'tank') return tankMusic;
    if (key === 'exfight') return exfightMusic;
    if (key === 'bossfight') return bossMusic;
    if (key === 'bossfight_phase3') return angryBossMusic;
    return null;
}

function _tryPlayMusic(track) {
    if (!track || !track.paused || _musicPendingTrack === track || _musicPlaybackBlocked || performance.now() < _musicRetryAt) return;
    _musicPendingTrack = track;
    const failed = (error) => {
        if (_musicPendingTrack === track) _musicPendingTrack = null;
        if (_getMusicTrack(_lastMusicKey) !== track) return;
        if (error && error.name === 'NotAllowedError') _musicPlaybackBlocked = true;
        else _musicRetryAt = performance.now() + 5000;
    };
    try {
        Promise.resolve(track.play()).then(() => {
            if (_musicPendingTrack === track) _musicPendingTrack = null;
            if (_getMusicTrack(_lastMusicKey) === track) _musicRetryAt = 0;
        }, failed);
    } catch (error) { failed(error); }
}

function updateMusic() {
    const vol = window.musicVolume;
    const targetKey = (vol > 0) ? _getTargetMusicKey() : 'none';
    const track = _getMusicTrack(targetKey);

    // If music key changed — stop everything and switch
    if (targetKey !== _lastMusicKey) {
        _lastMusicKey = targetKey;
        _musicRetryAt = 0;
        menuMusic.pause();
        fightMusic.pause();
        duelMusic.pause();
        teamMusic.pause();
        tankMusic.pause();
        exfightMusic.pause();
        bossMusic.pause();
        angryBossMusic.pause();
        if (track) {
            track.volume = vol;
            _tryPlayMusic(track);
        }
        return;
    }

    // Same key: if the track should be playing but got paused (e.g. autoplay blocked, then user clicked)
    if (track && track.paused) {
        track.volume = vol;
        _tryPlayMusic(track);
    }
}

function _retryMusicAfterInteraction(event) {
    if (event.repeat) return;
    if (!_musicPlaybackBlocked && !_musicRetryAt) return;
    _musicPlaybackBlocked = false;
    _musicRetryAt = 0;
    updateMusic();
}
document.addEventListener('pointerdown', _retryMusicAfterInteraction, true);
document.addEventListener('keydown', _retryMusicAfterInteraction, true);

// Opt-in measurements for diagnosing real battles without per-frame logging.
let _gamePerformanceStats = null;
function _measureGamePhase(name, action) {
    if (!_gamePerformanceStats) return action();
    const stats = _gamePerformanceStats;
    const start = performance.now();
    try { return action(); } finally {
        const duration = performance.now() - start;
        const phase = stats[name] || (stats[name] = { count: 0, totalMs: 0, maxMs: 0 });
        phase.count++;
        phase.totalMs += duration;
        phase.maxMs = Math.max(phase.maxMs, duration);
    }
}
window.startGamePerformanceProfile = () => { _gamePerformanceStats = {}; };
window.stopGamePerformanceProfile = () => {
    const stats = _gamePerformanceStats;
    _gamePerformanceStats = null;
    if (!stats) return null;
    return Object.fromEntries(Object.entries(stats).map(([name, phase]) => [name, {
        count: phase.count,
        averageMs: phase.totalMs / phase.count,
        maxMs: phase.maxMs
    }]));
};

// ========================
// MOBILE CONTROLS
// ========================
let updateMobileHud = null;
(function() {
    const JOYSTICK_RADIUS = 60;
    const ATTACK_RADIUS   = 55;
    const ULT_RADIUS      = 46;
    const DEAD_ZONE = 10;

    let joystickTouchId = null;
    let joystickBaseX = 0, joystickBaseY = 0;
    let attackTouchId = null;
    let attackBaseX = 0, attackBaseY = 0;
    let ultTouchId = null;
    let ultBaseX = 0, ultBaseY = 0;
    let ultMoved = false;

    const mobileControls = document.getElementById('mobileControls');
    const joystickZone   = document.getElementById('joystickZone');
    const joystickBase   = document.getElementById('joystickBase');
    const joystickKnob   = document.getElementById('joystickKnob');
    const attackZone     = document.getElementById('attackZone');
    const attackBase     = document.getElementById('attackBase');
    const attackKnob     = document.getElementById('attackKnob');
    const ultZone        = document.getElementById('ultZone');
    const ultBase        = document.getElementById('ultBase');
    const ultKnob        = document.getElementById('ultKnob');
    const ultChargeBarFill = document.getElementById('ultChargeBarFill');
    const ultChargeText  = document.getElementById('ultChargeText');
    let lastMobileControlsVisible = null;
    let lastUltVisible = null;
    let lastUltRatio = null;
    let lastUltText = null;
    let lastUltBorderColor = '';
    let lastUltBoxShadow = '';

    // Use manual setting if set, otherwise auto-detect
    let IS_MOBILE = typeof window.deviceModeMobile !== 'undefined'
        ? window.deviceModeMobile
        : (navigator.maxTouchPoints > 0 || ('ontouchstart' in window));
    window.addEventListener('touchstart', () => {}, { once: true, passive: true });

    // ---- Move joystick ----
    function clearMoveKeys() {
        keys['KeyW'] = false; keys['KeyS'] = false;
        keys['KeyA'] = false; keys['KeyD'] = false;
    }

    function applyJoystickVector(dx, dy) {
        const mag = Math.sqrt(dx*dx + dy*dy);
        if (mag < DEAD_ZONE) { clearMoveKeys(); return; }
        const nx = dx / mag, ny = dy / mag;
        keys['KeyW'] = ny < -0.3;
        keys['KeyS'] = ny >  0.3;
        keys['KeyA'] = nx < -0.3;
        keys['KeyD'] = nx >  0.3;
    }

    function getKnobTravelRadius(base, knob, fallbackRadius) {
        const availableX = Math.max(0, (base.clientWidth - knob.offsetWidth) / 2);
        const availableY = Math.max(0, (base.clientHeight - knob.offsetHeight) / 2);
        const computedRadius = Math.min(availableX, availableY);
        return computedRadius > 0 ? computedRadius : fallbackRadius;
    }

    function moveKnob(knob, base, radius, dx, dy) {
        const maxRadius = getKnobTravelRadius(base, knob, radius);
        const mag = Math.sqrt(dx*dx + dy*dy);
        const r   = Math.min(mag, maxRadius);
        const ratio = mag > 0 ? r / mag : 0;
        const cx = dx * ratio, cy = dy * ratio;
        const centerX = base.clientWidth / 2;
        const centerY = base.clientHeight / 2;
        knob.style.left = (centerX + cx) + 'px';
        knob.style.top  = (centerY + cy) + 'px';
    }

    function resetKnob(knob) {
        knob.style.left = '';
        knob.style.top  = '';
    }

    function getCenter(el) {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    joystickZone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (joystickTouchId !== null) return;
        const t = e.changedTouches[0];
        joystickTouchId = t.identifier;
        const c = getCenter(joystickBase);
        joystickBaseX = c.x; joystickBaseY = c.y;
    }, { passive: false });

    joystickZone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
            if (t.identifier !== joystickTouchId) continue;
            const dx = t.clientX - joystickBaseX;
            const dy = t.clientY - joystickBaseY;
            moveKnob(joystickKnob, joystickBase, JOYSTICK_RADIUS, dx, dy);
            applyJoystickVector(dx, dy);
        }
    }, { passive: false });

    function endJoystick(e) {
        e.preventDefault && e.preventDefault();
        for (const t of (e.changedTouches || [])) {
            if (t.identifier !== joystickTouchId) continue;
            joystickTouchId = null;
            resetKnob(joystickKnob);
            clearMoveKeys();
        }
    }
    joystickZone.addEventListener('touchend',    endJoystick, { passive: false });
    joystickZone.addEventListener('touchcancel', () => { joystickTouchId = null; resetKnob(joystickKnob); clearMoveKeys(); });

    const TANKS_WITH_ULT = ['toxic', 'plasma', 'illuminat', 'mirror', 'egyptian', 'burovoy', 'time', 'imitator', 'electric', 'robot', 'medical', 'buratino', 'musical', 'roman', 'kamikaze', 'mechRocket', 'ice', 'kvant', 'myasnoy'];

    function currentTankHasUlt() {
        const tt = typeof tankType !== 'undefined' ? tankType : '';
        return TANKS_WITH_ULT.includes(tt);
    }

    function getCooldownStatus(current, max, activeLabel) {
        const safeMax = Math.max(1, max || 1);
        if ((current || 0) > 0) {
            const ratio = 1 - Math.min(1, current / safeMax);
            return {
                ratio,
                text: Math.round(ratio * 100) + '%',
                ready: false,
                active: false
            };
        }
        return { ratio: 1, text: activeLabel || 'READY', ready: true, active: false };
    }

    function getPlayerUltStatus() {
        if (!currentTankHasUlt()) {
            return { visible: false, ratio: 0, text: '', ready: false, active: false };
        }

        switch (tankType) {
            case 'toxic': {
                const remaining = tank.megaGasUsed ? 0 : 1;
                return { visible: true, ratio: remaining, text: remaining ? '1/1' : '0/1', ready: remaining > 0, active: false };
            }
            case 'plasma': {
                const remaining = Math.max(0, 2 - (tank.plasmaBlastUsed || 0));
                return { visible: true, ratio: remaining / 2, text: remaining + '/2', ready: remaining > 0, active: false };
            }
            case 'illuminat': {
                const remaining = Math.max(0, 2 - (tank.inversionUsed || 0));
                return { visible: true, ratio: remaining / 2, text: remaining + '/2', ready: remaining > 0, active: false };
            }
            case 'mirror':
                return { ...getCooldownStatus(tank.mirrorShieldCooldown || 0, 60 * 15), visible: true, active: !!tank.mirrorShieldActive, text: tank.mirrorShieldActive ? 'ACTIVE' : getCooldownStatus(tank.mirrorShieldCooldown || 0, 60 * 15).text };
            case 'egyptian': {
                if (tank.egyptianSwarmActive) {
                    const ratio = Math.max(0, Math.min(1, (tank.egyptianSwarmTimer || 0) / EGYPTIAN_SWARM_DURATION));
                    const secondsLeft = ((tank.egyptianSwarmTimer || 0) / 60).toFixed(1) + 's';
                    return { visible: true, ratio, text: secondsLeft, ready: false, active: true };
                }
                return { ...getCooldownStatus(tank.egyptianSwarmCooldown || 0, EGYPTIAN_SWARM_COOLDOWN), visible: true };
            }
            case 'burovoy':
                if (tank.burovoyBurrowActive) {
                    const duration = Math.max(1, tank.burovoyBurrowDuration || 180);
                    const ratio = Math.max(0, Math.min(1, (tank.burovoyBurrowTimer || 0) / duration));
                    return { visible: true, ratio, text: ((tank.burovoyBurrowTimer || 0) / 60).toFixed(1) + 's', ready: false, active: true };
                }
                return { ...getCooldownStatus(tank.burovoyUltCooldown || 0, BUROVOY_ULT_COOLDOWN), visible: true };
            case 'time':
                return { ...getCooldownStatus(tank.teleportCooldown || 0, 60 * 10), visible: true };
            case 'imitator':
                return { ...getCooldownStatus(tank.imitatorCooldown || 0, 60 * 15), visible: true, active: !!tank.imitatorActive, text: tank.imitatorActive ? 'ACTIVE' : getCooldownStatus(tank.imitatorCooldown || 0, 60 * 15).text };
            case 'electric':
                return { ...getCooldownStatus(tank.ultimateCooldown || 0, 900), visible: true, active: !!tank.isUltimateActive, text: tank.isUltimateActive ? 'CAST' : getCooldownStatus(tank.ultimateCooldown || 0, 900).text };
            case 'ice':
                return { ...getCooldownStatus(tank.ultimateCooldown || 0, 600), visible: true, active: !!tank.isUltimateActive, text: tank.isUltimateActive ? 'CAST' : getCooldownStatus(tank.ultimateCooldown || 0, 600).text };
            case 'medical':
                return { ...getCooldownStatus(tank.medicalZoneCooldown || 0, 720), visible: true };
            case 'buratino':
                return { ...getCooldownStatus(tank.barrageCooldown || 0, 900), visible: true };
            case 'musical':
                return { ...getCooldownStatus(tank.soundRicochetCooldown || 0, 720), visible: true };
            case 'robot':
                return { ...getCooldownStatus(tank.robotDroneCooldown || 0, 900), visible: true };
            case 'roman': {
                const status = getCooldownStatus(tank.romanLegionCooldown || 0, ROMAN_LEGION_COOLDOWN);
                const banner = tank.romanBanner;
                const waiting = !!(banner && banner.alive && banner.pending > 0);
                return { ...status, visible: true, active: waiting, text: waiting ? Math.ceil(banner.pending / 60) + 's' : status.text };
            }
            case 'kamikaze':
                return { ...getCooldownStatus(tank.kamikazeUltCooldown || 0, 600), visible: true, active: !!tank.kamikazeUltActive, text: tank.kamikazeUltActive ? 'ACTIVE' : getCooldownStatus(tank.kamikazeUltCooldown || 0, 600).text };
            case 'mechRocket': {
                const energyRatio = Math.max(0, Math.min(1, (tank.mechEnergy || 0) / 80));
                if ((tank.mechRocketUltCooldown || 0) > 0) {
                    const state = getCooldownStatus(tank.mechRocketUltCooldown || 0, 600);
                    return { ...state, visible: true };
                }
                return {
                    visible: true,
                    ratio: energyRatio,
                    text: energyRatio >= 1 ? 'READY' : Math.round(energyRatio * 80) + '/80',
                    ready: energyRatio >= 1,
                    active: false
                };
            }
            case 'myasnoy': {
                if (tank.myasnoyUltActive) {
                    // Eye form: show eye AOE ult cooldown
                    if ((tank.myasnoyEyeUltCooldown || 0) > 0) {
                        return { ...getCooldownStatus(tank.myasnoyEyeUltCooldown || 0, 480), visible: true, active: true, text: getCooldownStatus(tank.myasnoyEyeUltCooldown || 0, 480).text };
                    }
                    return { visible: true, ratio: 1, text: '👁 ВСПЛЕСК', ready: true, active: true };
                }
                return { ...getCooldownStatus(tank.myasnoyUltCooldown || 0, 720), visible: true, active: false, text: tank.myasnoyUltCooldown > 0 ? getCooldownStatus(tank.myasnoyUltCooldown || 0, 720).text : 'ОТДЕЛЕНИЕ' };
            }
            default:
                return { visible: true, ratio: 1, text: 'READY', ready: true, active: false };
        }
    }

    function updateUltHud() {
        if (!ultZone || !ultChargeBarFill || !ultChargeText || !ultBase) return;
        const status = getPlayerUltStatus();
        const ultVisible = status.visible ? 'flex' : 'none';
        if (lastUltVisible !== ultVisible) {
            ultZone.style.display = ultVisible;
            lastUltVisible = ultVisible;
        }
        if (!status.visible) return;
        const ratio = Math.max(0, Math.min(1, status.ratio || 0));
        if (lastUltRatio !== ratio) {
            ultChargeBarFill.style.transform = `scaleX(${ratio})`;
            lastUltRatio = ratio;
        }
        if (lastUltText !== status.text) {
            ultChargeText.textContent = status.text;
            lastUltText = status.text;
        }
        const borderColor = status.active
            ? 'rgba(120, 255, 220, 0.85)'
            : (status.ready ? 'rgba(255, 220, 120, 0.85)' : 'rgba(255, 130, 90, 0.45)');
        const boxShadow = status.active
            ? '0 0 1.2rem rgba(60,220,200,0.45)'
            : (status.ready ? '0 0 1.2rem rgba(241,196,15,0.45)' : '0 0 0.9rem rgba(180,40,20,0.22)');
        if (lastUltBorderColor !== borderColor) {
            ultBase.style.borderColor = borderColor;
            lastUltBorderColor = borderColor;
        }
        if (lastUltBoxShadow !== boxShadow) {
            ultBase.style.boxShadow = boxShadow;
            lastUltBoxShadow = boxShadow;
        }
    }

    function fireMobileUlt() {
        if (typeof gameState !== 'undefined' && gameState !== 'playing') return;
        const status = getPlayerUltStatus();
        if (!status.visible || !status.ready) return;
        keys['KeyE'] = true;
        setTimeout(() => { keys['KeyE'] = false; }, 80);
    }

    attackZone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (typeof gameState !== 'undefined' && gameState !== 'playing') return;
        if (attackTouchId !== null) return;
        const t = e.changedTouches[0];
        attackTouchId = t.identifier;
        const c = getCenter(attackBase);
        attackBaseX = c.x; attackBaseY = c.y;
        attackBase.style.borderColor = 'rgba(255,200,0,0.8)';
    }, { passive: false });

    attackZone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
            if (t.identifier !== attackTouchId) continue;
            const dx = t.clientX - attackBaseX;
            const dy = t.clientY - attackBaseY;
            const mag = Math.sqrt(dx*dx + dy*dy);
            if (mag >= DEAD_ZONE) {
                tank.turretAngle = Math.atan2(dy, dx);
                keys['Space'] = true;
                keys['KeyE'] = false;
            } else {
                keys['Space'] = false;
                keys['KeyE'] = false;
            }
            moveKnob(attackKnob, attackBase, ATTACK_RADIUS, dx, dy);
        }
    }, { passive: false });

    function endAttack(e) {
        e.preventDefault && e.preventDefault();
        for (const t of (e.changedTouches || [])) {
            if (t.identifier !== attackTouchId) continue;
            attackTouchId = null;
            resetKnob(attackKnob);
            keys['Space'] = false;
            keys['KeyE'] = false;
            attackBase.style.borderColor = '';
        }
    }
    attackZone.addEventListener('touchend',    endAttack, { passive: false });
    attackZone.addEventListener('touchcancel', () => {
        attackTouchId = null;
        resetKnob(attackKnob);
        keys['Space'] = false;
        keys['KeyE'] = false;
        attackBase.style.borderColor = '';
    });

    if (ultZone && ultBase && ultKnob) {
        ultZone.addEventListener('touchstart', (e) => {
            e.preventDefault();
            if (typeof gameState !== 'undefined' && gameState !== 'playing') return;
            if (ultTouchId !== null || !currentTankHasUlt()) return;
            const t = e.changedTouches[0];
            ultTouchId = t.identifier;
            ultMoved = false;
            const c = getCenter(ultBase);
            ultBaseX = c.x;
            ultBaseY = c.y;
            ultBase.style.borderColor = 'rgba(255,230,120,0.95)';
        }, { passive: false });

        ultZone.addEventListener('touchmove', (e) => {
            e.preventDefault();
            for (const t of e.changedTouches) {
                if (t.identifier !== ultTouchId) continue;
                const dx = t.clientX - ultBaseX;
                const dy = t.clientY - ultBaseY;
                const mag = Math.sqrt(dx * dx + dy * dy);
                if (mag >= DEAD_ZONE) {
                    ultMoved = true;
                    tank.turretAngle = Math.atan2(dy, dx);
                }
                moveKnob(ultKnob, ultBase, ULT_RADIUS, dx, dy);
            }
        }, { passive: false });

        const endUlt = (e) => {
            e.preventDefault && e.preventDefault();
            for (const t of (e.changedTouches || [])) {
                if (t.identifier !== ultTouchId) continue;
                ultTouchId = null;
                resetKnob(ultKnob);
                if (currentTankHasUlt()) {
                    if (!ultMoved) {
                        const dx = t.clientX - ultBaseX;
                        const dy = t.clientY - ultBaseY;
                        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                            tank.turretAngle = Math.atan2(dy, dx);
                        }
                    }
                    fireMobileUlt();
                }
                updateUltHud();
            }
        };

        ultZone.addEventListener('touchend', endUlt, { passive: false });
        ultZone.addEventListener('touchcancel', () => {
            ultTouchId = null;
            ultMoved = false;
            resetKnob(ultKnob);
            updateUltHud();
        }, { passive: false });
    }

    // Show/hide mobile controls from the main game loop.
    updateMobileHud = function() {
        if (!mobileControls) return;
        const isMob = window.deviceModeMobile;
        const playing = typeof gameState !== 'undefined' && gameState === 'playing';
        const mobileVisible = (isMob && playing) ? 'block' : 'none';
        if (lastMobileControlsVisible !== mobileVisible) {
            mobileControls.style.display = mobileVisible;
            lastMobileControlsVisible = mobileVisible;
        }
        if (!playing) {
            keys['Space'] = false;
            keys['KeyE'] = false;
        }
        updateUltHud();
    };
})();

window.addEventListener('wheel', (e) => {
    tank.turretAngle += e.deltaY * 0.0015;
});

// Command input keydown is handled in src/admin.js

// Preview canvas drawing
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas && previewCanvas.getContext ? previewCanvas.getContext('2d') : null;
// Character modal previews
const normalTankPreview = document.getElementById('normalTankPreview');
const normalTankCtx = normalTankPreview && normalTankPreview.getContext ? normalTankPreview.getContext('2d') : null;
const iceTankPreview = document.getElementById('iceTankPreview');
const iceTankCtx = iceTankPreview && iceTankPreview.getContext ? iceTankPreview.getContext('2d') : null;
const fireTankPreview = document.getElementById('fireTankPreview');
const fireTankCtx = fireTankPreview && fireTankPreview.getContext ? fireTankPreview.getContext('2d') : null;
const buratinoTankPreview = document.getElementById('buratinoTankPreview');
const buratinoTankCtx = buratinoTankPreview && buratinoTankPreview.getContext ? buratinoTankPreview.getContext('2d') : null;
const toxicTankPreview = document.getElementById('toxicTankPreview');
const toxicTankCtx = toxicTankPreview && toxicTankPreview.getContext ? toxicTankPreview.getContext('2d') : null;
const egyptianTankPreview = document.getElementById('egyptianTankPreview');
const egyptianTankCtx = egyptianTankPreview && egyptianTankPreview.getContext ? egyptianTankPreview.getContext('2d') : null;
const plasmaTankPreview = document.getElementById('plasmaTankPreview');
const plasmaTankCtx = plasmaTankPreview && plasmaTankPreview.getContext ? plasmaTankPreview.getContext('2d') : null;
const musicalTankPreview = document.getElementById('musicalTankPreview');
const musicalTankCtx = musicalTankPreview && musicalTankPreview.getContext ? musicalTankPreview.getContext('2d') : null;
const illuminatTankPreview = document.getElementById('illuminatTankPreview');
const illuminatTankCtx = illuminatTankPreview && illuminatTankPreview.getContext ? illuminatTankPreview.getContext('2d') : null;
const mirrorTankPreview = document.getElementById('mirrorTankPreview');
const mirrorTankCtx = mirrorTankPreview && mirrorTankPreview.getContext ? mirrorTankPreview.getContext('2d') : null;
const timeTankPreview = document.getElementById('timeTankPreview');
const timeTankCtx = timeTankPreview && timeTankPreview.getContext ? timeTankPreview.getContext('2d') : null;
const machinegunTankPreview = document.getElementById('machinegunTankPreview');
const machinegunTankCtx = machinegunTankPreview && machinegunTankPreview.getContext ? machinegunTankPreview.getContext('2d') : null;
const buckshotTankPreview = document.getElementById('buckshotTankPreview');
const buckshotTankCtx = buckshotTankPreview && buckshotTankPreview.getContext ? buckshotTankPreview.getContext('2d') : null;
const waterjetTankPreview = document.getElementById('waterjetTankPreview');
const waterjetTankCtx = waterjetTankPreview && waterjetTankPreview.getContext ? waterjetTankPreview.getContext('2d') : null;
const medicalTankPreview = document.getElementById('medicalTankPreview');
const medicalTankCtx = medicalTankPreview && medicalTankPreview.getContext ? medicalTankPreview.getContext('2d') : null;
const imitatorTankPreview = document.getElementById('imitatorTankPreview');
const imitatorTankCtx = imitatorTankPreview && imitatorTankPreview.getContext ? imitatorTankPreview.getContext('2d') : null;
const electricTankPreview = document.getElementById('electricTankPreview');
const electricTankCtx = electricTankPreview && electricTankPreview.getContext ? electricTankPreview.getContext('2d') : null;
const burovoyTankPreview = document.getElementById('burovoyTankPreview');
const burovoyTankCtx = burovoyTankPreview && burovoyTankPreview.getContext ? burovoyTankPreview.getContext('2d') : null;
const robotTankPreview = document.getElementById('robotTankPreview');
const robotTankCtx = robotTankPreview && robotTankPreview.getContext ? robotTankPreview.getContext('2d') : null;
const mineTankPreview = document.getElementById('mineTankPreview');
const mineTankCtx = mineTankPreview && mineTankPreview.getContext ? mineTankPreview.getContext('2d') : null;
const romanTankPreview = document.getElementById('romanTankPreview');
const romanTankCtx = romanTankPreview && romanTankPreview.getContext ? romanTankPreview.getContext('2d') : null;
const kvantTankPreview = document.getElementById('kvantTankPreview');
const kvantTankCtx = kvantTankPreview && kvantTankPreview.getContext ? kvantTankPreview.getContext('2d') : null;
const pyroTankPreview = document.getElementById('pyroTankPreview');
const pyroTankCtx = pyroTankPreview && pyroTankPreview.getContext ? pyroTankPreview.getContext('2d') : null;
const airTankPreview = document.getElementById('airTankPreview');
const airTankCtx = airTankPreview && airTankPreview.getContext ? airTankPreview.getContext('2d') : null;
const spartanTankPreview = document.getElementById('spartanTankPreview');
const spartanTankCtx = spartanTankPreview && spartanTankPreview.getContext ? spartanTankPreview.getContext('2d') : null;
const kamikazeTankPreview = document.getElementById('kamikazeTankPreview');
const kamikazeTankCtx = kamikazeTankPreview && kamikazeTankPreview.getContext ? kamikazeTankPreview.getContext('2d') : null;
const myasnoyTankPreview = document.getElementById('myasnoyTankPreview');
const myasnoyTankCtx = myasnoyTankPreview && myasnoyTankPreview.getContext ? myasnoyTankPreview.getContext('2d') : null;
const mechDiyTankPreview = document.getElementById('mechDiyPreview');
const mechDiyTankCtx = mechDiyTankPreview && mechDiyTankPreview.getContext ? mechDiyTankPreview.getContext('2d') : null;
const mechShieldTankPreview = document.getElementById('mechShieldPreview');
const mechShieldTankCtx = mechShieldTankPreview && mechShieldTankPreview.getContext ? mechShieldTankPreview.getContext('2d') : null;
const mechRocketTankPreview = document.getElementById('mechRocketPreview');
const mechRocketTankCtx = mechRocketTankPreview && mechRocketTankPreview.getContext ? mechRocketTankPreview.getContext('2d') : null;

// --- APPEND_POINT_1 ---
// Start button handler (open mode selection modal)
const mainMenu = document.getElementById('mainMenu');
const modeModal = document.getElementById('modeModal');
const startBtn = document.getElementById('startBtn');
const modeCovers = modeModal?.querySelectorAll('[data-cover-mode]') || [];
const bossCoverVariants = ['lava', ...Array.from({ length: 10 }, (_, i) => `lava-${String(i + 1).padStart(2, '0')}`)];
if (startBtn) startBtn.addEventListener('click', () => {
    for (const cover of modeCovers) {
        const mode = cover.dataset.coverMode;
        const variants = mode === 'bossfight' ? bossCoverVariants : GameTerrain.randomBiomes;
        const previous = variants.indexOf(cover.dataset.lastCover);
        let next = Math.floor(Math.random() * (variants.length - (previous < 0 ? 0 : 1)));
        if (previous >= 0 && next >= previous) next++;
        const selected = variants[next];
        cover.dataset.lastCover = selected;
        cover.src = `pictures/webp/mode-covers/${mode}/${selected}.webp?v=2`;
    }
    if (modeModal) modeModal.style.display = 'flex';
});

// Mode buttons
const modeSingle = document.getElementById('modeSingle');
const modeTeam = document.getElementById('modeTeam');
const modeCancel = document.getElementById('modeCancel');
const modeOneVsAll = document.getElementById('modeOneVsAll');

function startGame(mode) {
    loadBattle(() => prepareBattle(mode));
}

function loadBattle(prepare) {
    window.GameLoading.run(() => {
        setBattleBotDifficulty(trophies);
        prepare();
        buildNavGrid();
        navNeedsRebuild = false;
    });
}

function prepareBattle(mode) {
    menuSpectator = null;
    if (typeof mode !== 'string' || !mode) {
        mode = (typeof currentMode === 'string' && currentMode && currentMode !== 'menu' && currentMode !== 'custom') ? currentMode : 'single';
    }
    if (mode === 'leaderhunt') mode = 'bossfight';
    battleSessionId++;
    window._customMapTriggerState = null;
    window.currentTerrain = mode === 'bossfight' ? 'lava' : GameTerrain.randomType();
    GameTerrain.resetBattle();

    if (commandInput) commandInput.blur();
    if (commandModal) commandModal.style.display = 'none';

    // Security check: if selected tank is not owned, reset to normal
    // Skip for trial/training — those modes are meant to test any tank
    if (mode !== 'trial' && mode !== 'training') {
        if (tankType !== 'normal' && !unlockedTanks.includes(tankType)) {
            tankType = 'normal';
            localStorage.setItem('tankSelected', 'normal');
            if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
        }
    }

    // Recalculate canvas size for current orientation (handles portrait→landscape rotation before launch)
    DISPLAY_W = window.innerWidth;
    DISPLAY_H = window.innerHeight;
    canvas.width = DISPLAY_W;
    canvas.height = DISPLAY_H;
    canvas.style.width = DISPLAY_W + 'px';
    canvas.style.height = DISPLAY_H + 'px';

    // If imitator player died while transformed, restore the real tank type before any reset
    if (tank.imitatorActive && tank.originalTankType) {
        tankType = tank.originalTankType;
    } else if (tank.imitatorActive) {
        tankType = 'imitator';
    }
    // reset basic state
    tank.turretAngle = 0; setTankHP(tankType); setTankSpeed(tankType); resetTankBattleEffects(tank); tank.team = 0; tank.moveCooldown = 0; tank.artilleryMode = false; tank.artilleryTimer = 0; enemies = []; allies = []; bullets = []; flames = []; particles = []; objects = []; soundWaves = []; illusions = []; electricRays = []; novaZones = []; playerDrones = []; enemyDrones = []; medicalZones = []; buratinoBarrages = []; musicalSoundWaves = []; mines = []; kamikazeGhosts = []; tank.robotDroneCooldown = 0; tank.isAutopilotActive = false; tank.autoPilotTimer = 0; tank.autoPilotCooldown = 0; tank.kamikazeUltActive = false; tank.kamikazeUltCooldown = 0; tank.kamikazeInvincible = false; tank.kamikazeInvincibleTimer = 0; tank.kamikazeDashTimer = 0; tank.egyptianSwarmActive = false; tank.egyptianSwarmTimer = 0; tank.egyptianSwarmCooldown = 0; tank.burovoyUltCooldown = 0; tank.burovoyBurrowActive = false; tank.burovoyBurrowTimer = 0; tank.burovoyBurrowDuration = 180;
    bossMeteors = [];
    
    // Apply god mode if enabled
    if (godMode) {
        tank.hp = 100000;
        tank.maxHp = 100000;
        console.log('✓ God mode applied: 100000 HP');
    }
    
    // Reset all effects
    tank.paralyzed = false;
    tank.paralyzedTime = 0;
    tank.frozenEffect = 0;
    tank.iceSlowed = false;
    tank.iceSlowedTime = 0;
    tank.confused = 0;
    tank.sandCurseTimer = 0;
    tank.sandBlindTimer = 0;
    tank.sandNoShootTimer = 0;
    tank.burovoyFireSlowTimer = 0;
    tank._burovoyFireSlowTick = false;
    tank.burovoyDrillParalysis = false;
    tank.burovoyOtherParalysisTime = 0;
    tank.mirrorShieldActive = false;
    tank.mirrorShieldTimer = 0;
    tank.mirrorShieldCooldown = 0;
    tank.lastHitType = null;
    tank.lastHitTime = 0;
    tank.lastHitProjectileSize = null;
    tank.alive = true;
    tank.fireCooldown = 0;
    tank.flamethrowerShots = 0;
    tank.myasnoyBurstFrames = 0;
    tank.myasnoyReloading = false;
    tank._reloadBarPrevious = 0;
    tank._reloadBarTotal = 0;
    tank._reloadBarProgress = 0;
    tank._reloadBarOpacity = 0;
    tank._reloadBarTime = undefined;
    tank.respawnTimer = 0;
    tank.respawnCount = 0;
    
    // Reset illuminat beam effects
    tank.beamActive = false;
    tank.beamStart = 0;
    tank.beamCooldown = 0;
    tank.beamAngle = 0;
    tank.inversionUsed = 0;
    // Reset waterjet
    tank.waterjetActive = false;
    tank.waterjetTimer = 0;
    tank.waterjetBeamLen = 0;
    tank.waterjetHitWall = false;
    
    // Reset toxic gas ability
    tank.megaGasUsed = false;
    
    // Reset plasma blast ability
    tank.plasmaBlastUsed = 0;
    
    // Clear Roman combat state
    tank.romanShieldActive = false;
    tank.romanShieldTimer = 0;
    tank.romanShieldCooldown = 0;
    // Reset Pharaoh curse swarm ability
    tank.egyptianSwarmActive = false;
    tank.egyptianSwarmTimer = 0;
    tank.egyptianSwarmCooldown = 0;
    tank.burovoyUltCooldown = 0;
    tank.burovoyBurrowActive = false;
    tank.burovoyBurrowTimer = 0;
    tank.burovoyBurrowDuration = 180;
    // Reset burn effect
    tank.burning = false;
    tank.burnTimer = 0;
    tank.burnDps = 0;
    tank.windPushVx = 0;
    tank.windPushVy = 0;
    resetTankMatchUltState(tank);
    
    // Reset mechDiy energy and burst state
    const _eUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechDiy', 'energy') : 0;
    tank.mechMaxEnergy = 110 + _eUpgLvl * 20;
    tank.mechEnergy = tank.mechMaxEnergy;
    tank.mechBurstShots = 0;
    tank.mechBurstDelay = 0;
    tank.mechBurstCannon = 0;
    // Reset mechShield state
    tank.mechShieldActive = false;
    tank.mechShieldFadeTimer = 0;
    tank.mechShieldHP = 300;
    tank.mechShieldMaxHP = 300;
    tank.mechShieldDamagePercent = 0;
    // Re-initialise energy for whichever mech is active
    if (tankType === 'mechShield') {
        const _sUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechShield', 'energy') : 0;
        tank.mechMaxEnergy = 130 + _sUpgLvl * 20;
        tank.mechEnergy = tank.mechMaxEnergy;
        tank.mechShieldActive = true;
    }
    if (tankType === 'mechRocket') {
        const _rUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechRocket', 'energy') : 0;
        tank.mechMaxEnergy = 150 + _rUpgLvl * 20;
        tank.mechEnergy = tank.mechMaxEnergy;
    }
    // Reset mechRocket ult cooldown
    tank.mechRocketUltCooldown = 0;
    // Reset myasnoy separation ult
    tank.myasnoyUltActive = false;
    tank.myasnoyUltTimer = 0;
    tank.myasnoyUltCooldown = 0;
    tank.myasnoyBodyBot = null;
    tank.myasnoyEyeUltCooldown = 0;
    tank.myasnoyAttackTimer = 0;
    tank.myasnoyAttackAngle = 0;
    tank.myasnoyAttackHitTargets = null;
    tank.myasnoyHypnoBeamTimer = 0;
    tank.myasnoySeparationAnim = 0;
    tank.myasnoySeparationAnimMax = 0;
    tank.myasnoySeparationStartX = 0;
    tank.myasnoySeparationStartY = 0;
    tank.myasnoySeparationTargetX = 0;
    tank.myasnoySeparationTargetY = 0;
    
    // Reset imitator transformation ability
    tank.imitatorActive = false;
    tank.imitatorTimer = 0;
    tank.imitatorCooldown = 0;
    tank.originalTankType = null;
    tank.originalMaxHp = 250;
    
    // Reset poison and control effects
    tank.poisonTimer = 0;
    tank.invertedControls = 0;
    tank.disoriented = 0;
    
    // Reset ultimate ability (electric tank)
    tank.isUltimateActive = false;
    tank.ultimateTimer = 0;
    tank.ultimateCooldown = 0;
    tank.iceUltimate = false;
    
    navGrid = null;
    navNeedsRebuild = true;
    lastResultState = null;
    syncResultOverlay('playing');

    if (mode === 'single') {
        // Single-player arena: 1.5 times the original width and height.
        worldWidth = 2025; worldHeight = 1575;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        tank.x = 50; tank.y = 50;
        generateMap();
        cameraFollow = true;
    } else if (mode === 'team') {
        // larger world map
        worldWidth = 1400; worldHeight = 1000;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        tank.x = 60; tank.y = 60;
        generateMap();
        spawnTeamMode();
        cameraFollow = true;
    } else if (mode === 'duel') {
        // Duel mode (1vs1, shrinking map)
        worldWidth = 900 * 2; worldHeight = 700 * 2;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        tank.x = 100; tank.y = 100;
        tank.team = 0;
        
        // Initialize duel state (Rectangular / Grid-based shrinking)
        // navCell = 25. Let's align to grid.
        // Bounds in pixels
        duelState = {
            // Initial safe zone (full map)
            minX: 0,
            minY: 0,
            maxX: worldWidth,
            maxY: worldHeight,
            
            // Shrink config
            // User requested: "Shrinks gradually by cells"
            // Let's make it shrink every 2 seconds by 1 cell
            shrinkTimer: 0,
            shrinkInterval: 120, // frames (2 seconds per step)
            stepSize: 25, // 1 cell size
            minSize: 300 // Don't shrink to 0, leave a small arena
        };
        
        generateMap();
        spawnDuelMode();
        cameraFollow = true;
    } else if (mode === 'trial') {
        // Trial mode: FFA 1+7 bots, no rewards
        worldWidth = 1400; worldHeight = 1000;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        generateMap();
        spawnTrialMode();
        cameraFollow = true;
    } else if (mode === 'training') {
        // A clear, large practice ground with four specialized areas.
        window.currentTerrain = 'forest';
        worldWidth = 2300; worldHeight = 1550;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        generateTrainingMap();
        spawnTrainingMode();
        cameraFollow = true;
        // Show exit button
        const trainingExitBtn = document.getElementById('trainingExitBtn');
        if (trainingExitBtn) trainingExitBtn.style.display = 'block';
    } else if (mode === 'onevsall') {
        // One vs All: 4x map, player vs 7 allied enemy bots
        worldWidth = 900 * 4; worldHeight = 700 * 4;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        tank.team = 0;
        setTankHP(tankType);
        tank.alive = true; tank.respawnTimer = 0; tank.respawnCount = 0;
        generateMap();
        spawnOneVsAllMode();
        cameraFollow = true;
    } else if (mode === 'bossfight') {
        // Boss Fight: large fixed arena, player vs Hell Tank boss
        worldWidth = 1800; worldHeight = 1400;
        canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
        generateBossFightMap();
        spawnBossFightMode();
        cameraFollow = true;
    }

    sanitizeBattleSpawns();
    GameTerrain.setBiomeSpawns?.(tank, enemies, allies);
    
    // set current mode for runtime logic
    currentMode = mode;
    window.currentMode = currentMode;
    if (mode !== 'duel') duelState = null;

    if (modeModal) modeModal.style.display = 'none';
    if (mainMenu) mainMenu.style.display = 'none';
    gameState = 'playing';
    // Hide training exit button (unless training mode)
    const trainingExitBtn = document.getElementById('trainingExitBtn');
    if (trainingExitBtn && mode !== 'training') trainingExitBtn.style.display = 'none';
    
    // Initialize battle metrics
    gameStartTime = Date.now();
    playerDamageTaken = 0;
    playerMaxHpAtStart = tank.hp;
    battleEnemyCount = enemies.length;
    
    _lastMusicKey = ''; // force music switch on next updateMusic()
    navNeedsRebuild = true;
    if (typeof draw === 'function') draw();
}

// ─── Custom Map Mode (Map Editor → Play) ────────────────────────────────────
// Loads player-created map objects and starts a single-player game with no rewards.
window.startCustomMapMode = function(customObjects, worldW, worldH, enemySpawns, allySpawns, playerSpawn, enemyMode, customWinMsg, customLoseMsg, terrainType, triggers = []) {
    if (typeof menuSpectator !== 'undefined') menuSpectator = null;
    const cleanMap = removeNeutralMapData({ objects: [...(enemySpawns || []), ...(allySpawns || [])], triggers });
    const enemyCount = (enemySpawns || []).filter(spawn => spawn?.type !== 'neutral').length;
    if (Array.isArray(enemySpawns)) enemySpawns = cleanMap.objects.slice(0, enemyCount);
    if (Array.isArray(allySpawns)) allySpawns = cleanMap.objects.slice(enemyCount);
    triggers = cleanMap.triggers;

    battleSessionId++;
    window.currentTerrain = terrainType ? GameTerrain.normalize(terrainType) : GameTerrain.randomType();
    GameTerrain.resetBattle();
    // Keep separate message variants; newline-separated strings are supported for older maps.
    window._customMapWinMsg = normalizeCustomMapMessages(customWinMsg);
    window._customMapLoseMsg = normalizeCustomMapMessages(customLoseMsg);
    
    // Store all params needed to restart the custom map
    window._customMapParams = {
        customObjects: JSON.parse(JSON.stringify(customObjects)),
        worldW, worldH,
        enemySpawns: JSON.parse(JSON.stringify(enemySpawns)),
        allySpawns: JSON.parse(JSON.stringify(allySpawns)),
        playerSpawn: JSON.parse(JSON.stringify(playerSpawn)),
        enemyMode,
        customWinMsg: normalizeCustomMapMessages(customWinMsg),
        customLoseMsg: normalizeCustomMapMessages(customLoseMsg),
        terrainType,
        triggers: JSON.parse(JSON.stringify(triggers))
    };
    // Reset game state the same way startGame does
    if (tank.imitatorActive && tank.originalTankType) tankType = tank.originalTankType;
    else if (tank.imitatorActive) tankType = 'imitator';

    tank.turretAngle = 0;
    tank.team = 0;
    setTankHP(tankType); setTankSpeed(tankType);
    resetTankBattleEffects(tank);
    tank.artilleryMode = false; tank.artilleryTimer = 0;
    enemies = []; allies = []; bullets = []; flames = []; particles = []; electricRays = []; novaZones = [];
    playerDrones = []; enemyDrones = []; medicalZones = [];
    buratinoBarrages = []; musicalSoundWaves = []; mines = [];
    soundWaves = []; illusions = []; kamikazeGhosts = [];
    bossMeteors = [];
    tank.robotDroneCooldown = 0;

    if (godMode) { tank.hp = 100000; tank.maxHp = 100000; }

    tank.paralyzed = false; tank.paralyzedTime = 0; tank.frozenEffect = 0; tank.iceSlowed = false; tank.iceSlowedTime = 0;
    tank.confused = 0; tank.sandCurseTimer = 0; tank.sandBlindTimer = 0; tank.sandNoShootTimer = 0; tank.mirrorShieldActive = false; tank.mirrorShieldTimer = 0; tank.mirrorShieldCooldown = 0;
    tank.burovoyFireSlowTimer = 0; tank._burovoyFireSlowTick = false; tank.burovoyDrillParalysis = false; tank.burovoyOtherParalysisTime = 0;
    tank.burning = false; tank.burnTimer = 0; tank.burnDps = 0;
    tank.lastHitType = null; tank.lastHitTime = 0; tank.lastHitProjectileSize = null; tank.alive = true;
    tank.fireCooldown = 0; tank.flamethrowerShots = 0; tank.respawnTimer = 0; tank.respawnCount = 0;
    tank.myasnoyBurstFrames = 0; tank.myasnoyReloading = false;
    tank._reloadBarPrevious = 0; tank._reloadBarTotal = 0;
    tank._reloadBarProgress = 0; tank._reloadBarOpacity = 0; tank._reloadBarTime = undefined;
    tank.beamActive = false; tank.beamStart = 0; tank.beamCooldown = 0; tank.beamAngle = 0;
    tank.waterjetActive = false; tank.waterjetTimer = 0; tank.waterjetBeamLen = 0; tank.waterjetHitWall = false;
    tank.megaGasUsed = false; tank.plasmaBlastUsed = 0;
    tank.egyptianSwarmActive = false; tank.egyptianSwarmTimer = 0; tank.egyptianSwarmCooldown = 0;
    tank.burovoyUltCooldown = 0; tank.burovoyBurrowActive = false; tank.burovoyBurrowTimer = 0; tank.burovoyBurrowDuration = 180;
    tank.imitatorActive = false; tank.imitatorTimer = 0; tank.imitatorCooldown = 0;
    tank.originalTankType = null; tank.originalMaxHp = 250;
    tank.poisonTimer = 0; tank.invertedControls = 0; tank.disoriented = 0;
    tank.windPushVx = 0; tank.windPushVy = 0;
    resetTankMatchUltState(tank);
    tank.isAutopilotActive = false; tank.autoPilotTimer = 0; tank.autoPilotCooldown = 0;
    const mechEnergyLevel = (typeof getTankUpgrade === 'function') ? getTankUpgrade(tankType, 'energy') : 0;
    const mechBaseEnergy = tankType === 'mechShield' ? 130 : (tankType === 'mechRocket' ? 150 : 110);
    tank.mechMaxEnergy = mechBaseEnergy + mechEnergyLevel * 20;
    tank.mechEnergy = tank.mechMaxEnergy;
    tank.mechBurstShots = 0; tank.mechBurstDelay = 0; tank.mechBurstCannon = 0;
    tank.mechBurstCooldown = 0; tank.mechRocketUltCooldown = 0;
    tank.mechShieldActive = tankType === 'mechShield';
    tank.mechShieldFadeTimer = 0; tank.mechShieldHP = 300;
    tank.mechShieldMaxHP = 300; tank.mechShieldDamagePercent = 0;
    tank.isUltimateActive = false; tank.ultimateTimer = 0; tank.ultimateCooldown = 0; tank.iceUltimate = false;
    tank.romanShieldActive = false; tank.romanShieldTimer = 0; tank.romanShieldCooldown = 0;
    tank.myasnoyUltActive = false; tank.myasnoyUltTimer = 0; tank.myasnoyUltCooldown = 0;
    tank.myasnoyBodyBot = null; tank.myasnoyEyeUltCooldown = 0; tank.myasnoyAttackTimer = 0; tank.myasnoyAttackAngle = 0; tank.myasnoyAttackHitTargets = null; tank.myasnoyHypnoBeamTimer = 0;
    tank.myasnoySeparationAnim = 0; tank.myasnoySeparationAnimMax = 0;
    tank.myasnoySeparationStartX = 0; tank.myasnoySeparationStartY = 0;
    tank.myasnoySeparationTargetX = 0; tank.myasnoySeparationTargetY = 0;

    // Recalculate canvas size for current orientation
    DISPLAY_W = window.innerWidth;
    DISPLAY_H = window.innerHeight;
    canvas.style.width = DISPLAY_W + 'px';
    canvas.style.height = DISPLAY_H + 'px';

    // World setup
    worldWidth  = worldW || 900;
    worldHeight = worldH || 700;
    canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;

    const _spawnMarkerToTankPos = (spawn, w = 38, h = 38, fallbackX = 0, fallbackY = 0) => {
        if (!spawn) return { x: fallbackX, y: fallbackY };
        const spawnW = typeof spawn.w === 'number' ? spawn.w : 50;
        const spawnH = typeof spawn.h === 'number' ? spawn.h : 50;
        return {
            x: spawn.x + (spawnW - w) / 2,
            y: spawn.y + (spawnH - h) / 2
        };
    };

    // Player uses the editor marker directly instead of being redistributed around it
    const _playerSpawnPos = _spawnMarkerToTankPos(playerSpawn, tank.w, tank.h, 50, DISPLAY_H - 80);
    tank.x = _playerSpawnPos.x;
    tank.y = _playerSpawnPos.y;
    cameraFollow = true;

    // Inject custom objects (with correct colors)
    const OBJ_COLORS = { wall: '#3a3a3a', woodenWall: '#6e4f35', box: '#8b5a2b', barrel: '#7a4d2a' };
    objects = customObjects.map(o => ({ ...o, color: OBJ_COLORS[o.type] || '#888' }));

    // Spawn enemies: use editor-placed markers if provided, otherwise corners
    // Full type pool matching other game modes
    const _allEnemyTypes = ['normal','ice','fire','buratino','toxic','plasma','musical',
                            'illuminat','mirror','machinegun','waterjet','buckshot',
                            'egyptian','electric','burovoy','burovoy','burovoy','robot','medical','mine','time','imitator','roman','air','mechDiy','mechShield'];
    const _typeColorMap = {
        normal:'#e74c3c',   ice:'#54d1e8',    fire:'#e67e22',   buratino:'#9b59b6',
        toxic:'#2ecc71',    plasma:'#3498db',  musical:'#e91e63', illuminat:'#f1c40f',
        mirror:'#85c1e9',   egyptian:'#c89b3c', machinegun:'#c0392b', waterjet:'#1abc9c', buckshot:'#2ecc71',
        electric:'#f39c12', burovoy:'#8b1e13', robot:'#2c3e50',   medical:'#27ae60', mine:'#8e44ad',
        time:'#16a085',     imitator:'#7f8c8d', roman:'#c0392b'
    };
    const spawnPositions = Array.isArray(enemySpawns)
        ? enemySpawns.map(o => _spawnMarkerToTankPos(o, 38, 38, o.x + 6, o.y + 6))
        : [
            { x: worldWidth - 80,  y: 80 },
            { x: 80,               y: worldHeight - 80 },
            { x: worldWidth - 80,  y: worldHeight - 80 },
            { x: worldWidth / 2,   y: 80 },
        ];
    enemies = spawnPositions.map((pos, i) => {
        const spawn = enemySpawns?.[i] || {};
        const selectedType = spawn.tankType;
        const tt = isCustomMapTankType(selectedType) ? selectedType
            : _allEnemyTypes[Math.floor(Math.random() * _allEnemyTypes.length)];
        // In 'solo' mode each enemy gets its own team (2, 3, 4...) so they fight each other
        const teamId = enemyMode === 'custom' && Number.isInteger(spawn.team) && spawn.team >= 1 && spawn.team <= 4
            ? spawn.team : (enemyMode === 'solo' ? i + 2 : 1);
        const health = Number.isInteger(spawn.health) && spawn.health >= 1 && spawn.health <= 100000
            ? spawn.health : (tankMaxHpByType[tt] || window.mechMaxHpByType?.[tt] || 300);
        return {
            x: pos.x, y: pos.y, w: 38, h: 38,
            color: _typeColorMap[tt] || '#e74c3c',
            tankType: tt,
            hp: health, maxHp: health,
            customName: typeof spawn.customName === 'string' ? spawn.customName.slice(0, 32) : '',
            customLabel: typeof spawn.customLabel === 'string' ? spawn.customLabel.slice(0, 64) : '',
            editorId: spawn.id, customTeam: spawn.team || 1,
            allyTeam: spawn.allyTeam || 1,
            turretAngle: 0, baseAngle: 0,
            speed: (tankMaxSpeedByType[tt] || window.mechMaxSpeedByType?.[tt] || 3.2),
            trackOffset: 0, alive: true, team: teamId,
            stuckCount: 0, fireCooldown: 0,
            dodgeAccuracy: 0.7 + Math.random() * 0.25,
            paralyzed: false, paralyzedTime: 0,
            robotDroneCooldown: 0
        };
    });

    // Spawn allies (friendly tanks on player team) on their exact editor markers
    const alliedTanks = (allySpawns && allySpawns.length > 0) ? allySpawns.map((spawn, i) => {
        const tt = isCustomMapTankType(spawn.tankType) ? spawn.tankType
            : _allEnemyTypes[Math.floor(Math.random() * _allEnemyTypes.length)];
        const spawnPos = _spawnMarkerToTankPos(spawn, 38, 38, tank.x + 50 + i * 44, tank.y);
        const health = Number.isInteger(spawn.health) && spawn.health >= 1 && spawn.health <= 100000
            ? spawn.health : (tankMaxHpByType[tt] || window.mechMaxHpByType?.[tt] || 300);
        return {
            x: spawnPos.x, y: spawnPos.y, w: 38, h: 38,
            color: _typeColorMap[tt] || '#2ecc71',
            tankType: tt,
            hp: health, maxHp: health,
            customName: typeof spawn.customName === 'string' ? spawn.customName.slice(0, 32) : '',
            customLabel: typeof spawn.customLabel === 'string' ? spawn.customLabel.slice(0, 64) : '',
            editorId: spawn.id, customTeam: spawn.team || 1,
            allyTeam: spawn.allyTeam || 1,
            turretAngle: 0, baseAngle: 0,
            speed: (tankMaxSpeedByType[tt] || window.mechMaxSpeedByType?.[tt] || 3.2),
            trackOffset: 0, alive: true, team: -(spawn.allyTeam || 1),
            stuckCount: 0, fireCooldown: 0,
            dodgeAccuracy: 0.7 + Math.random() * 0.25,
            paralyzed: false, paralyzedTime: 0,
            robotDroneCooldown: 0
        };
    }) : [];
    
    // Add allied tanks to allies array (they fight alongside the player)
    allies = allies.concat(alliedTanks);

    window._customMapTriggerState = {
        ticks: 0, enemyMode, nextTeam: enemies.length + 2, fired: new Set(),
        hadHostiles: enemies.length > 0,
        rules: validateCustomMapTriggers(triggers, [...(enemySpawns || []), ...(allySpawns || [])]) ? [] : JSON.parse(JSON.stringify(triggers)),
        units: new Map([...enemies, ...allies].filter(unit => unit.editorId).map(unit => [unit.editorId, unit]))
    };

    sanitizeBattleSpawns();
    GameTerrain.setBiomeSpawns?.(tank, enemies, allies);

    // Mark as custom map (disables all rewards in win-lose logic)
    window._customMapActive = true;
    currentMode = 'custom';
    window.currentMode = currentMode;

    if (modeModal) modeModal.style.display = 'none';
    if (mainMenu)  mainMenu.style.display  = 'none';
    const mapEditorModal = document.getElementById('mapEditorModal');
    if (mapEditorModal) mapEditorModal.style.display = 'none';

    gameState = 'playing';
    lastResultState = null;
    if (typeof syncResultOverlay === 'function') syncResultOverlay('playing');

    gameStartTime = Date.now();
    playerDamageTaken = 0;
    playerMaxHpAtStart = tank.hp;
    battleEnemyCount = enemies.length;

    _lastMusicKey = '';
    navGrid = null;
    navNeedsRebuild = true;
    if (typeof draw === 'function') draw();
};

const prepareCustomBattle = window.startCustomMapMode;
window.startCustomMapMode = (...args) => loadBattle(() => prepareCustomBattle(...args));

function validateCustomMapTriggers(rules, markers) {
    if (!Array.isArray(rules) || rules.length > 500) return 'Слишком много триггеров на карте';
    const ids = new Set();
    const counts = new Map(), slots = new Map();
    for (const marker of markers) {
        if (!marker || marker.id === undefined) continue;
        if (typeof marker.id !== 'string' || !marker.id || marker.id.length > 64 || ids.has(marker.id)) return 'Некорректный или повторяющийся ID бота';
        if (['enemy', 'ally'].includes(marker.type) || marker.type === undefined) ids.add(marker.id);
    }
    for (const rule of rules) {
        if (!rule || !['timer', 'destroyed'].includes(rule.when) || !Array.isArray(rule.targets) ||
            !rule.targets.length || rule.targets.length > 125 || new Set(rule.targets).size !== rule.targets.length || rule.targets.some(id => !ids.has(id))) return 'Триггер ссылается на удалённого бота';
        if (rule.when === 'timer' && (!Number.isFinite(rule.seconds) || rule.seconds < 0 || rule.seconds > 3600)) return 'Некорректное время триггера';
        if (rule.enabled !== undefined && typeof rule.enabled !== 'boolean') return 'Некорректное состояние триггера';
        if (rule.slot !== undefined && (rule.when !== 'timer' || !Number.isInteger(rule.slot) || rule.slot < 2 || rule.slot > 5 || rule.seconds < 0.1)) return 'Слоты 2–5 доступны только для таймеров от 0,1 секунды';
        for (const id of rule.targets) {
            counts.set(id, (counts.get(id) || 0) + 1);
            if (counts.get(id) > 4) return 'У танка может быть только 4 триггера после начала боя';
            if (rule.slot !== undefined) {
                const key = id + ':' + rule.slot;
                if (slots.has(key)) return 'У танка повторяется слот триггера';
                slots.set(key, true);
            }
        }
        if (rule.when === 'destroyed' && !ids.has(rule.sourceId)) return 'Не выбран бот для условия триггера';
        if (!rule.changes || typeof rule.changes !== 'object' || Array.isArray(rule.changes) || !Object.keys(rule.changes).length) return 'В триггере нет изменений';
        for (const [key, value] of Object.entries(rule.changes)) {
            if (key === 'tankType' && (value === '' || isCustomMapTankType(value))) continue;
            if (key === 'health' && (value === null || (Number.isInteger(value) && value >= 1 && value <= 100000))) continue;
            if (key === 'customName' && typeof value === 'string' && value.length <= 32) continue;
            if (key === 'customLabel' && typeof value === 'string' && value.length <= 64) continue;
            if (key === 'type' && ['enemy', 'ally'].includes(value)) continue;
            if (key === 'team' && Number.isInteger(value) && value >= 1 && value <= 4) continue;
            if (key === 'allyTeam' && Number.isInteger(value) && value >= 1 && value <= 4) continue;
            return 'Некорректное действие триггера';
        }
    }
    return null;
}

function normalizeCustomMapMessages(value) {
    return (Array.isArray(value) ? value : typeof value === 'string' ? value.split('\n') : [])
        .filter(message => typeof message === 'string').map(message => message.trim().slice(0, 200)).filter(Boolean).slice(0, 20);
}

function removeNeutralMapData(map) {
    if (!map || typeof map !== 'object' || !Array.isArray(map.objects)) return map;
    const removed = new Set(map.objects.filter(object => object?.type === 'neutral').map(object => object.id).filter(Boolean));
    const objects = map.objects.filter(object => object?.type !== 'neutral').map(object => {
        if (!object || typeof object !== 'object' || !Object.hasOwn(object, 'neutralSettings')) return object;
        const copy = { ...object }; delete copy.neutralSettings; return copy;
    });
    const result = { ...map, objects };
    if (Array.isArray(map.triggers)) result.triggers = map.triggers.flatMap(rule => {
        if (!rule || typeof rule !== 'object' || !Array.isArray(rule.targets) || !rule.changes || typeof rule.changes !== 'object') return [rule];
        if (rule.when === 'destroyed' && removed.has(rule.sourceId)) return [];
        const targets = rule.targets.filter(id => !removed.has(id));
        const changes = { ...rule.changes };
        delete changes.neutralSettings;
        if (changes.type === 'neutral') delete changes.type;
        return targets.length && Object.keys(changes).length ? [{ ...rule, targets, changes }] : [];
    });
    return result;
}

function updateCustomMapTriggers() {
    const state = window._customMapTriggerState;
    if (currentMode !== 'custom' || gameState !== 'playing' || !state || (typeof window.isPaused === 'function' && window.isPaused())) return;
    state.ticks++;
    state.rules.forEach((rule, index) => {
        if (state.fired.has(index) || rule.enabled === false) return;
        const source = state.units.get(rule.sourceId);
        const ready = rule.when === 'timer' ? state.ticks >= rule.seconds * 60
            : source && (source.hp <= 0 || source.alive === false || (!enemies.includes(source) && !allies.includes(source)));
        if (!ready) return;
        state.fired.add(index);
        for (const id of rule.targets) {
            let unit = state.units.get(id);
            if (!unit || unit.hp <= 0 || unit.alive === false || (!enemies.includes(unit) && !allies.includes(unit))) continue;
            const changes = rule.changes;
            if (Object.hasOwn(changes, 'tankType')) {
                const types = [...Object.keys(tankMaxHpByType), ...Object.keys(window.mechMaxHpByType || {})].filter(isCustomMapTankType);
                const type = changes.tankType || types[Math.floor(Math.random() * types.length)];
                const hp = tankMaxHpByType[type] || window.mechMaxHpByType?.[type] || 300;
                const replacement = { x: unit.x, y: unit.y, w: unit.w, h: unit.h, color: unit.color,
                    team: unit.team, editorId: id, customTeam: unit.customTeam, customName: unit.customName, customLabel: unit.customLabel,
                    allyTeam: unit.allyTeam,
                    tankType: type, hp, maxHp: hp, speed: tankMaxSpeedByType[type] || window.mechMaxSpeedByType?.[type] || 3.2,
                    turretAngle: unit.turretAngle || 0, baseAngle: unit.baseAngle || 0, trackOffset: 0,
                    alive: true, stuckCount: 0, fireCooldown: 0, dodgeAccuracy: 0.8, robotDroneCooldown: 0 };
                for (const group of [enemies, allies]) {
                    const position = group.indexOf(unit);
                    if (position >= 0) group[position] = replacement;
                }
                for (const drone of [...playerDrones, ...enemyDrones]) if (drone.commander === unit) drone.commander = replacement;
                unit = replacement; state.units.set(id, unit);
            }
            if (Object.hasOwn(changes, 'health')) {
                unit.hp = unit.maxHp = changes.health ?? (tankMaxHpByType[unit.tankType] || window.mechMaxHpByType?.[unit.tankType] || 300);
            }
            if (Object.hasOwn(changes, 'customName')) unit.customName = changes.customName;
            if (Object.hasOwn(changes, 'customLabel')) unit.customLabel = changes.customLabel;
            if (Object.hasOwn(changes, 'team')) unit.customTeam = changes.team;
            if (Object.hasOwn(changes, 'allyTeam')) unit.allyTeam = changes.allyTeam;
            const wasAlly = allies.includes(unit);
            const toAlly = changes.type ? changes.type === 'ally' : wasAlly;
            if (toAlly !== wasAlly) {
                const from = wasAlly ? allies : enemies, to = toAlly ? allies : enemies;
                from.splice(from.indexOf(unit), 1); to.push(unit);
                unit.path = []; unit.pathIndex = 0; unit.pathRecalc = 0;
            }
            unit.team = toAlly ? -(unit.allyTeam || 1) : state.enemyMode === 'custom' ? unit.customTeam || 1
                : state.enemyMode === 'solo' ? (wasAlly ? state.nextTeam++ : unit.team) : 1;
            if (!toAlly) state.hadHostiles = true;
            for (const drone of [...playerDrones, ...enemyDrones]) {
                if (drone.commander === unit) { drone.team = unit.team; drone.owner = toAlly ? 'player' : 'enemy'; drone.target = null; }
            }
        }
    });
}

                // very large world (6x single)
                worldWidth = 900 * 6; worldHeight = 700 * 6;
                // keep display canvas small for performance
                canvas.width = DISPLAY_W; canvas.height = DISPLAY_H;
if (modeTeam) modeTeam.addEventListener('click', () => startGame('team'));
if (modeSingle) modeSingle.addEventListener('click', () => startGame('single'));
if (modeOneVsAll) modeOneVsAll.addEventListener('click', () => startGame('onevsall'));

if (modeCancel) modeCancel.addEventListener('click', () => { if (modeModal) modeModal.style.display = 'none'; });

// Shop button handler
const shopModal = document.getElementById('shopModal');
const characterModal = document.getElementById('characterModal');
const shopBtn = document.getElementById('shopBtn');
const characterBtn = document.getElementById('characterBtn');
const buyMiniContainer = document.getElementById('buyMiniContainer');
const buyContainer = document.getElementById('buyContainer');
const buySuperContainer = document.getElementById('buySuperContainer');
const buyGlitchContainer = document.getElementById('buyGlitchContainer');
const buyMythicContainer = document.getElementById('buyMythicContainer');
const buyOmegaContainer = document.getElementById('buyOmegaContainer');
const buyAlphaContainer = document.getElementById('buyAlphaContainer');
const buyMechPartsContainer = document.getElementById('buyMechPartsContainer');
const shopCancel = document.getElementById('shopCancel');
const characterCancel = document.getElementById('characterCancel');
const trophyRoadBtn = document.getElementById('trophyRoadBtn');
const trophyRoadModal = document.getElementById('trophyRoadModal');
const closeTrophyRoad = document.getElementById('closeTrophyRoad');
// Quick silent scan: called before opening shop or character screens
function _quickResourceScan() {
    if (coins < 0 || gems < 0 || parts < 0) {
        showNegativeResourcePunishment();
        return true; // blocked
    }
    return false;
}

if (shopBtn) shopBtn.addEventListener('click', () => {
    if (_quickResourceScan()) return;
    if (shopModal) {
        shopModal.classList.toggle('mobile-controls-layout', !!window.deviceModeMobile);
        shopModal.style.display = 'flex';
        // Reset to Containers tab
        document.querySelectorAll('.shop-tab-pane').forEach(p => p.style.display = 'none');
        const firstPane = document.getElementById('shopTabContainers');
        if (firstPane) firstPane.style.display = 'grid';
        document.querySelectorAll('.shop-tab-btn').forEach(b => b.classList.remove('shop-tab-active'));
        const firstBtn = document.querySelector('[data-shop-tab="shopTabContainers"]');
        if (firstBtn) firstBtn.classList.add('shop-tab-active');
        window.ContainerArt?.showShop();
        window.CosmeticShop?.showShop();
    }
    _renderLimitedShopItems();
    processNextContainer();
});
if (characterBtn) characterBtn.addEventListener('click', () => { 
    if (_quickResourceScan()) return;
    if (characterModal) { 
        characterModal.classList.toggle('mobile-controls-layout', !!window.deviceModeMobile);
        characterModal.style.display = 'flex';
        // Reset to Tanks tab
        const charGridTanks = document.getElementById('charGridTanks');
        const charGridMechs = document.getElementById('charGridMechs');
        const charTabTanks = document.getElementById('charTabTanks');
        const charTabMechs = document.getElementById('charTabMechs');
        if (charGridTanks && charGridMechs && charTabTanks && charTabMechs) {
            charGridTanks.style.display = 'grid';
            charGridMechs.style.display = 'none';
            charTabTanks.classList.add('char-tab-active');
            charTabMechs.classList.remove('char-tab-active');
        }
        drawCharacterPreviews(); 
        updateShopButtonStyles();
        // Show kamikaze entry only if owned
        const _kEntry = document.getElementById('kamikazeTankEntry');
        if (_kEntry) _kEntry.style.display = unlockedTanks.includes('kamikaze') ? '' : 'none';
        // Show myasnoy entry only if owned
        const _myEntry = document.getElementById('myasnoyTankEntry');
        if (_myEntry) _myEntry.style.display = unlockedTanks.includes('myasnoy') ? '' : 'none';
    } 
});
if (trophyRoadBtn) trophyRoadBtn.addEventListener('click', () => { if (trophyRoadModal) { trophyRoadModal.style.display = 'flex'; generateTrophyRoad(); } });
if (shopCancel) shopCancel.addEventListener('click', () => {
    if (shopModal) shopModal.style.display = 'none';
    window.ContainerArt?.hideShop();
    window.CosmeticShop?.hideShop();
});
function closeCharacterModal() {
    if (characterModal) characterModal.style.display = 'none';
    if (typeof stopCharacterPreviewAnimations === 'function') stopCharacterPreviewAnimations();
}
if (characterCancel) characterCancel.addEventListener('click', closeCharacterModal);

// Character tabs switching
const charTabTanks = document.getElementById('charTabTanks');
const charTabMechs = document.getElementById('charTabMechs');
const charGridTanks = document.getElementById('charGridTanks');
const charGridMechs = document.getElementById('charGridMechs');

if (charTabTanks && charTabMechs && charGridTanks && charGridMechs) {
    charTabTanks.addEventListener('click', () => {
        charGridTanks.style.display = 'grid';
        charGridMechs.style.display = 'none';
        charTabTanks.classList.add('char-tab-active');
        charTabMechs.classList.remove('char-tab-active');
        if (typeof drawCharacterPreviews === 'function') drawCharacterPreviews();
    });
    charTabMechs.addEventListener('click', () => {
        charGridTanks.style.display = 'none';
        charGridMechs.style.display = 'grid';
        charTabMechs.classList.add('char-tab-active');
        charTabTanks.classList.remove('char-tab-active');
        if (typeof drawCharacterPreviews === 'function') drawCharacterPreviews();
    });
}

// Shop tab switching
const shopTabBtns = document.querySelectorAll('.shop-tab-btn');
if (shopTabBtns.length) {
    shopTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-shop-tab');
            // Hide all panes
            document.querySelectorAll('.shop-tab-pane').forEach(p => p.style.display = 'none');
            // Show selected pane
            const target = document.getElementById(targetId);
            if (target) target.style.display = targetId === 'shopTabContainers' ? 'grid' : 'flex';
            if (targetId === 'shopTabContainers') window.ContainerArt?.showShop();
            else window.ContainerArt?.hideShop();
            if (targetId === 'shopTabCosmetics') window.CosmeticShop?.open();
            else window.CosmeticShop?.close();
            // Update active button
            shopTabBtns.forEach(b => b.classList.remove('shop-tab-active'));
            btn.classList.add('shop-tab-active');
        });
    });
}

if (closeTrophyRoad) closeTrophyRoad.addEventListener('click', () => { if (trophyRoadModal) trophyRoadModal.style.display = 'none'; });

// Command modal handlers (commandExecute/commandCancel/helpClose) are wired in src/admin.js

// Duel mode handler
const modeDuel = document.getElementById('modeDuel');
if (modeDuel) modeDuel.addEventListener('click', () => startGame('duel'));

// Boss Fight mode handler
const modeBossFight = document.getElementById('modeBossFight');
if (modeBossFight) modeBossFight.addEventListener('click', () => startGame('bossfight'));

// processDevCommand and all modal event handlers are in src/admin.js

// Win/lose overlay moved to src/win-lose.js
// See src/win-lose.js for the result UI, messages and helper

// Version modal
const versionModal = document.getElementById('versionModal');
const versionClose = document.getElementById('versionClose');
if (versionClose) versionClose.addEventListener('click', () => { if (versionModal) versionModal.style.display = 'none'; });
// Закрытие модалки при клике на фон
if (versionModal) {
    versionModal.addEventListener('click', (e) => {
        if (e.target === versionModal) {
            versionModal.style.display = 'none';
        }
    });
}

for (const [type, price] of Object.entries(CONTAINER_TOKEN_PRICES)) {
    const button = document.querySelector(`[data-container-type="${type}"] .btn-buy`);
    if (button) button.textContent = `Купить (${price} жетонов)`;
}

if (buyMiniContainer) buyMiniContainer.addEventListener('click', () => showContainerFlow('mini'));
if (buyContainer) buyContainer.addEventListener('click', () => showContainerFlow('bronze'));
if (buySuperContainer) buySuperContainer.addEventListener('click', () => showContainerFlow('legendary'));
if (buyGlitchContainer) buyGlitchContainer.addEventListener('click', () => showContainerFlow('glitch'));
if (buyMythicContainer) buyMythicContainer.addEventListener('click', () => showContainerFlow('mythic'));
if (buyOmegaContainer) buyOmegaContainer.addEventListener('click', () => showContainerFlow('omega'));
if (buyAlphaContainer) buyAlphaContainer.addEventListener('click', () => showContainerFlow('alpha'));
if (buyMechPartsContainer) buyMechPartsContainer.addEventListener('click', () => showContainerFlow('mechParts'));

// ── Promo codes ─────────────────────────────────────────────────────────────
// Known promo codes: code → { reward function, message }
const _PROMO_CODES = {
    'EM5p7#89': { reward: function() { gems += 15; tokens += 50; }, msg: '✅ Промокод активирован! Получено 15 гемов и 50 жетонов' },
    'ECONOMY2026': { reward: function() {
        tokens += 100;
        if (!achievementData.claimed) achievementData.claimed = {};
        achievementData.claimed.icon_economy_veteran = true;
        saveAchievements();
    }, msg: '✅ Промокод активирован! Получено 100 жетонов и иконка «Ветеран экономики»' },
    'gyth6-0%99^#8/*0': { reward: function() { gems += 20; localStorage.setItem('tankGems', gems); updateCoinDisplay(); }, msg: '✅ Промокод активирован! Получено 20 💎' },
    'hypt98yh&|)?pon6':  { reward: function() { coins += 200; localStorage.setItem('tankCoins', coins); updateCoinDisplay(); }, msg: '✅ Промокод активирован! Получено 200 🪙' },
    'megrui89)-+*_}]{':  { reward: function() { parts += 50; localStorage.setItem('tankParts', parts); updateCoinDisplay(); }, msg: '✅ Промокод активирован! Получено 50 🔧' },
    'tank8(0)+-_&54$3':  { reward: function() {
        if (!achievementData.claimed) achievementData.claimed = {};
        achievementData.claimed['icon_tank'] = true;
        saveAchievements();
        _refreshSpecialIconButtons();
        updateCoinDisplay();
    }, msg: '✅ Промокод активирован! Получена уникальная иконка «Tank» 💎' }
};
function _getUsedPromos() {
    try { return JSON.parse(localStorage.getItem('tankPromoUsed') || '[]'); } catch(e) { return []; }
}
function _markPromoUsed(code) {
    const used = _getUsedPromos();
    used.push(code);
    localStorage.setItem('tankPromoUsed', JSON.stringify(used));
}
(function _initPromoUI() {
    const btn = document.getElementById('promoActivateBtn');
    const input = document.getElementById('promoCodeInput');
    const result = document.getElementById('promoResult');
    if (!btn || !input || !result) return;

    function activate() {
        const code = (input.value || '').trim();
        if (!code) { result.innerHTML = '<span style="color:#e74c3c;">Введите промокод.</span>'; return; }
        const used = _getUsedPromos();
        if (used.includes(code)) {
            result.innerHTML = '<span style="color:#e74c3c;">❌ Промокод уже использован.</span>';
            return;
        }
        const entry = _PROMO_CODES[code];
        if (!entry) {
            result.innerHTML = '<span style="color:#e74c3c;">❌ Неверный промокод.</span>';
            return;
        }
        entry.reward();
        _markPromoUsed(code);
        if (typeof saveProgress === 'function') saveProgress();
        updateCoinDisplay();
        input.value = '';
        result.innerHTML = '<span style="color:#2ecc71;">' + entry.msg + '</span>';
    }

    btn.addEventListener('click', activate);
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') activate(); });
})();
// ────────────────────────────────────────────────────────────────────────────

function _renderLimitedShopItems() {
    const container = document.getElementById('limitedItemsContainer');
    if (!container) return;
    container.innerHTML = '';

    const tankId = 'myasnoy';
    const price = (typeof tankGemPrices !== 'undefined' && tankGemPrices[tankId]) ? tankGemPrices[tankId] : 500;
    const owned = typeof unlockedTanks !== 'undefined' && unlockedTanks.includes(tankId);
    const canAfford = typeof gems !== 'undefined' && gems >= price;

    let btnHtml;
    if (owned) {
        btnHtml = `<button onclick="showTankDetail('myasnoy')" style="margin-top:12px;padding:8px 24px;background:#2d6a2d;border:2px solid #27ae60;border-radius:8px;color:#d9ffd9;font-weight:bold;font-size:14px;cursor:pointer;box-shadow:0 3px 0 rgba(18,70,18,0.85);">✓ В коллекции</button>`;
    } else if (canAfford) {
        btnHtml = `<button onclick="window._buyLimitedTank('myasnoy')" style="margin-top:12px;padding:8px 24px;background:linear-gradient(90deg,#b02020,#7a0000);border:2px solid #cc2020;border-radius:8px;color:#fff;font-weight:bold;font-size:14px;cursor:pointer;box-shadow:0 3px 0 rgba(80,0,0,0.8);">Купить за ${price} 💎</button>`;
    } else {
        btnHtml = `<button disabled style="margin-top:12px;padding:8px 24px;background:#2a0a0a;border:2px solid #5a1a1a;border-radius:8px;color:#5a1a1a;font-weight:bold;font-size:14px;cursor:not-allowed;">Купить за ${price} 💎</button>`;
    }

    container.innerHTML = `
    <div style="background:linear-gradient(180deg,#2d0000 0%,#180000 100%);border:2px solid #ff4400;border-radius:14px;padding:14px;width:220px;text-align:center;box-shadow:0 0 20px rgba(255,68,0,0.24);">
        <div style="margin-bottom:10px;font-size:11px;font-weight:900;letter-spacing:2px;color:#ffb08a;">ЛИМИТИРОВАННЫЙ</div>
        <canvas id="myasnoyShopCanvas" width="150" height="150" style="display:block;margin:0 auto 10px;border:2px solid #ff4400;border-radius:8px;box-shadow:0 0 10px #ff4400;"></canvas>
        <div style="margin:0 0 12px;font-size:22px;font-weight:900;color:#ff5a38;text-shadow:0 0 10px rgba(255,68,0,0.45);"><span style="font-family:'Segoe UI Emoji','Noto Color Emoji','Apple Color Emoji',sans-serif;">&#129656;</span> Мясной</div>
        ${btnHtml}
    </div>`;

    // Draw tank preview on the shop canvas
    requestAnimationFrame(() => {
        const shopCv = document.getElementById('myasnoyShopCanvas');
        if (!shopCv || typeof drawTankOn !== 'function') return;
        const shopCtx = shopCv.getContext('2d');
        const w = shopCv.width, h = shopCv.height;
        // Dark flesh background
        const bg = shopCtx.createRadialGradient(w*0.35, h*0.3, 0, w/2, h/2, w*0.75);
        bg.addColorStop(0, '#3a0808'); bg.addColorStop(0.6, '#220404'); bg.addColorStop(1, '#0e0000');
        shopCtx.fillStyle = bg; shopCtx.fillRect(0, 0, w, h);
        // Subtle red vignette border
        const vgn = shopCtx.createRadialGradient(w/2, h/2, w*0.28, w/2, h/2, w*0.72);
        vgn.addColorStop(0, 'rgba(0,0,0,0)'); vgn.addColorStop(1, 'rgba(60,0,0,0.55)');
        shopCtx.fillStyle = vgn; shopCtx.fillRect(0, 0, w, h);
        // Draw tank centered without clipping the flesh spikes
        const side = Math.min(w, h) * 0.50;
        drawTankOn(shopCtx, w/2, h/2, side, side, '#c03030', 0, 1, 'myasnoy', null, 0);
    });
}

function _buyLimitedTank(tankId) {
    const price = (typeof tankGemPrices !== 'undefined' && tankGemPrices[tankId]) ? tankGemPrices[tankId] : 400;
    if (typeof unlockedTanks !== 'undefined' && unlockedTanks.includes(tankId)) {
        if (typeof showNotification === 'function') showNotification('✓ Уже в коллекции', '#27ae60');
        return;
    }
    if (typeof gems === 'undefined' || gems < price) {
        if (typeof showNotification === 'function') showNotification('❌ Недостаточно гемов! Нужно ' + price + ' 💎', '#e74c3c');
        return;
    }
    gems -= price;
    if (typeof unlockedTanks !== 'undefined') unlockedTanks.push(tankId);
    // Show entry in character modal if it exists
    const kEntry = document.getElementById(tankId + 'TankEntry');
    if (kEntry) kEntry.style.display = '';
    if (typeof saveProgress === 'function') saveProgress();
    if (typeof updateCoinDisplay === 'function') updateCoinDisplay();
    if (typeof showNotification === 'function') showNotification('🎉 Танк «Мясной» разблокирован!', '#ff4400');
    _renderLimitedShopItems();
}

const containerFlowModal = document.getElementById('containerFlowModal');
const containerFlowPreview = document.getElementById('containerFlowPreview');
const containerFlowText = document.getElementById('containerFlowText');
const containerDropArea = document.getElementById('containerDropArea');
const containerFlowCancel = document.getElementById('containerFlowCancel');

let containerFlowType = null;
let containerDropTimers = [];
let containerShowingRewards = false;
let containerDropActive = false;
let containerQueue = (() => {
    try {
        const saved = JSON.parse(localStorage.getItem('pendingFreeContainers') || '[]');
        const validTypes = ['mini', 'bronze', 'legendary', 'glitch', 'mythic', 'omega', 'alpha', 'mechParts'];
        if (!Array.isArray(saved)) return [];
        return saved.filter(entry => validTypes.includes(typeof entry === 'string' ? entry : entry?.type))
            .map(entry => typeof entry === 'string' || /^#[0-9a-f]{6}$/i.test(entry.leagueColor || '') ? entry : entry.type);
    } catch (e) { return []; }
})();
let isFromTrophyRoad = false; // Track if container is from trophy road

// Process next container in queue
function processNextContainer() {
    if (containerFlowType || containerDropActive || !containerQueue.length) return;
    isFromTrophyRoad = true;
    const entry = containerQueue[0];
    containerFlowType = typeof entry === 'string' ? entry : entry.type;
    const leagueColor = typeof entry === 'object' ? entry.leagueColor : null;
    if (containerFlowModal && leagueColor) {
        containerFlowModal.dataset.leagueReward = 'true';
        containerFlowModal.style.setProperty('--league-color', leagueColor);
    }
    updateContainerFlowStage('intro');
    if (containerDropArea) {
        containerDropArea.innerHTML = '';
        containerDropArea.classList.remove('active');
    }
    if (containerFlowModal) containerFlowModal.style.display = 'flex';
    window.ContainerArt?.showFlow(containerFlowType, leagueColor);
}

function clearContainerDropTimers() {
    containerDropTimers.forEach((id) => clearTimeout(id));
    containerDropTimers = [];
    containerDropActive = false;
    if (containerDropArea) containerDropArea.classList.remove('active');
}

function closeContainerFlow() {
    containerShowingRewards = false;
    if (window.rewardRevealTimer) clearTimeout(window.rewardRevealTimer);
    window.rewardRevealTimer = null;
    const stage = document.getElementById('containerRewardStage');
    const card = stage && stage.querySelector('.reward-box');
    if (card) {
        if (window.rewardTankAnimId) cancelAnimationFrame(window.rewardTankAnimId);
        window.rewardTankAnimId = null;
        document.getElementById('rewardIconContainer').innerHTML = '';
        document.getElementById('rewardModal').appendChild(card);
    }
    if (stage) stage.hidden = true;
    if (containerFlowModal) {
        delete containerFlowModal.dataset.stage;
        delete containerFlowModal.dataset.glitchBurst;
        delete containerFlowModal.dataset.leagueReward;
        containerFlowModal.style.removeProperty('--league-color');
    }
    if (containerFlowModal) containerFlowModal.style.display = 'none';
    window.ContainerArt?.hideFlow();
    clearContainerDropTimers();
    if (containerDropArea) containerDropArea.innerHTML = '';
    const hintEl = document.querySelector('.container-flow-hint');
    if (hintEl) hintEl.style.display = '';
    containerFlowType = null;
    isFromTrophyRoad = false;
}

function updateContainerFlowStage(stage) {
    if (!containerFlowType || !containerFlowText || !containerFlowPreview) return;
    if (containerFlowModal) {
        containerFlowModal.dataset.containerType = containerFlowType;
        containerFlowModal.dataset.stage = stage;
    }
    // Toggle Cancel button visibility based on stage
    if (containerFlowCancel) {
        containerFlowCancel.style.display = (stage === 'intro') ? '' : 'none';
        containerFlowCancel.disabled = (stage !== 'intro');
    }
    const introText = {
        mini: 'Нажми на мини контейнер!',
        bronze: 'Нажми на бронзовый контейнер!',
        legendary: 'Нажми на легендарный контейнер!',
        glitch: 'Нажми на глючный контейнер!',
        mythic: 'Нажми на мифический контейнер!',
        omega: 'Нажми на ОМЕГА контейнер!',
        alpha: 'Нажми на АЛЬФА контейнер!',
        mechParts: 'Нажми на ящик деталей!'
    };
    const openingText = {
        mini: 'Мини контейнер раскрывается!',
        bronze: 'Из контейнера высыпаются награды!',
        legendary: 'Легендарный контейнер раскрывается!',
        glitch: 'Сбой системы наград...',
        mythic: 'Мифический контейнер раскрывается!',
        omega: 'ОМЕГА контейнер взрывается наградами!',
        alpha: 'АЛЬФА контейнер взрывается наградами!',
        mechParts: 'Ящик деталей раскрывается!'
    };
    containerFlowText.textContent = (stage === 'intro' ? introText : openingText)[containerFlowType] || introText.bronze;
    window.ContainerArt?.setFlowStage(stage, containerFlowType);
}

function animateContainerDrops(rewards, done) {
    if (!containerDropArea) {
        done();
        return;
    }
    clearContainerDropTimers();
    containerDropActive = true;
    containerDropArea.innerHTML = '';
    containerDropArea.classList.add('active');
    
    // Hide hint during animation
    const hintEl = document.querySelector('.container-flow-hint');
    if (hintEl) hintEl.style.display = 'none';
    
    const dropCount = Math.max(rewards.length, 1);
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (let i = 0; i < dropCount; i++) {
        const item = document.createElement('div');
        item.className = 'container-drop-item container-drop-item--mystery visible';
        item.textContent = '?';
        item.setAttribute('aria-label', 'Неизвестная награда');
        item.style.setProperty('--drop-delay', `${430 + i * 39}ms`);
        item.style.setProperty('--drop-sway', `${(i - (dropCount - 1) / 2) * -7}px`);
        containerDropArea.appendChild(item);
    }
    const finish = () => {
        if (!containerDropActive) return;
        clearContainerDropTimers();
        if (hintEl) hintEl.style.display = '';
        done();
    };
    if (reducedMotion) finish();
    else containerDropTimers.push(setTimeout(finish, window.ContainerArt?.openingDuration ?? 1140));
}

function showContainerFlow(type) {
    if (containerFlowType) return;
    isFromTrophyRoad = false;
    const price = CONTAINER_TOKEN_PRICES[type];
    if (price === undefined) return;
    if (tokens < price) {
        showNotification('❌ Недостаточно жетонов! Нужно ' + price, '#e74c3c');
        return;
    }
    containerFlowType = type;
    updateContainerFlowStage('intro');
    if (containerDropArea) {
        containerDropArea.innerHTML = '';
        containerDropArea.classList.remove('active');
    }
    if (containerFlowModal) containerFlowModal.style.display = 'flex';
    window.ContainerArt?.showFlow(type);
}

// Free version for trophy road rewards
function showFreeContainerFlow(type, count = 1, defer = false, leagueColor = null) {
    for (let i = 0; i < count; i++) containerQueue.push(leagueColor ? { type, leagueColor } : type);
    localStorage.setItem('pendingFreeContainers', JSON.stringify(containerQueue));
    saveProgress();
    if (!defer) processNextContainer();
}

// Free container confirm handler
function handleFreeContainerConfirm() {
    if (!containerFlowType || containerDropActive || containerShowingRewards) return;
    const currentType = containerFlowType;
    const rewards = [];
    const ctx = { randomTanks: 0 };

    if (currentType === 'glitch') {
        rewards.push(...openGlitchRewards());
    } else if (currentType === 'alpha') {
        // Alpha: 1 guaranteed tank slot + (totalSlots-1) regular slots
        const totalSlots = getRandomInt(5, 8);
        rewards.push(openAlphaGuaranteedSlot({ suppressRewardModal: true, ctx }));
        for (let i = 1; i < totalSlots; i++) {
            rewards.push(openAlphaContainer({ suppressRewardModal: true, ctx }));
        }
    } else {
        const dropCount = currentType === 'bronze' ? getRandomInt(2,3) : (currentType === 'mythic' ? getRandomInt(4,6) : (currentType === 'omega' ? getRandomInt(4,7) : (currentType === 'mini' ? getRandomInt(1,2) : getRandomInt(3,5))));
        for (let i = 0; i < dropCount; i++) {
            let reward;
            if (currentType === 'mythic') {
                reward = openMythicContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'omega') {
                reward = openOmegaContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'bronze') {
                reward = openContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'mini') {
                reward = openMiniContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'mechParts') {
                reward = openMechPartsContainer({ suppressRewardModal: true, ctx });
            } else {
                reward = openSuperContainer({ suppressRewardModal: true, ctx });
            }
            rewards.push(reward);
        }
    }

    containerQueue.shift();
    localStorage.setItem('pendingFreeContainers', JSON.stringify(containerQueue));
    saveProgress();
    updateContainerFlowStage('open');
    if (containerFlowModal && currentType === 'glitch') containerFlowModal.dataset.glitchBurst = rewards.length >= 8 ? 'strong' : 'normal';
    animateContainerDrops(rewards, () => {
        updateCoinDisplay();
        showContainerRewards(rewards);
    });
}

function markUpcomingContainerReward(rewards, index) {
    const area = document.getElementById('containerDropArea');
    if (!area) return;
    for (const slot of [index, index + 1]) {
        const reward = rewards[slot];
        const item = area.children[slot];
        if (item && reward && !item.classList.contains('container-drop-item--revealed')) {
            if (reward.type === 'tank' || reward.jackpot) {
                item.classList.add('container-drop-item--special');
                item.classList.add('container-drop-item--fire');
            } else if (['profileIcon', 'profileBackground'].includes(reward.type)) {
                item.classList.add('container-drop-item--special');
            }
        }
    }
}

function revealContainerStripReward(reward, index) {
    const area = document.getElementById('containerDropArea');
    const item = area && area.children[index];
    if (!item) return;
    item.className = 'container-drop-item container-drop-item--revealed visible';
    item.textContent = '';
    item.innerHTML = '';
    if (reward.rarity) item.classList.add('container-drop-item--' + reward.rarity);
    const currency = { coins: 'coin', gems: 'gem', parts: 'part' }[reward.type];
    if (currency) {
        item.classList.add('container-drop-item--currency', 'currency-icon--' + currency);
        item.setAttribute('data-label', '+' + reward.amount);
    } else if (reward.type === 'profileIcon') {
        item.innerHTML = profileAvatarMarkup(reward.avatar, 36);
    } else if (reward.type === 'profileBackground') {
        item.innerHTML = '<span class="container-strip-background profile-background-option profile-bg--' + reward.background + '"></span>';
    } else if (reward.type === 'tank') {
        const chromatic = reward.rarity === 'chromatic';
        const colors = window.tankBgGradients?.[reward.tankType] || ['#34495e', '#192b35'];
        item.style.background = chromatic
            ? 'linear-gradient(135deg, #ff0044, #ff9a00, #ffee00, #33ff66, #00ccff, #6a00ff)'
            : 'linear-gradient(135deg, ' + colors.join(', ') + ')';
        item.style.borderColor = chromatic ? '#ffe6ff' : colors[0];
        const preview = document.createElement('canvas');
        preview.className = 'container-strip-tank';
        preview.width = preview.height = 80;
        // Leave room for the barrel and effects inside the circular preview.
        if (typeof drawTankOn === 'function') drawTankOn(preview.getContext('2d'), 40, 40, 28, 28, window.tankBaseColors?.[reward.tankType] || '#fff', -Math.PI / 2, 1, reward.tankType);
        item.appendChild(preview);
    }
    item.setAttribute('aria-label', reward.desc || reward.type);
    item.title = reward.desc || '';
}

function showContainerBackgroundPreview(icon, reward) {
    if (!icon) return;
    icon.classList.add('reward-background-preview');
    icon.innerHTML = `<span class="profile-preview reward-background-scene profile-bg--${reward.background}" aria-hidden="true"></span>`;
}

function showContainerRewards(rewards, index = 0, revealReal = false) {
    if (!rewards || index >= rewards.length) {
        closeContainerFlow();
        processNextContainer();
        return;
    }
    
    const reward = rewards[index];
    if (!reward) {
        showContainerRewards(rewards, index + 1);
        return;
    }
    
    const modal = document.getElementById('rewardModal');
    const btn = document.getElementById('rewardClaimBtn');
    
    if (!modal || !btn) return;
    containerShowingRewards = true;
    const flowModal = document.getElementById('containerFlowModal');
    if (flowModal) {
        flowModal.dataset.stage = 'rewards';
        flowModal.style.display = 'flex';
    }
    window.ContainerArt?.hideFlow();
    markUpcomingContainerReward(rewards, index);

    const glitch = flowModal && flowModal.dataset.containerType === 'glitch';
    const reducedGlitchMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (glitch && !revealReal && !reducedGlitchMotion && Math.random() < 0.2) {
        const fakes = [
            { type: 'gems', amount: 5 }, { type: 'gems', amount: 15 },
            { type: 'coins', amount: 100 }, { type: 'coins', amount: 250 },
            { type: 'tank', tankType: 'normal' },
            { type: 'profileIcon', avatar: '⚔️', rarity: 'rare', category: 'Редкая иконка' },
            { type: 'profileIcon', avatar: '👑', rarity: 'epic', category: 'Эпическая иконка' },
            { type: 'profileBackground', background: 'steel', category: 'Обычный фон' }
        ].filter(fake => fake.type !== reward.type || (fake.type === 'profileIcon' && fake.rarity !== reward.rarity));
        const fake = fakes[Math.floor(Math.random() * fakes.length)];
        showReward(fake.type, fake.amount || '', '', fake.tankType || null, { inline: true });
        if (fake.type === 'profileIcon' || fake.type === 'profileBackground') {
            const title = document.getElementById('rewardTitle');
            const icon = document.getElementById('rewardIcon');
            const amount = document.getElementById('rewardAmount');
            if (title) title.textContent = fake.type === 'profileIcon' ? 'НОВАЯ ИКОНКА!' : 'НОВЫЙ ФОН!';
            if (amount) amount.textContent = fake.category;
            if (icon && fake.type === 'profileIcon') {
                icon.classList.add('cosmetic-reward-icon');
                icon.innerHTML = profileAvatarMarkup(fake.avatar, 80);
            }
            if (fake.type === 'profileBackground') showContainerBackgroundPreview(icon, fake);
        }
        const fakeBox = document.querySelector('.reward-box');
        if (fakeBox) {
            if (fake.type === 'profileIcon' || fake.type === 'profileBackground') fakeBox.classList.add('reward-cosmetic--' + (fake.rarity || 'common'));
            fakeBox.classList.add('reward-glitch-fake');
        }
        btn.disabled = true;
        btn.onclick = null;
        window.rewardRevealTimer = setTimeout(() => {
            window.rewardRevealTimer = null;
            if (fakeBox) fakeBox.classList.remove('reward-glitch-fake');
            showContainerRewards(rewards, index, true);
        }, 950);
        return;
    }
    
    // Show current reward
    const isLast = index === rewards.length - 1;
    if (reward.type === 'tank') {
        showReward(reward.type, 1, reward.desc || '', reward.tankType, { inline: true });
        const title = document.getElementById('rewardTitle');
        const amount = document.getElementById('rewardAmount');
        const desc = document.getElementById('rewardDesc');
        const box = document.querySelector('.reward-box');
        const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (box && title && amount && desc && !reducedMotion) {
            const finalText = [title.textContent, amount.textContent, desc.textContent];
            title.textContent = 'НОВЫЙ ТАНК!';
            amount.textContent = '???';
            desc.textContent = 'Раскрываем награду...';
            btn.disabled = true;
            box.classList.add('reward-tank-reveal');
            window.rewardRevealTimer = setTimeout(() => {
                window.rewardRevealTimer = null;
                box.classList.remove('reward-tank-reveal');
                [title.textContent, amount.textContent, desc.textContent] = finalText;
                btn.disabled = false;
                revealContainerStripReward(reward, index);
            }, 950);
        } else revealContainerStripReward(reward, index);
    } else if (reward.type === 'profileIcon' || reward.type === 'profileBackground') {
        showReward(reward.type, '', reward.desc || '', null, { inline: true });
        const title = document.getElementById('rewardTitle');
        const icon = document.getElementById('rewardIcon');
        const amount = document.getElementById('rewardAmount');
        const box = document.querySelector('.reward-box');
        if (box) box.classList.add('reward-cosmetic--' + reward.rarity);
        if (box) box.classList.add(reward.type === 'profileIcon' ? 'reward-icon-reveal' : 'reward-background-reveal');
        if (title) title.textContent = reward.type === 'profileIcon' ? 'НОВАЯ ИКОНКА!' : 'НОВЫЙ ФОН!';
        if (amount) {
            amount.textContent = reward.type === 'profileIcon' ? reward.category : PROFILE_BACKGROUNDS[reward.background];
            amount.style.background = 'none';
            amount.style.webkitTextFillColor = 'initial';
        }
        if (icon && reward.type === 'profileIcon') {
            icon.classList.add('cosmetic-reward-icon');
            icon.innerHTML = profileAvatarMarkup(reward.avatar, 80);
        }
        if (reward.type === 'profileBackground') showContainerBackgroundPreview(icon, reward);
        revealContainerStripReward(reward, index);
    } else {
        showReward(reward.type, reward.amount, reward.desc || '', null, { inline: true });
        const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const amount = document.getElementById('rewardAmount');
        const desc = document.getElementById('rewardDesc');
        if (glitch && reward.multiplier > 1 && amount && desc) {
            amount.classList.add('reward-glitch-multiplier');
            desc.textContent = reward.baseAmount + ' × ' + reward.multiplier + ' = ' + reward.amount;
        }
        if (reward.jackpot && !reducedMotion && amount && desc) {
            const finalAmount = amount.textContent;
            const finalDesc = desc.textContent;
            const pile = document.getElementById('rewardIcon')?.querySelector?.('.reward-pile');
            pile?.classList.add('reward-pile--pending');
            amount.textContent = '???';
            desc.textContent = 'Раскрываем награду...';
            btn.disabled = true;
            window.rewardRevealTimer = setTimeout(() => {
                window.rewardRevealTimer = null;
                pile?.classList.remove('reward-pile--pending');
                amount.textContent = finalAmount;
                desc.textContent = finalDesc;
                btn.disabled = false;
                revealContainerStripReward(reward, index);
            }, 950);
        } else revealContainerStripReward(reward, index);
    }

    // Update button text to indicate progress if multiple rewards
    if (rewards.length > 1) {
        btn.textContent = isLast ? 'ГОТОВО' : `СЛЕДУЮЩАЯ НАГРАДА (${index + 1}/${rewards.length})`;
    } else {
        btn.textContent = 'ЗАБРАТЬ';
    }
    
    // Override button to show next reward
    const nextHandler = (e) => {
        if (btn.disabled) return;
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        
        // Prevent double clicks
        btn.onclick = null;
        
        if (isLast) {
            // Finish the opening before processing another queued container.
            modal.classList.remove('visible');
            modal.style.display = 'none';
            closeContainerFlow();
            processNextContainer();
        } else {
            // Instantly show next reward without closing modal
            showContainerRewards(rewards, index + 1);
        }
    };

    btn.onclick = nextHandler;
}

function handleContainerConfirm() {
    if (!containerFlowType || containerDropActive || containerShowingRewards) return;
    const currentType = containerFlowType;
    const price = CONTAINER_TOKEN_PRICES[currentType];
    if (price === undefined) return;
    if (tokens < price) {
        showNotification('❌ Недостаточно жетонов! Нужно ' + price, '#e74c3c');
        closeContainerFlow();
        return;
    }
    tokens -= price;
    const rewards = [];

    if (currentType === 'glitch') {
        rewards.push(...openGlitchRewards());
    } else if (currentType === 'alpha') {
        // Alpha: 1 guaranteed tank slot + (totalSlots-1) regular slots
        const totalSlots = getRandomInt(5, 8);
        const ctx = { randomTanks: 0 };
        rewards.push(openAlphaGuaranteedSlot({ suppressRewardModal: true, ctx }));
        for (let i = 1; i < totalSlots; i++) {
            rewards.push(openAlphaContainer({ suppressRewardModal: true, ctx }));
        }
    } else {
        const dropCount = currentType === 'bronze' ? getRandomInt(2,3) : (currentType === 'mini' ? getRandomInt(1,2) : (currentType === 'mechParts' ? getRandomInt(3,4) : (currentType === 'mythic' ? getRandomInt(4,6) : (currentType === 'omega' ? getRandomInt(4,7) : getRandomInt(3,5)))));
        const ctx = { randomTanks: 0 };
        for (let i = 0; i < dropCount; i++) {
            let reward;
            if (currentType === 'mythic') {
                reward = openMythicContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'omega') {
                reward = openOmegaContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'bronze') {
                reward = openContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'mini') {
                reward = openMiniContainer({ suppressRewardModal: true, ctx });
            } else if (currentType === 'mechParts') {
                reward = openMechPartsContainer({ suppressRewardModal: true, ctx });
            } else {
                reward = openSuperContainer({ suppressRewardModal: true, ctx });
            }
            console.log('Generated reward:', reward);
            rewards.push(reward);
        }
    }

    saveProgress();
    updateCoinDisplay();
    updateContainerFlowStage('open');
    if (containerFlowModal && currentType === 'glitch') containerFlowModal.dataset.glitchBurst = rewards.length >= 8 ? 'strong' : 'normal';
    animateContainerDrops(rewards, () => {
        updateCoinDisplay();
        showContainerRewards(rewards);
    });
}

// Dynamic click handler that chooses between paid and free containers
function handleContainerClick() {
    if (containerShowingRewards) return;
    if (isFromTrophyRoad) {
        handleFreeContainerConfirm();
    } else {
        handleContainerConfirm();
    }
}

if (containerFlowPreview) containerFlowPreview.addEventListener('click', handleContainerClick);
if (containerFlowPreview) containerFlowPreview.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handleContainerClick();
    }
});
if (containerFlowText) containerFlowText.addEventListener('click', handleContainerClick);
if (containerFlowCancel) containerFlowCancel.addEventListener('click', () => {
    closeContainerFlow();
});
if (containerFlowModal) {
    containerFlowModal.addEventListener('click', (e) => {
        if (e.target === containerFlowModal && !containerDropActive && !containerShowingRewards) {
            closeContainerFlow();
        }
    });
}



const selectNormalTank = document.getElementById('selectNormalTank');
const selectIceTank = document.getElementById('selectIceTank');
const selectFireTank = document.getElementById('selectFireTank');
const selectBuratinoTank = document.getElementById('selectBuratinoTank');
const selectToxicTank = document.getElementById('selectToxicTank');
const selectPlasmaTank = document.getElementById('selectPlasmaTank');
if (selectNormalTank) selectNormalTank.addEventListener('click', () => {
    showTankDetail('normal');
});
if (selectIceTank) selectIceTank.addEventListener('click', () => {
    showTankDetail('ice');
});
if (selectFireTank) selectFireTank.addEventListener('click', () => {
    showTankDetail('fire');
});
if (selectBuratinoTank) selectBuratinoTank.addEventListener('click', () => {
    showTankDetail('buratino');
});
if (selectToxicTank) selectToxicTank.addEventListener('click', () => {
    showTankDetail('toxic');
});
if (selectPlasmaTank) selectPlasmaTank.addEventListener('click', () => {
    showTankDetail('plasma');
});
const selectMusicalTank = document.getElementById('selectMusicalTank');
if (selectMusicalTank) selectMusicalTank.addEventListener('click', () => {
    showTankDetail('musical');
});
const selectIlluminatTank = document.getElementById('selectIlluminatTank');
if (selectIlluminatTank) selectIlluminatTank.addEventListener('click', () => {
    showTankDetail('illuminat');
});
const selectMirrorTank = document.getElementById('selectMirrorTank');
if (selectMirrorTank) selectMirrorTank.addEventListener('click', () => {
    showTankDetail('mirror');
});
const selectEgyptianTank = document.getElementById('selectEgyptianTank');
if (selectEgyptianTank) selectEgyptianTank.addEventListener('click', () => {
    showTankDetail('egyptian');
});
const selectTimeTank = document.getElementById('selectTimeTank');
if (selectTimeTank) selectTimeTank.addEventListener('click', () => {
    showTankDetail('time');
});
const selectMachinegunTank = document.getElementById('selectMachinegunTank');
if (selectMachinegunTank) selectMachinegunTank.addEventListener('click', () => {
    showTankDetail('machinegun');
});
const selectBuckshotTank = document.getElementById('selectBuckshotTank');
if (selectBuckshotTank) selectBuckshotTank.addEventListener('click', () => {
    showTankDetail('buckshot');
});
const selectWaterjetTank = document.getElementById('selectWaterjetTank');
if (selectWaterjetTank) selectWaterjetTank.addEventListener('click', () => {
    showTankDetail('waterjet');
});
const selectMedicalTank = document.getElementById('selectMedicalTank');
if (selectMedicalTank) selectMedicalTank.addEventListener('click', () => {
    showTankDetail('medical');
});
const selectMineTank = document.getElementById('selectMineTank');
if (selectMineTank) selectMineTank.addEventListener('click', () => {
    showTankDetail('mine');
});
const selectImitatorTank = document.getElementById('selectImitatorTank');
if (selectImitatorTank) selectImitatorTank.addEventListener('click', () => {
    showTankDetail('imitator');
});
const selectElectricTank = document.getElementById('selectElectricTank');
if (selectElectricTank) selectElectricTank.addEventListener('click', () => {
    showTankDetail('electric');
});
const selectBurovoyTank = document.getElementById('selectBurovoyTank');
if (selectBurovoyTank) selectBurovoyTank.addEventListener('click', () => {
    showTankDetail('burovoy');
});
const selectRobotTank = document.getElementById('selectRobotTank');
if (selectRobotTank) selectRobotTank.addEventListener('click', () => {
    showTankDetail('robot');
});
const selectRomanTank = document.getElementById('selectRomanTank');
if (selectRomanTank) selectRomanTank.addEventListener('click', () => {
    showTankDetail('roman');
});
const selectKvantTank = document.getElementById('selectKvantTank');
if (selectKvantTank) selectKvantTank.addEventListener('click', () => {
    showTankDetail('kvant');
});
const selectPyroTank = document.getElementById('selectPyroTank');
if (selectPyroTank) selectPyroTank.addEventListener('click', () => {
    showTankDetail('pyro');
});
const selectAirTank = document.getElementById('selectAirTank');
if (selectAirTank) selectAirTank.addEventListener('click', () => {
    showTankDetail('air');
});
const selectSpartanTank = document.getElementById('selectSpartanTank');
if (selectSpartanTank) selectSpartanTank.addEventListener('click', () => {
    showTankDetail('spartan');
});

const selectKamikazeTank = document.getElementById('selectKamikazeTank');
if (selectKamikazeTank) selectKamikazeTank.addEventListener('click', () => {
    showTankDetail('kamikaze');
});

const selectMyasnoyTank = document.getElementById('selectMyasnoyTank');
if (selectMyasnoyTank) selectMyasnoyTank.addEventListener('click', () => {
    showTankDetail('myasnoy');
});

const selectMechDiy = document.getElementById('selectMechDiy');
if (selectMechDiy) selectMechDiy.addEventListener('click', () => {
    showTankDetail('mechDiy');
});

const selectMechShield = document.getElementById('selectMechShield');
if (selectMechShield) selectMechShield.addEventListener('click', () => {
    showTankDetail('mechShield');
});
const selectMechRocket = document.getElementById('selectMechRocket');
if (selectMechRocket) selectMechRocket.addEventListener('click', () => {
    showTankDetail('mechRocket');
});

// По умолчанию показываем главное меню
if (mainMenu) mainMenu.style.display = 'flex';

// --- APPEND_POINT_3 ---

// Map generation and spawn functions moved to mode-map.js

function teamHasAliveMember(team) {
    if (team === 0) {
        if (tank.alive) return true;
        for (const a of allies) if (a && a.alive) return true;
        return false;
    } else {
        for (const e of enemies) if (e && e.alive) return true;
        return false;
    }
}

/**
 * ФИЗИКА И КОЛЛИЗИИ
 */
function getRandomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Tanks sorted by rarity: rare → super_rare → epic → legendary → mythic → chromatic
const allTanksList = ['machinegun', 'buckshot', 'pyro', 'air', 'fire', 'waterjet', 'mine', 'ice', 'buratino', 'musical', 'medical', 'toxic', 'mirror', 'egyptian', 'robot', 'illuminat', 'plasma', 'electric', 'burovoy', 'time', 'imitator', 'roman', 'spartan', 'kvant'];
const tankRarityMap = {
    'ice': 'epic',
    'machinegun': 'rare',
    'buckshot': 'rare',
    'pyro': 'rare',
    'air': 'rare',
    'fire': 'super_rare',
    'waterjet': 'super_rare',
    'mine': 'super_rare',
    'buratino': 'epic',
    'musical': 'epic',
    'medical': 'epic',
    'toxic': 'legendary',
    'mirror': 'legendary',
    'egyptian': 'legendary',
    'robot': 'legendary',
    'illuminat': 'mythic',
    'plasma': 'mythic',
    'electric': 'mythic',
    'burovoy': 'mythic',
    'time': 'chromatic',
    'imitator': 'chromatic',
    'roman': 'chromatic',
    'kvant': 'chromatic',
    'spartan': 'super_rare',
    'kamikaze': 'limited',
    'myasnoy':  'limited'
};

const rarityChances = {
    'rare': 40,
    'super_rare': 25,
    'epic': 15,
    'legendary': 10,
    'chromatic': 5,
    'mythic': 5
};

// Removed duplicate tankDescriptions declaration to avoid conflict with tanks.js
// relying on window.tankDescriptions or global scope if tanks.js is loaded
// If we need English names, we should update tanks.js or use a different variable name here.
// For now, ensuring we don't crash.

// Helper to pick rarity based on weights
// Accepts optional override table {rarity: weight, ...}
function getRarity(overrideChances) {
    const chances = overrideChances || rarityChances;
    const r = Math.random() * 100;
    let acc = 0;
    const order = Object.keys(chances);
    for (const rar of order) {
        acc += chances[rar];
        if (r < acc) return rar;
    }
    return order[0];
}

// Show reward modal
function showReward(type, amount, desc, tankType = null, options = {}) {
    const modal = document.getElementById('rewardModal');
    const title = document.getElementById('rewardTitle');
    const iconContainer = document.getElementById('rewardIconContainer');
    const amountText = document.getElementById('rewardAmount');
    const descText = document.getElementById('rewardDesc');
    const btn = document.getElementById('rewardClaimBtn');

    if (!modal) return;
    modal.classList.toggle('trophy-reward-overlay', !!options.leagueColor && !options.inline);
    if (options.leagueColor && !options.inline) modal.style.setProperty('--league-color', options.leagueColor);
    else modal.style.removeProperty('--league-color');
    amountText.classList?.remove('reward-glitch-multiplier');

    if (window.rewardRevealTimer) clearTimeout(window.rewardRevealTimer);
    window.rewardRevealTimer = null;
    btn.disabled = false;

    // A previous chromatic reward may have been replaced while the modal stayed open.
    if (window.rewardTankAnimId) cancelAnimationFrame(window.rewardTankAnimId);
    window.rewardTankAnimId = null;

    const rewardBox = document.querySelector('.reward-box');
    const inlineStage = options.inline && document.getElementById('containerRewardStage');
    if (inlineStage && rewardBox) {
        inlineStage.appendChild(rewardBox);
        inlineStage.hidden = false;
        modal.classList.remove('visible');
        modal.style.display = 'none';
    } else {
        if (rewardBox && rewardBox.parentElement && rewardBox.parentElement !== modal) modal.appendChild(rewardBox);
        modal.classList.add('visible');
        modal.style.display = 'flex';
    }
    
    // Reset icon container
    iconContainer.innerHTML = '<div class="reward-icon" id="rewardIcon"></div>';
    const icon = document.getElementById('rewardIcon');
    icon.style.display = 'block';

    // Default button action
    btn.onclick = () => {
        modal.classList.remove('visible');
        setTimeout(() => { 
            modal.style.display = 'none';
        }, 300);
    };

    const customTitle = options.title;
    const customIcon = options.icon;
    const rewardUnit = window.tankDescriptions?.[tankType] || window.mechDescriptions?.[tankType];
    const rewardGradient = window.tankBgGradients?.[tankType] || window.mechBgGradients?.[tankType];
    const isMechReward = type === 'tank' && !!window.mechDescriptions?.[tankType];
    const isChromaticRewardTank = type === 'tank'
        && !!tankType
        && !!(window.tankDescriptions && window.tankDescriptions[tankType] && window.tankDescriptions[tankType].rarity === 'Хроматическая');
    
    // Determine title color
    let titleColor = '#e74c3c'; // default red
    if (type === 'coins') titleColor = '#f1c40f';
    else if (type === 'gems') titleColor = '#2ecc71';
    else if (type === 'parts') titleColor = '#95a5a6';
    else if (type === 'tokens') titleColor = '#64c9ec';
    else if (type === 'tank' && rewardGradient) {
        // Use the second color of the gradient for text as it's usually solid
        titleColor = rewardGradient[1];
    }
    if (isChromaticRewardTank) titleColor = '#00ffcc';

    const currencyTitles = { coins: 'МОНЕТЫ!', gems: 'ГЕМЫ!', parts: 'ДЕТАЛИ!', tokens: 'ЖЕТОНЫ!' };
    const defaultTitle = currencyTitles[type] || (isMechReward ? 'НОВЫЙ МЕХ!' : 'НОВЫЙ ТАНК!');
    const iconTextFallback = type === 'coins' ? '💰' : type === 'gems' ? '💎' : type === 'parts' ? '🔧' : '🏆';
    const resolvedTitle = customTitle || defaultTitle;
    const resolvedIcon = customIcon || iconTextFallback;

    // Reset box style for every call
    if (rewardBox) {
        rewardBox.style.background = ''; // clear custom tank/gradient backgrounds
        rewardBox.className = 'reward-box'; // reset classes
        // Also reset border/shadow which might have been changed by tank logic
        rewardBox.style.border = ''; 
        rewardBox.style.boxShadow = '';
    }

    title.textContent = resolvedTitle;
    title.style.color = titleColor;
    title.style.background = 'none'; 
    title.style.webkitTextFillColor = 'initial';
    // Explicitly reset shadow to the CSS default (or clear inline 'none' from previous calls)
    title.style.textShadow = ''; 

    const currencyKind = { coins: 'coin', gems: 'gem', parts: 'part', tokens: 'token', trophies: 'trophy' }[type];
    const pile = window.rewardPileMarkup?.(currencyKind, amount);
    if (pile) {
        icon.classList.add('reward-icon--pile');
        icon.innerHTML = pile;
    } else if (currencyKind) {
        icon.classList.add('currency-reward', `currency-icon--${currencyKind}`);
        icon.setAttribute('role', 'img');
        icon.setAttribute('aria-label', resolvedTitle);
    } else {
        icon.textContent = resolvedIcon || '';
    }

    if (type === 'tank') {
        const tName = rewardUnit?.name || (tankType || 'Tank').toUpperCase();
        amountText.textContent = tName;
        // Text color matches rarity by default
        amountText.style.color = titleColor; 
        amountText.style.background = 'none'; 
        amountText.style.webkitTextFillColor = 'initial';
        amountText.style.textShadow = '';
        
        descText.textContent = desc || 'Мощная новая боевая машина!';
        
        // Draw tank
        iconContainer.innerHTML = '';
        const card = document.createElement('div');
        card.className = 'new-tank-card';
        // Reset card style to default instead of transparent
        card.style.background = '';
        card.style.border = '';
        
        // Find the reward box container to restore its default look (NOT changing it based on tank)
        if (rewardBox) {
            // Restore default reward box style
            rewardBox.style.background = 'radial-gradient(circle, #2c3e50 0%, #000000 100%)';
            rewardBox.className = 'reward-box';
            rewardBox.style.border = ''; // restore default border from CSS
            rewardBox.style.boxShadow = ''; // restore default shadow from CSS
            
            // Only modify the CARD (square) background
                if (isChromaticRewardTank) {
                    // Keep the outer reward card standard and tint only the square behind the tank.
                    rewardBox.style.background = 'radial-gradient(circle, #2c3e50 0%, #000000 100%)';
                    rewardBox.className = 'reward-box';
                    rewardBox.style.border = '';
                    rewardBox.style.boxShadow = '';

                    card.className = 'new-tank-card';
                    card.style.background = 'transparent';
                    card.style.border = 'none';
                    card.style.boxShadow = 'none';
               
               // Rainbow text for Tank Name
               amountText.style.background = 'linear-gradient(to right, #ff0000, #ff7f00, #ffff00, #00ff00, #0000ff, #4b0082, #8b00ff)';
               amountText.style.webkitBackgroundClip = 'text';
               amountText.style.webkitTextFillColor = 'transparent';
               amountText.style.backgroundSize = '200% auto';
               amountText.style.animation = 'rainbowText 2s linear infinite';
               amountText.style.textShadow = 'none';
               
            // Keep title and description consistent with other reward cards.
                title.style.color = '#f1c40f';
                title.style.textShadow = '2px 2px 0 #000';
                descText.style.color = '#bdc3c7';
               
            } else if (rewardGradient) {
                const [c1, c2] = rewardGradient;
                // Apply solid background color matching the menu (second value in array usually)
                card.style.background = c1; 
                // Remove border/shadow if user wants it plain? 
                // User said "remove grey walls around tank". This means border: 2px solid from CSS maybe?
                card.style.border = 'none'; 
                card.style.boxShadow = 'none';
            
            } else {
                // Default fallback (grass color)
                card.style.background = '#1b5e20'; 
                card.style.border = 'none';
                card.style.boxShadow = 'none';
            }
        }
        
        const glow = document.createElement('div');
        glow.className = 'rarity-glow';
        // Adjust glow color to match
        glow.style.boxShadow = `0 0 30px 10px ${titleColor}`;
        
        const canvas = document.createElement('canvas');
        canvas.width = isChromaticRewardTank ? 200 : 150;
        canvas.height = isChromaticRewardTank ? 200 : 150;
        canvas.className = 'tank-display';
        if (isChromaticRewardTank) {
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
        }
        // Make the canvas background transparent so it shows the card gradient
        canvas.style.background = 'transparent';
        
        card.appendChild(glow);
        card.appendChild(canvas);
        iconContainer.appendChild(card);
        
        const ctx = canvas.getContext('2d');
        if (typeof drawTankOn === 'function') {
                        if (isChromaticRewardTank) {
               // Replicate the exact menu animation for Time tank
               const drawFrame = () => {
                 // Check if modal is still open
                 if ((!options.inline && modal.style.display === 'none') || !canvas.isConnected) {
                     window.rewardTankAnimId = null;
                     return;
                 }
                 
                 ctx.clearRect(0, 0, canvas.width, canvas.height);
                 const t = Date.now() * 0.05; // Slightly faster for responsiveness
                 const pixel = 20; // Fixed pixel size matches menu style
                 const shift = (t * 2) % 360;
                 const step = 0.5;
                 
                 // Draw dynamic background directly on canvas
                 for (let py = 0; py < canvas.height; py += pixel) {
                     for (let px = 0; px < canvas.width; px += pixel) {
                         const s = px + py;
                         const hue = (((s * step) - shift) % 360 + 360) % 360;
                         const light = 48 + 6 * Math.sin((px * 0.015 + py * 0.015) + t * 0.02);
                         ctx.fillStyle = `hsl(${hue}, 80%, ${light}%)`;
                         ctx.fillRect(px, py, pixel, pixel);
                     }
                 }
                 
                                 // Draw the tank on top
                                 const _side = Math.min(canvas.width, canvas.height) * 0.4;
                                 drawTankOn(ctx, canvas.width / 2, canvas.height / 2, _side, _side, '#fff', -Math.PI/2, 1, tankType);
                 window.rewardTankAnimId = requestAnimationFrame(drawFrame);
               };
               drawFrame();
            } else {
                             const _side = Math.min(canvas.width, canvas.height) * 0.4;
                             drawTankOn(ctx, canvas.width / 2, canvas.height / 2, _side, _side, '#fff', -Math.PI/2, 1, tankType);
            }
        }
    } else {
        amountText.textContent = (typeof amount === 'number' ? '+' + amount : amount || '');
        amountText.style.color = titleColor;
        descText.textContent = desc || (type === 'coins' ? 'Блестящие золотые монеты!' : type === 'parts' ? 'Ценные запчасти!' : 'Редкая валюта!');
    }
}

function unlockRandomTank(fromSuper = false, options = {}) {
    return unlockRandomTankNew(fromSuper, options);
}

// Weights are per random slot; exhausted categories are excluded only on reroll.
const CONTAINER_REWARDS = {
    bronze: { rewards: [['coins',40,15,25],['coins',30,25,50],['coins',10,50,80],['gems',7.5,1,2],['icon',7.5],['background',5]], icons: [60,35,5], backgrounds: [70,30] },
    legendary: { rewards: [['coins',35,50,100],['coins',25,100,150],['gems',15,2,4],['icon',10],['background',7.5],['tank',7.5]], icons: [50,40,10], backgrounds: [60,40], tanks: { rare:50, super_rare:30, epic:15, legendary:5 } },
    glitch: { rewards: [['coins',30,50,100],['coins',20,100,150],['gems',15,3,6],['gems',10,6,10],['icon',10],['background',7.5],['tank',7.5]], icons: [50,37.5,12.5], backgrounds: [52.5,47.5], tanks: { rare:40, super_rare:30, epic:17.5, legendary:7.5, chromatic:2.5, mythic:2.5 } },
    mythic: { rewards: [['coins',32.25,80,120],['coins',22.5,120,180],['gems',12.5,3,6],['gems',7.5,6,8],['icon',10],['background',7.5],['tank',7.75]], icons: [47.5,40,12.5], backgrounds: [55,45], tanks: { rare:42.5, super_rare:30, epic:17.5, legendary:7.5, mythic:1.25, chromatic:1.25 } },
    omega: { rewards: [['coins',31,100,150],['coins',21,150,200],['gems',10.5,4,8],['gems',7.5,8,12],['tank',10],['icon',12.5],['background',7.5]], icons: [45,40,15], backgrounds: [50,50], tanks: { rare:40, super_rare:25, epic:15, legendary:10, chromatic:5, mythic:5 } },
    alpha: { rewards: [['coins',31.25,150,200],['coins',21.25,200,300],['gems',15,6,8],['icon',10],['background',10],['gems',7.5,8,12],['tank',5]], icons: [37.5,37.5,25], backgrounds: [50,50], tanks: { rare:40, super_rare:20, epic:15, legendary:10, chromatic:7.5, mythic:7.5 } }
};
const CONTAINER_ORDINARY_BACKGROUNDS = ['steel', 'ice', 'plain-forest', 'plain-desert', 'plain-lava', 'plain-space', 'slate', 'rose', 'ocean', 'moss', 'amber', 'violet'];
const CONTAINER_RARE_BACKGROUNDS = ['forest', 'desert', 'lava', 'space', 'hangar', 'snowfield', 'laboratory', 'battlefield', 'city', 'harbor', 'canyon', 'arctic'];

function weightedContainerChoice(entries) {
    const total = entries.reduce((sum, entry) => sum + entry[1], 0);
    let roll = Math.random() * total;
    for (const entry of entries) {
        roll -= entry[1];
        if (roll < 0) return entry;
    }
    return entries[entries.length - 1];
}

function containerCosmeticPools(type) {
    if (type === 'icon') return ['rare', 'unique', 'animated'].map(tier => PROFILE_AVATAR_TIERS[tier].filter(av => !_isAvatarUnlocked(av)));
    const unlocked = _getBackgroundUnlocks();
    return [CONTAINER_ORDINARY_BACKGROUNDS, CONTAINER_RARE_BACKGROUNDS].map(group => group.filter(name => !unlocked.includes(name)));
}

function containerCosmeticReward(type, config) {
    const pools = containerCosmeticPools(type);
    const weights = type === 'icon' ? config.icons : config.backgrounds;
    const choices = pools.map((pool, i) => [i, pool.length ? weights[i] : 0]).filter(item => item[1] > 0);
    if (!choices.length) return null;
    const group = weightedContainerChoice(choices)[0];
    const pool = pools[group];
    const id = pool[getRandomInt(0, pool.length - 1)];
    if (type === 'icon') {
        _unlockAvatar(id);
        const category = ['Редкая иконка', 'Эпическая иконка', 'Анимированная иконка'][group];
        return { type: 'profileIcon', avatar: id, category, rarity: ['rare', 'epic', 'animated'][group], desc: category + ' профиля', icon: '⭐' };
    }
    const unlocked = _getBackgroundUnlocks();
    unlocked.push(id);
    localStorage.setItem('tankBackgroundUnlocks', JSON.stringify(unlocked));
    const category = group === 0 ? 'Обычный фон' : 'Редкий фон';
    return { type: 'profileBackground', background: id, category, rarity: group === 0 ? 'common' : 'rare', desc: category, icon: '🖼' };
}

function containerTankReward(chances, onlyNew = false) {
    const available = allTanksList.filter(t => !onlyNew || !unlockedTanks.includes(t));
    const rarities = Object.entries(chances).filter(([rarity]) => available.some(t => tankRarityMap[t] === rarity));
    if (!rarities.length) return null;
    const rarity = onlyNew ? weightedContainerChoice(rarities)[0] : getRarity(chances);
    const candidates = available.filter(t => tankRarityMap[t] === rarity);
    const tankType = candidates[getRandomInt(0, candidates.length - 1)];
    if (unlockedTanks.includes(tankType)) return null;
    unlockedTanks.push(tankType);
    updateTankDetailButton(tankType);
    const name = tankDescriptions[tankType] ? tankDescriptions[tankType].name : tankType.toUpperCase();
    return { type: 'tank', tankType, desc: name + ' разблокирован!', icon: '🚜', rarity };
}

function containerCurrencyReward(type, min, max) {
    const amount = getRandomInt(min, max);
    if (type === 'coins') coins += amount;
    else gems += amount;
    return { type, amount, desc: (type === 'coins' ? 'Монеты' : 'Гемы') + ' (' + min + '–' + max + ')', icon: type === 'coins' ? '💰' : '💎' };
}

function rollContainerSlot(type, ctx = {}, excluded = []) {
    const config = CONTAINER_REWARDS[type];
    const baseTank = config.rewards.find(entry => entry[0] === 'tank')?.[1] || 0;
    const tankWeight = baseTank * Math.pow(.75, ctx.randomTanks || 0);
    const weights = config.rewards.filter(entry => !excluded.includes(entry[0])).map(entry => {
        const weight = entry[0] === 'tank' ? tankWeight : entry[1] * (baseTank ? (100 - tankWeight) / (100 - baseTank) : 1);
        return [entry, weight];
    });
    const reward = weightedContainerChoice(weights)[0];
    const kind = reward[0];
    if (kind === 'tank') {
        const tank = containerTankReward(config.tanks);
        if (tank) { ctx.randomTanks = (ctx.randomTanks || 0) + 1; return tank; }
    } else if (kind === 'icon' || kind === 'background') {
        const cosmetic = containerCosmeticReward(kind, config);
        if (cosmetic) return cosmetic;
    } else return containerCurrencyReward(kind, reward[2], reward[3]);
    // A duplicate tank or exhausted cosmetic category rerolls once without tanks or exhausted cosmetics.
    const unavailable = ['tank', ...['icon', 'background'].filter(name => !containerCosmeticPools(name).some(pool => pool.length))];
    if (kind !== 'tank') unavailable.push(kind);
    return rollContainerSlot(type, ctx, unavailable);
}

function openAlphaGuaranteedSlot() {
    const tank = containerTankReward({ super_rare:45, epic:28, legendary:12, chromatic:7.5, mythic:7.5 }, true)
        || containerTankReward({ rare: 100 }, true);
    if (tank) return tank;
    const entry = weightedContainerChoice([['coins',50,300,500],['coins',25,350,700],['gems',20,10,10],['gems',5,20,20]]);
    return containerCurrencyReward(entry[0], entry[2], entry[3]);
}

function openGlitchRewards() {
    const count = weightedContainerChoice([[2,52.5],[3,30],[4,12.2],[5,4],[8,1],[1,0.2],[10,0.1]])[0];
    const ctx = { randomTanks: 0 };
    const rewards = [];
    for (let i = 0; i < count; i++) {
        let reward;
        if (count === 1) {
            const entry = weightedContainerChoice([['gems',50,5,15],['gems',30,10,35],['coins',20,100,300]]);
            reward = containerCurrencyReward(entry[0], entry[2], entry[3]);
        } else reward = rollContainerSlot('glitch', ctx);
        if (reward.type === 'coins' || reward.type === 'gems') {
            const multiplier = weightedContainerChoice([[1,85],[2,14],[3,1]])[0];
            if (multiplier > 1) {
                reward.baseAmount = reward.amount;
                reward.multiplier = multiplier;
                reward.amount *= multiplier;
                if (reward.type === 'coins') coins += reward.amount - reward.baseAmount;
                else gems += reward.amount - reward.baseAmount;
            }
        }
        rewards.push(reward);
    }
    return rewards;
}


// Open mini container
function openMiniContainer(options = {}) {
    const { suppressRewardModal = false } = options;
    const r = Math.random() * 100;
    if (r < 80) { // 80% — coins (10–20)
        const val = getRandomInt(10, 20);
        coins += val;
        if (!suppressRewardModal) showReward('coins', val, 'Монеты (10–20)');
        return { type: 'coins', amount: val, desc: 'Монеты (10–20)', icon: '💰' };
    } else if (r < 95) { // next 15% — coins (20–40)
        const val = getRandomInt(20, 40);
        coins += val;
        if (!suppressRewardModal) showReward('coins', val, 'Монеты (20–40)');
        return { type: 'coins', amount: val, desc: 'Монеты (20–40)', icon: '💰' };
    } else if (r < 98) { // next 3% — coins (40–60)
        const val = getRandomInt(40, 60);
        coins += val;
        if (!suppressRewardModal) showReward('coins', val, 'Монеты (40–60)');
        return { type: 'coins', amount: val, desc: 'Монеты (40–60)', icon: '💰' };
    }
    // remaining 2% — coins (60–80)
    const val = getRandomInt(60, 80);
    coins += val;
    if (!suppressRewardModal) showReward('coins', val, 'Монеты (60–80)');
    return { type: 'coins', amount: val, desc: 'Монеты (60–80)', icon: '💰' };
}

// Open bronze and legendary containers.
function openContainer(options = {}) { return rollContainerSlot('bronze', options.ctx || {}); }
function openSuperContainer(options = {}) { return rollContainerSlot('legendary', options.ctx || {}); }
function openMythicContainer(options = {}) { return rollContainerSlot('mythic', options.ctx || {}); }

// Open Mechanic Parts Container (Ящик деталей)
// 25% - Coins 50-100
// 17.5% - Coins 100-150
// 27.5% - Parts 80-100
// 22.5% - Parts 100-200
// 7% - Parts 200-300
// 0.5% - Parts 600-1000
function openMechPartsContainer(options = {}) {
    const { suppressRewardModal = false } = options;
    const r = Math.random() * 100;
    if (r < 25) { // 25% — coins (50–100)
        const val = getRandomInt(50, 100);
        coins += val;
        if (!suppressRewardModal) showReward('coins', val, 'Монеты (50–100)');
        return { type: 'coins', amount: val, desc: 'Монеты (50–100)', icon: '💰' };
    } else if (r < 42.5) { // next 17.5% — coins (100–150)
        const val = getRandomInt(100, 150);
        coins += val;
        if (!suppressRewardModal) showReward('coins', val, 'Монеты (100–150)');
        return { type: 'coins', amount: val, desc: 'Монеты (100–150)', icon: '💰' };
    } else if (r < 70) { // next 27.5% — parts (80–100)
        const val = getRandomInt(80, 100);
        parts += val;
        localStorage.setItem('tankParts', parts);
        if (!suppressRewardModal) showReward('parts', val, 'Детали (80–100)');
        return { type: 'parts', amount: val, desc: 'Детали (80–100)', icon: '🔧' };
    } else if (r < 92.5) { // next 22.5% — parts (100–200)
        const val = getRandomInt(100, 200);
        parts += val;
        localStorage.setItem('tankParts', parts);
        if (!suppressRewardModal) showReward('parts', val, 'Детали (100–200)');
        return { type: 'parts', amount: val, desc: 'Детали (100–200)', icon: '🔧' };
    } else if (r < 99.5) { // next 7% — parts (200–300)
        const val = getRandomInt(200, 300);
        parts += val;
        localStorage.setItem('tankParts', parts);
        if (!suppressRewardModal) showReward('parts', val, 'Детали (200–300)');
        return { type: 'parts', amount: val, desc: 'Детали (200–300)', icon: '🔧' };
    }
    // remaining 0.5% — parts (600–1000)
    const val = getRandomInt(600, 1000);
    parts += val;
    localStorage.setItem('tankParts', parts);
    if (!suppressRewardModal) showReward('parts', val, 'Детали (600–1000)');
    return { type: 'parts', amount: val, desc: 'Детали (600–1000)', icon: '🔧', jackpot: true };
}

// Open omega and alpha random slots.
function openOmegaContainer(options = {}) { return rollContainerSlot('omega', options.ctx || {}); }
function openAlphaContainer(options = {}) { return rollContainerSlot('alpha', options.ctx || {}); }

// Autopilot evasion AI for electric robot tank
function updateAutopilotEvasion() {
    // Find the nearest enemy
    let nearest = null;
    let nearestDist = Infinity;
    const pcx = tank.x + tank.w / 2;
    const pcy = tank.y + tank.h / 2;
    
    for (const e of enemies) {
        if (!e.alive || !GameTerrain.canSee(tank, e, objects)) continue;
        const ecx = e.x + e.w / 2;
        const ecy = e.y + e.h / 2;
        const dist = Math.hypot(ecx - pcx, ecy - pcy);
        if (dist < nearestDist) {
            nearestDist = dist;
            nearest = e;
        }
    }
    
    // Evasion behavior: move away from nearest enemy
    if (nearest) {
        const ecx = nearest.x + nearest.w / 2;
        const ecy = nearest.y + nearest.h / 2;
        
        // Calculate direction away from enemy
        const angleAwayFrom = Math.atan2(pcy - ecy, pcx - ecx);
        
        // Move away with evasion speed
        const evadeSpeed = GameTerrain.movementSpeed(tank.speed, tank) * 1.2; // Slightly faster during evasion
        const dx = Math.cos(angleAwayFrom) * evadeSpeed;
        const dy = Math.sin(angleAwayFrom) * evadeSpeed;
        
        // Update tank's base angle toward move direction
        tank.baseAngle = angleAwayFrom;
        
        // Continue moving away using movement logic
        // Use the physics system to avoid walls
        for (let step = 0; step < 2; step++) {
            moveWithCollision(dx / 2, 0);
            moveWithCollision(0, dy / 2);
        }
        
        // Rotate turret to face the enemy (defensive posture)
        const angleToEnemy = Math.atan2(ecy - pcy, ecx - pcx);
        const angleDiff = angleToEnemy - tank.turretAngle;
        
        // Normalize angle difference
        let normalizedDiff = angleDiff;
        if (normalizedDiff > Math.PI) normalizedDiff -= Math.PI * 2;
        if (normalizedDiff < -Math.PI) normalizedDiff += Math.PI * 2;
        
        // Gradually turn turret (smooth rotation)
        const rotSpeed = 0.1;
        if (Math.abs(normalizedDiff) > 0.05) {
            tank.turretAngle += Math.sign(normalizedDiff) * rotSpeed;
        }
    }
}

function resetTrainingDummyEffects(dummy) {
    dummy.paralyzed = false; dummy.paralyzedTime = 0; dummy.frozenEffect = 0;
    dummy.iceSlowed = false; dummy.iceSlowedTime = 0;
    dummy.burning = false; dummy.burnTimer = 0; dummy.burnDps = 0;
    dummy.poisonTimer = 0; dummy.confused = 0; dummy.disoriented = 0; dummy.invertedControls = 0;
    dummy.sandCurseTimer = 0; dummy.sandBlindTimer = 0; dummy.sandNoShootTimer = 0;
    dummy._kvantOverload = false; dummy._kvantOverloadTimer = 0; dummy._kvantBaseSpeed = null;
    dummy.windPushVx = 0; dummy.windPushVy = 0;
    dummy._iceFieldTouchState = {};
}

function updateTrainingDummyEffects(dummy) {
    // Training targets skip bot AI, so their control effects need their own timers.
    if (dummy.paralyzedTime > 0) dummy.paralyzedTime--;
    dummy.paralyzed = (dummy.paralyzedTime || 0) > 0;
    if (dummy.iceSlowedTime > 0) dummy.iceSlowedTime--;
    dummy.iceSlowed = (dummy.iceSlowedTime || 0) > 0;
    if (dummy.frozenEffect > 0) dummy.frozenEffect--;
    for (const effect of ['confused', 'disoriented', 'invertedControls']) {
        if (dummy[effect] > 0) dummy[effect]--;
    }
    if (dummy.windPushVx || dummy.windPushVy) {
        const nextX = dummy.x + dummy.windPushVx;
        const nextY = dummy.y + dummy.windPushVy;
        if (typeof canPlaceAt !== 'function' || canPlaceAt(dummy, nextX, dummy.y)) dummy.x = nextX;
        if (typeof canPlaceAt !== 'function' || canPlaceAt(dummy, dummy.x, nextY)) dummy.y = nextY;
        dummy.windPushVx *= 0.78; dummy.windPushVy *= 0.78;
        if (Math.abs(dummy.windPushVx) < 0.3) dummy.windPushVx = 0;
        if (Math.abs(dummy.windPushVy) < 0.3) dummy.windPushVy = 0;
    } else {
        dummy.x += (dummy.spawnX - dummy.x) * 0.08;
        dummy.y += (dummy.spawnY - dummy.y) * 0.08;
    }
}

function updateTrainingMode() {
    if (currentMode === 'training' && typeof trainingDummies !== 'undefined') {
        for (let i = 0; i < trainingDummies.length; i++) {
            const dummy = trainingDummies[i];
            if (!dummy.alive || dummy.hp <= 0) {
                // Start or tick respawn timer
                trainingRespawnTimers[i] = (trainingRespawnTimers[i] || 0) + 1;
                // Remove from enemies array so it doesn't block
                const ei = enemies.indexOf(dummy);
                if (ei !== -1) enemies.splice(ei, 1);
                dummy.alive = false;
                if (trainingRespawnTimers[i] >= 240) {
                    // Respawn: reset dummy and re-add to enemies
                    dummy.hp = dummy.maxHp || 300;
                    dummy.alive = true;
                    dummy.x = dummy.spawnX;
                    dummy.y = dummy.spawnY;
                    resetTrainingDummyEffects(dummy);
                    enemies.push(dummy);
                    trainingRespawnTimers[i] = 0;
                    spawnParticle(dummy.x + 19, dummy.y + 19, '#00ff88');
                }
            } else {
                // Alive: keep hp capped and make sure it's in enemies
                trainingRespawnTimers[i] = 0;
                dummy.hp = Math.min(dummy.hp, dummy.maxHp || 300);
                // Dummies don't move at all
                dummy.speed = 0;
                dummy.fireCooldown = 9999;
                updateTrainingDummyEffects(dummy);
            }
        }
        // SHOOTER DUMMY: stationary armed tank — aims at player, fires, respawns after 15s
        if (trainingShooterDummy) {
            const sd = trainingShooterDummy;
            if (sd.alive && sd.hp > 0) {
                sd.speed = 0;
                sd.hp = Math.min(sd.hp, sd.maxHp);
                updateTrainingDummyEffects(sd);
                const zone = window.trainingShooterZone;
                const px = tank.x + tank.w / 2, py = tank.y + tank.h / 2;
                const playerInZone = zone && px >= zone.x && px <= zone.x + zone.w && py >= zone.y && py <= zone.y + zone.h;
                const canShoot = playerInZone && !sd.paralyzed && (sd.sandNoShootTimer || 0) <= 0 &&
                    canCombatUnitLocate(sd, tank);
                if (canShoot) {
                    const dx = px - (sd.x + sd.w / 2), dy = py - (sd.y + sd.h / 2);
                    const aim = Math.atan2(dy, dx);
                    sd.turretAngle = sd.confused > 0 ? aim + Math.sin((window.frameCount || 0) * 0.12) * 0.8 :
                        (sd.disoriented > 0 || sd.invertedControls > 0 ? aim + Math.PI : aim);
                    const fireCooldownStep = (typeof getEntityFireCooldownStep === 'function' ? getEntityFireCooldownStep(sd) : 1) *
                        (sd.iceSlowed ? 0.5 : 1);
                    sd.fireCooldown = Math.max(0, sd.fireCooldown - fireCooldownStep);
                } else if (!playerInZone) {
                    sd.fireCooldown = Math.max(sd.fireCooldown, 25);
                }
                if (canShoot && sd.fireCooldown <= 0) {
                    const ang = sd.turretAngle;
                    bullets.push({ x: sd.x+19+Math.cos(ang)*25, y: sd.y+19+Math.sin(ang)*25, w:5, h:5,
                        vx:Math.cos(ang)*6, vy:Math.sin(ang)*6, life:150, owner:'enemy', team: sd.team,
                        type:'fire', damage:sd._kvantOverload ? 80 : 100, trainingZone: zone });
                    sd.fireCooldown = 80;
                }
            } else {
                sd.alive = false;
                const ei = enemies.indexOf(sd);
                if (ei !== -1) enemies.splice(ei, 1);
                trainingShooterTimer++;
                if (trainingShooterTimer >= 420) {
                    sd.hp = sd.maxHp; sd.alive = true;
                    sd.x = sd.spawnX; sd.y = sd.spawnY;
                    resetTrainingDummyEffects(sd);
                    sd.fireCooldown = 80;
                    enemies.push(sd);
                    trainingShooterTimer = 0;
                    spawnParticle(sd.x + 19, sd.y + 19, '#ff4400');
                    spawnParticle(sd.x + 19, sd.y + 19, '#ff8800');
                }
            }
        }
    }
}

function updateDuelZone() {
    // DUEL MODE: Shrinking Zone Logic (Grid Based)
    if (currentMode === 'duel' && duelState) {
        // Shrink timer
        duelState.shrinkTimer++;
        if (duelState.shrinkTimer >= duelState.shrinkInterval) {
            duelState.shrinkTimer = 0;
            // Shrink sides if larger than minSize
            if (duelState.maxX - duelState.minX > duelState.minSize) {
                duelState.minX += duelState.stepSize;
                duelState.maxX -= duelState.stepSize;
            }
            if (duelState.maxY - duelState.minY > duelState.minSize) {
                duelState.minY += duelState.stepSize;
                duelState.maxY -= duelState.stepSize;
            }
        }

        // Helper: is entity inside safe zone?
        function isSafe(ent) {
            const cx = ent.x + ent.w/2;
            const cy = ent.y + ent.h/2;
            return (cx >= duelState.minX && cx <= duelState.maxX &&
                    cy >= duelState.minY && cy <= duelState.maxY);
        }

        // Damage Check Player
        if (!isSafe(tank) && tank.alive !== false) {
            if (!isPlayerDamageProtected()) tank.hp -= 100 / 60; // 100 HP per simulation second
            if (Math.random() > 0.8) spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#FF0000');
            if (tank.hp <= 0) {
                tank.alive = false;
                gameState = 'lose';
                loseModeTrophies();
                syncResultOverlay('lose');
                spawnExplosion(tank.x+tank.w/2, tank.y+tank.h/2, 70, 'tank', tank);
            }
        }

        // Damage Check Enemies
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (!e || !e.alive) continue;

            if (!isSafe(e)) {
                if (!(e.kamikazeUltActive && e.kamikazeInvincible)) e.hp -= 100 / 60;
                if (Math.random() > 0.8) spawnParticle(e.x + e.w/2, e.y + e.h/2, '#FF0000');
                if (e.hp <= 0) {
                    enemies.splice(i, 1);
                    spawnExplosion(e.x+e.w/2, e.y+e.h/2, 65, 'tank', e);
                }
            }
        }
    }
}

function update() {
    updateMusic();
    if (typeof window.isPaused === 'function' && window.isPaused()) return;
    if (gameState !== 'playing') {
        if (typeof syncResultOverlay === 'function' &&
            (typeof lastResultState === 'undefined' || lastResultState !== gameState)) {
            syncResultOverlay(gameState);
        }
        if (gameState === 'win' || gameState === 'lose') {
            // Do not restart on Space — use Enter to restart instead
            if (keys['Enter']) {
                saveProgress(); // Save before reload
                maybeReload();
                keys['Enter'] = false;
            }
        }
        return;
    }

    updateTrainingMode();
    updateDuelZone();

    // Reset AI budget for this frame (reduced for onevsall)
    allyPathReserve = allies.some(ally => ally && ally.alive !== false) ? 1 : 0;
    globalPathBudget = ((currentMode === 'onevsall') ? MAX_PATH_BUDGET_ONEVSALL : MAX_PATH_BUDGET) + allyPathReserve;

    // Rebuild immediately for a new map, then throttle changes to terrain.
    const navRebuildInterval = currentMode === 'onevsall' ? 12 : 4;
    if (navNeedsRebuild && (!navGrid || (window.frameCount || 0) % navRebuildInterval === 0)) {
        buildNavGrid();
        navNeedsRebuild = false;
    }
    
    // player input only when alive
    if (tank.alive !== false) {
        if (tank.moveCooldown > 0) tank.moveCooldown--;
        if (tankType !== 'mechDiy' && tankType !== 'mechShield' && tankType !== 'mechRocket') updateMechPower(tank);
        // mechDiy energy regen runs every frame (even while paralyzed)
        if (tankType === 'mechDiy') {
            const _eUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechDiy', 'energy') : 0;
            tank.mechMaxEnergy = 110 + _eUpgLvl * 20;
            if (typeof tank.mechEnergy === 'undefined') tank.mechEnergy = tank.mechMaxEnergy;
            updateMechPower(tank);
            if (tank.mechEnergy >= 100 && tank.hp < tank.maxHp) {
                tank.hp = Math.min(tank.maxHp, tank.hp + 0.08);
            }
        }
        // mechRocket energy regen and ult cooldown tick
        if (tankType === 'mechRocket') {
            const _rUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechRocket', 'energy') : 0;
            tank.mechMaxEnergy = 150 + _rUpgLvl * 20;
            if (typeof tank.mechEnergy === 'undefined') tank.mechEnergy = tank.mechMaxEnergy;
            updateMechPower(tank);
            if ((tank.mechRocketUltCooldown || 0) > 0) tank.mechRocketUltCooldown--;
        }
        // Kamikaze ult cooldown tick
        if (tankType === 'kamikaze') {
            if ((tank.kamikazeUltCooldown || 0) > 0) tank.kamikazeUltCooldown--;
            if ((tank.kamikazeRecoveryTimer || 0) > 0) tank.kamikazeRecoveryTimer--;
        }
        // mechShield energy regen and shield activation
        if (tankType === 'mechShield') {
            const _sUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechShield', 'energy') : 0;
            tank.mechMaxEnergy = 130 + _sUpgLvl * 20;
            if (typeof tank.mechEnergy === 'undefined') tank.mechEnergy = tank.mechMaxEnergy;
            updateMechPower(tank);
            // Shield active when energy >= 100
            const _hadShield = tank.mechShieldActive;
            tank.mechShieldActive = (tank.mechEnergy || 0) >= 100;
            if (_hadShield && !tank.mechShieldActive) {
                // Shield just dropped — start 30-frame (0.5s) fade
                tank.mechShieldFadeTimer = 30;
            }
            if ((tank.mechShieldFadeTimer || 0) > 0) tank.mechShieldFadeTimer--;
            // Gradually decay shield damage visual over 60 frames
            if ((tank.mechShieldDamagePercent || 0) > 0) {
                tank.mechShieldDamagePercent -= 1.67; // 100/60 = 1.67 per frame
                if (tank.mechShieldDamagePercent < 0) tank.mechShieldDamagePercent = 0;
            }
        }
        // handle paralyze state for player tank
        const hypnosis = tank.myasnoyHypnoTimer > 0 && tank.myasnoyHypnoSource?.alive !== false && tank.myasnoyHypnoSource?.hp > 0;
        if (hypnosis) {
            tank.myasnoyHypnoTimer--;
            tank.paralyzed = true;
            tank.paralyzedTime = Math.max(tank.paralyzedTime || 0, 2);
        }
        const frozenByIce = tank.paralyzed && (tank.frozenEffect || 0) > 0;
        if (tank.paralyzed) {
            tank.paralyzedTime = (tank.paralyzedTime || 0) - 1;
            if (tank.paralyzedTime <= 0) tank.paralyzed = false;
            if (tank.frozenEffect) tank.frozenEffect--;
        }
        if (tank.paralyzed) keys['KeyE'] = false;
        
        // handle ice slow state for player tank (50% slowdown)
        if (tank.iceSlowed) {
            tank.iceSlowedTime = (tank.iceSlowedTime || 0) - 1;
            if (tank.iceSlowedTime <= 0) tank.iceSlowed = false;
        }

        // Wind knockback: smooth decaying push from air bullet
        if (tank.windPushVx || tank.windPushVy) {
            if (typeof canPlaceAt === 'function' && canPlaceAt(tank, tank.x + tank.windPushVx, tank.y)) {
                tank.x += tank.windPushVx;
            } else {
                tank.windPushVx *= -0.5; // bounce slightly
            }
            if (typeof canPlaceAt === 'function' && canPlaceAt(tank, tank.x, tank.y + tank.windPushVy)) {
                tank.y += tank.windPushVy;
            } else {
                tank.windPushVy *= -0.5; // bounce slightly
            }
            tank.windPushVx *= 0.78;
            tank.windPushVy *= 0.78;
            if (Math.abs(tank.windPushVx) < 0.3 && Math.abs(tank.windPushVy) < 0.3) {
                tank.windPushVx = 0;
                tank.windPushVy = 0;
            } else if (Math.random() > 0.6) {
                if (typeof spawnParticle === 'function') spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#a0ffe8', 0.5);
            }
        }
        
        if (tank.invertedControls > 0) {
            tank.invertedControls--;
            // Visual confusion
            if (Math.random() > 0.8) spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#8e44ad');
        }

        let dx = 0, dy = 0;
        let isW = keys['KeyW'], isS = keys['KeyS'], isA = keys['KeyA'], isD = keys['KeyD'];
        
        if (tankType === 'burovoy' && typeof syncBurovoyState === 'function') {
            syncBurovoyState(tank);
        }

        // Spartan speed boost when below 50% HP (adrenaline mechanic)
        if (tankType === 'spartan') {
            const spartanBase = (tankMaxSpeedByType['spartan'] || 3.0) + ((typeof getTankSpeedBonus === 'function') ? getTankSpeedBonus('spartan') : 0);
            tank.speed = parseFloat((tank.hp < tank.maxHp * 0.5 ? spartanBase + 0.3 : spartanBase).toFixed(2));
        }


        
        // Block movement during ice freeze, autopilot, or ultimate charge
        if (frozenByIce || (tank.mechPowerStunTime || 0) > 0 || tank.isAutopilotActive || tank.isUltimateActive || tank.kamikazeUltActive) {
            isW = isS = isA = isD = false;
        }
        
        // Handle Control Inversion (Swap inputs)
        if (tank.invertedControls > 0) {
            [isW, isS] = [isS, isW];
            [isA, isD] = [isD, isA];
        }

        if (isW) { dy -= tank.speed; tank.baseAngle = -Math.PI/2; }
        if (isS) { dy += tank.speed; tank.baseAngle = Math.PI/2; }
        if (isA) { dx -= tank.speed; tank.baseAngle = Math.PI; }
        if (isD) { dx += tank.speed; tank.baseAngle = 0; }
        if (hypnosis) {
            dx = dy = 0;
            const source = tank.myasnoyHypnoSource;
            if (!frozenByIce && !tank.mechPowerStunTime && !tank.kamikazeUltActive && filterTargetsByVision(tank, [source]).length) {
                const point = botCenter(tank), target = botCenter(source);
                tank.baseAngle = botAngle(point, target);
                if (botDistance(point, target) > tank.w) {
                    dx = Math.cos(tank.baseAngle) * tank.speed / 1.5;
                    dy = Math.sin(tank.baseAngle) * tank.speed / 1.5;
                }
            }
        }
        const terrainSpeedFactor = GameTerrain.speedFactor(undefined, tank);
        dx *= terrainSpeedFactor; dy *= terrainSpeedFactor;
        if (tankType === 'kamikaze' && (tank.kamikazeRecoveryTimer || 0) > 0) { dx *= 0.65; dy *= 0.65; }
        // Apply ice-slow 50% movement penalty
        if (tank.iceSlowed) { dx *= 0.5; dy *= 0.5; }
        // Store velocity so flames inherit it (bug fix: flames don't drift back when moving)
        tank._vx = dx; tank._vy = dy;
        if (dx !== 0 || dy !== 0) {
            if (!tank.artilleryMode) {
                tank.trackOffset = (tank.trackOffset + 0.2) % 10;
                moveWithCollision(dx, 0);
                moveWithCollision(0, dy);
            }
        }
        // Preserve fiery tracks on the final dash tick.
        tank._kamikazeTrailThisTick = tankType === 'kamikaze' && tank.kamikazeUltActive;
        if (tankType === 'kamikaze' && tank.kamikazeUltActive) {
            const steerX = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
            const steerY = (keys['KeyS'] ? 1 : 0) - (keys['KeyW'] ? 1 : 0);
            const inverted = tank.invertedControls > 0 ? -1 : 1;
            const steeringAngle = steerX || steerY
                ? Math.atan2(steerY * inverted, steerX * inverted) : tank.kamikazeDashAngle;
            updateKamikazeDash(tank, steeringAngle);
        }
        // turret rotation with arrow keys (same effect as mouse wheel)
        if (keys['ArrowLeft']) tank.turretAngle -= 0.06;
        // Toxic wave replaces the one-use gas bomb without changing its match limit.
        if (tankType === 'toxic' && keys['KeyE']) {
            activateToxicWave(tank, 'player');
            keys['KeyE'] = false;
        }
        // Plasma blast ability for plasma tank on E (limited uses per battle)
        if (tankType === 'plasma' && keys['KeyE']) {
            if ((tank.plasmaBlastUsed || 0) < 2) {
                // Fire a powerful plasma blast that destroys walls and damages all in line
                const ang = tank.turretAngle;
                const sx = tank.x + tank.w/2 + Math.cos(ang) * 25;
                const sy = tank.y + tank.h/2 + Math.sin(ang) * 25;
                const speed = 10;
                bullets.push({
                    x: sx,
                    y: sy,
                    w: 10, h: 10,
                    vx: Math.cos(ang) * speed,
                    vy: Math.sin(ang) * speed,
                    life: 300,
                    owner: 'player',
                    team: 0,
                    type: 'plasmaBlast',
                    damage: 600, // 600 base damage (will be multiplied by upgrades separately)
                    piercing: true,
                    destroysWalls: true // will destroy walls it hits
                });
                tank.plasmaBlastUsed = (tank.plasmaBlastUsed || 0) + 1;
                tank.fireCooldown = 60; // short cooldown after blast
            }
            keys['KeyE'] = false;
        }
        // Inversion of Control ability for illuminat tank on E
        if (tankType === 'illuminat' && keys['KeyE']) {
            if ((tank.inversionUsed || 0) < 2) {
                // Inversion of Control: All nearby enemies move in opposite direction
                const range = 350;
                const cx = tank.x + tank.w/2;
                const cy = tank.y + tank.h/2;
                
                // Visual Effect Ring
                objects.push({
                     type: 'explosion', 
                     x: cx, y: cy, 
                     radius: range, 
                     life: 45, 
                     maxLife: 45,
                     color: 'rgba(155, 89, 182, 0.2)' 
                });
                 // Visual Particles
                for (let k=0; k<20; k++) {
                    const a = Math.random() * Math.PI*2;
                    const r = range * Math.sqrt(Math.random());
                    spawnParticle(cx + Math.cos(a)*r, cy + Math.sin(a)*r, '#8e44ad');
                }

                // Affect Enemies
                for (const e of enemies) {
                    const ex = e.x + e.w/2;
                    const ey = e.y + e.h/2;
                    if (Math.hypot(ex-cx, ey-cy) <= range) {
                        e.invertedControls = 120; // 2 seconds
                        e.confused = 120; // Add confusion for turret spinning too
                    }
                }
                
                // Affect Allies (if friendly fire/confusion enabled? No, usually beneficial only)
                
                tank.inversionUsed = (tank.inversionUsed || 0) + 1;
                GameTerrain.activateIlluminatSuper(tank);
            }
            keys['KeyE'] = false;
        }

        // Mirror tank ability (E) - Mirror Shield
        if (tankType === 'mirror') {
             if (keys['KeyE']) {
                if (!tank.mirrorShieldActive && (!tank.mirrorShieldCooldown || tank.mirrorShieldCooldown <= 0)) {
                    tank.mirrorShieldActive = true;
                    tank.mirrorShieldTimer = 120; // 2 seconds (60fps * 2)
                    tank.mirrorShieldCooldown = 60 * 15; // 15 seconds
                }
                keys['KeyE'] = false;
            }
            if (tank.mirrorShieldActive) {
                tank.mirrorShieldTimer--;
                if (tank.mirrorShieldTimer <= 0) {
                    tank.mirrorShieldActive = false;
                }
            }
            if (tank.mirrorShieldCooldown > 0) tank.mirrorShieldCooldown--;
        }

        // Time Tank Ability (E) - Time Rewind (Back 5 seconds)
        if (tankType === 'time') {
            if (keys['KeyE']) {
                if (!tank.teleportCooldown || tank.teleportCooldown <= 0) {
                    // Rewind logic
                    if (tank.history && tank.history.length > 0) {
                        // Get the oldest state (5 seconds ago, or as far as we have)
                        const oldState = tank.history[0];
                        
                        // FX at current position (vanish - Implosion style)
                        objects.push({ type: 'implosion', x: tank.x + tank.w/2, y: tank.y + tank.h/2, radius: 45, life: 25, maxLife: 25, color: '#00ffff' }); // Cyan Flash
                        for(let i=0; i<40; i++) {
                            spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#00ffff', 6);
                        }

                        // Teleport back
                        tank.x = oldState.x;
                        tank.y = oldState.y;
                        tank.turretAngle = oldState.turretAngle;
                        tank.baseAngle = oldState.baseAngle;
                        // Optional: Restore HP? For now, let's keep it just movement to avoid exploit/confusion
                        // tank.hp = Math.min(tank.maxHp, Math.max(tank.hp, oldState.hp));

                        // FX at new position (appear - Explosion style)
                        objects.push({ type: 'explosion', x: tank.x + tank.w/2, y: tank.y + tank.h/2, radius: 60, life: 30, color: '#ff00ff' }); // Magenta Flash
                        for(let i=0; i<50; i++) {
                            spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#ff00ff', 6);
                        }
                        
                        // Clear history to prevent jumping back to same spot immediately? 
                        // Or keep it for continuous rewinding?
                        // Usually clear history to reset the timeline.
                        tank.history = []; 
                        
                        tank.teleportCooldown = 60 * 10; // 10 seconds standard cooldown
                    }
                }
                keys['KeyE'] = false;
            }
            if (tank.teleportCooldown > 0) tank.teleportCooldown--;
        }

        // Imitator Tank Ability (E) — Transform into nearest enemy for 6 seconds (cooldown 18s)
        if (tankType === 'imitator' && !tank.imitatorActive) {
            if (keys['KeyE']) {
                if (!tank.imitatorCooldown || tank.imitatorCooldown <= 0) {
                    // Find nearest alive enemy
                    let nearest = null;
                    let nearestDist = Infinity;
                    const pcx = tank.x + tank.w / 2;
                    const pcy = tank.y + tank.h / 2;
                    for (const e of enemies) {
                        if (!e.alive) continue;
                        const d = Math.hypot((e.x + e.w/2) - pcx, (e.y + e.h/2) - pcy);
                        if (d < nearestDist) { nearestDist = d; nearest = e; }
                    }
                    if (nearest) {
                        let copiedType = nearest.tankType || 'normal';
                        // Can't copy dummy tanks or another imitator — but mirror is allowed
                        const validCopyTypes = ['normal','ice','fire','buratino','toxic','plasma','musical','illuminat','mirror','egyptian','machinegun','waterjet','buckshot','electric','burovoy','robot','medical','roman','time','mine','pyro','spartan','air','kamikaze','mechDiy','mechShield','mechRocket'];
                        if (!validCopyTypes.includes(copiedType)) {
                            copiedType = 'normal'; // Default to normal tank if invalid
                        }
                        const missingHp = Math.max(0, tank.maxHp - tank.hp);
                        tank.imitatorActive = true;
                        tank.imitatorTimer = 300; // 5 seconds at 60fps
                        tank.imitatorCooldown = 60 * 15; // 15 second cooldown
                        tank.originalTankType = 'imitator';
                        tank.originalMaxHp = tank.maxHp;
                        tankType = copiedType;
                        setTankSpeed(tankType);
                        setTankHP(tankType);
                        tank.hp = Math.max(0, tank.maxHp - missingHp);
                        // Initialize mech energy when copying mechs
                        if (copiedType === 'mechDiy') {
                            const _eUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechDiy', 'energy') : 0;
                            tank.mechMaxEnergy = 110 + _eUpgLvl * 20;
                            tank.mechEnergy = tank.mechMaxEnergy;
                        } else if (copiedType === 'mechShield') {
                            const _sUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechShield', 'energy') : 0;
                            tank.mechMaxEnergy = 130 + _sUpgLvl * 20;
                            tank.mechEnergy = tank.mechMaxEnergy;
                            tank.mechShieldActive = true;
                            tank.mechShieldHP = 300;
                            tank.mechShieldMaxHP = 300;
                            tank.mechShieldDamagePercent = 0;
                        } else if (copiedType === 'mechRocket') {
                            const _rUpgLvl = (typeof getTankUpgrade === 'function') ? getTankUpgrade('mechRocket', 'energy') : 0;
                            tank.mechMaxEnergy = 150 + _rUpgLvl * 20;
                            tank.mechEnergy = tank.mechMaxEnergy;
                            tank.mechRocketUltCooldown = 0;
                        } else if (copiedType === 'time') {
                            // Initialize time tank history for rewind ability
                            if (!tank.history) tank.history = [];
                        }
                        // Rainbow transformation particles
                        for (let i = 0; i < 35; i++) {
                            const hue = (i / 35) * 360;
                            spawnParticle(pcx + (Math.random()-0.5)*30, pcy + (Math.random()-0.5)*30,
                                `hsl(${hue},100%,60%)`, 7);
                        }
                        objects.push({ type: 'explosion', x: pcx, y: pcy, radius: 55, life: 25, maxLife: 25, color: 'rgba(200,100,255,0.3)' });
                    }
                }
                keys['KeyE'] = false;
            }
        }
        // Tick imitator transformation timer
        if (tank.imitatorActive) {
            tank.imitatorTimer--;
            if (tank.imitatorTimer <= 0) {
                // Revert to imitator form
                const missingHp = Math.max(0, tank.maxHp - tank.hp);
                tank.imitatorActive = false;
                tankType = tank.originalTankType || 'imitator';
                setTankSpeed(tankType);
                setTankHP(tankType);
                tank.hp = Math.max(0, tank.maxHp - missingHp);
                // Clean up any copied-type state
                tank.mirrorShieldActive = false;
                tank.mirrorShieldTimer = 0;
                tank.beamActive = false;
                tank.waterjetActive = false;
                tank.waterjetTimer = 0;
                tank.flamethrowerShots = 0;
                tank.history = [];
                tank.mechEnergy = 0;
                tank.mechMaxEnergy = 0;
                tank.mechBurstShots = 0;
                tank.mechShieldActive = false;
                tank.mechShieldHP = 0;
                tank.mechShieldMaxHP = 0;
                tank.mechShieldDamagePercent = 0;
                tank.mechRocketUltCooldown = 0;
                // Revert particle burst
                const rx = tank.x + tank.w/2, ry = tank.y + tank.h/2;
                for (let i = 0; i < 20; i++) {
                    const hue = (i / 20) * 360;
                    spawnParticle(rx + (Math.random()-0.5)*24, ry + (Math.random()-0.5)*24,
                        `hsl(${hue},100%,65%)`, 5);
                }
            }
        }
        if (tank.imitatorCooldown > 0) tank.imitatorCooldown--;

        // electric / Electric Ability (E) — Ultimate: charge 1s, then nova through walls
        if (tankType === 'electric') {
            if (keys['KeyE']) {
                if (!tank.isUltimateActive && (!tank.ultimateCooldown || tank.ultimateCooldown <= 0)) {
                    // Activate ultimate: charge (stop) for 1 second
                    tank.isUltimateActive = true;
                    tank.ultimateTimer = 60; // 1 second at 60fps
                    tank.ultimateCooldown = 900; // 15 seconds cooldown

                    // Visual charge effect
                    for (let i = 0; i < 30; i++) {
                        spawnParticle(tank.x + tank.w/2 + (Math.random()-0.5)*tank.w*1.2,
                                     tank.y + tank.h/2 + (Math.random()-0.5)*tank.h*1.2,
                                     '#00d4ff', 1);
                    }
                }
                keys['KeyE'] = false;
            }
        }

        // Ice / Ice Wave Ability (E) — Ultimate: charge 0.5s, then ice wave that fully freezes nearby enemies
        if (tankType === 'ice') {
            if (keys['KeyE']) {
                if (!tank.isUltimateActive && (!tank.ultimateCooldown || tank.ultimateCooldown <= 0)) {
                    tank.isUltimateActive = true;
                    tank.ultimateTimer = 30; // 0.5s charge
                    tank.ultimateCooldown = 600; // 10s cooldown
                    tank.iceUltimate = true; // mark this ultimate as ice
                    // Visual frost charge
                    for (let i = 0; i < 30; i++) {
                        spawnParticle(tank.x + tank.w/2 + (Math.random()-0.5)*tank.w*1.2,
                                     tank.y + tank.h/2 + (Math.random()-0.5)*tank.h*1.2,
                                     '#a8e6ff', 1);
                    }
                }
                keys['KeyE'] = false;
            }
        }

        // Medical Tank: E key creates healing zone for 5 seconds
        if (tankType === 'medical') {
            if (keys['KeyE']) {
                if (!tank.medicalZoneCooldown || tank.medicalZoneCooldown <= 0) {
                    const zoneX = tank.x + tank.w / 2;
                    const zoneY = tank.y + tank.h / 2;
                    medicalZones.push({
                        x: zoneX,
                        y: zoneY,
                        radius: 150,
                        life: 300, // 5 seconds at 60fps
                        maxLife: 300,
                        healRate: 1.5, // HP per frame
                        team: tank.team
                    });
                    tank.medicalZoneCooldown = 720; // 12 second cooldown
                    // Spawn effect
                    for (let i = 0; i < 25; i++) {
                        spawnParticle(zoneX + (Math.random()-0.5)*120, zoneY + (Math.random()-0.5)*120, '#00ff88', 0.7);
                    }
                }
                keys['KeyE'] = false;
            }
        }
        if (tank.medicalZoneCooldown > 0) tank.medicalZoneCooldown--;

        if (tankType === 'egyptian') {
            if (keys['KeyE']) {
                if (!tank.egyptianSwarmActive && (!tank.egyptianSwarmCooldown || tank.egyptianSwarmCooldown <= 0)) {
                    tank.egyptianSwarmActive = true;
                    tank.egyptianSwarmTimer = EGYPTIAN_SWARM_DURATION;
                    tank.egyptianSwarmCooldown = EGYPTIAN_SWARM_COOLDOWN;
                    if (typeof createPharaohSwarm === 'function') createPharaohSwarm(tank, EGYPTIAN_SWARM_DURATION);
                    for (let i = 0; i < 22; i++) {
                        spawnParticle(
                            tank.x + tank.w / 2 + (Math.random() - 0.5) * 70,
                            tank.y + tank.h / 2 + (Math.random() - 0.5) * 70,
                            '#111114',
                            0.9
                        );
                    }
                }
                keys['KeyE'] = false;
            }
            if (tank.egyptianSwarmActive) {
                tank.egyptianSwarmTimer--;
                if (tank.egyptianSwarmTimer <= 0) {
                    tank.egyptianSwarmActive = false;
                }
            }
            if (tank.egyptianSwarmCooldown > 0) tank.egyptianSwarmCooldown--;
        }

        if (tankType === 'burovoy') {
            if (keys['KeyE']) {
                if (!tank.burovoyBurrowActive && (!tank.burovoyUltCooldown || tank.burovoyUltCooldown <= 0) && typeof castBurovoyUltimate === 'function') {
                    castBurovoyUltimate(tank);
                    tank.burovoyUltCooldown = BUROVOY_ULT_COOLDOWN;
                }
                keys['KeyE'] = false;
            }
            if (tank.burovoyUltCooldown > 0) tank.burovoyUltCooldown--;
        }

        // Kamikaze: E key activates "Разгон" dash in turret direction
        if (tankType === 'kamikaze' && keys['KeyE']) {
            if (startKamikazeDash(tank)) {
                for (let _kp = 0; _kp < 14; _kp++) {
                    const _ka = Math.random() * Math.PI * 2;
                    spawnParticle(tank.x + tank.w/2 + Math.cos(_ka)*18, tank.y + tank.h/2 + Math.sin(_ka)*18, '#ff4400');
                }
            }
            keys['KeyE'] = false;
        }


        // Buratino ultimate launches three waves while the tank remains mobile.
        if (tankType === 'buratino') {
            if (keys['KeyE']) {
                if (!tank.barrageCooldown || tank.barrageCooldown <= 0) {
                    createBuratinoBarrage(tank, true);
                    tank.barrageCooldown = 900;
                }
                keys['KeyE'] = false;
            }
        }
        if (tank.barrageCooldown > 0) tank.barrageCooldown--;

        // Musical Tank: E key sound ricochet - 8 bouncing projectiles
        if (tankType === 'musical') {
            if (keys['KeyE']) {
                if (!tank.soundRicochetCooldown || tank.soundRicochetCooldown <= 0) {
                    const tankCenterX = tank.x + tank.w / 2;
                    const tankCenterY = tank.y + tank.h / 2;
                    // 8 projectiles spread in all directions
                    for (let i = 0; i < 8; i++) {
                        const angle = (Math.PI * 2 / 8) * i;
                        const speed = 5;
                        musicalSoundWaves.push({
                            x: tankCenterX,
                            y: tankCenterY,
                            vx: Math.cos(angle) * speed,
                            vy: Math.sin(angle) * speed,
                            radius: 6,
                            life: 300, // 5 seconds
                            maxLife: 300,
                            team: tank.team,
                            damage: 75,
                            bounces: 0,
                            maxBounces: 8
                        });
                    }
                    tank.soundRicochetCooldown = 720; // 12 second cooldown (match medical)
                    // Spawn particles
                    for (let i = 0; i < 40; i++) {
                        const angle = Math.random() * Math.PI * 2;
                        spawnParticle(tankCenterX + Math.cos(angle)*30, tankCenterY + Math.sin(angle)*30, '#00ffff', 0.7);
                    }
                }
                keys['KeyE'] = false;
            }
        }
        if (tank.soundRicochetCooldown > 0) tank.soundRicochetCooldown--;

        // (Sport tank ability removed)
        // Robot Tank: E key spawns 3 combat drones
        if (tankType === 'robot') {
            if (keys['KeyE']) {
                if (!tank.robotDroneCooldown || tank.robotDroneCooldown <= 0) {
                    const cx = tank.x + tank.w / 2;
                    const cy = tank.y + tank.h / 2;
                    const offsets = [
                        { dx: -40, dy: -30 },
                        { dx:  40, dy: -30 },
                        { dx:   0, dy:  40 }
                    ];
                    for (const off of offsets) {
                        playerDrones.push({
                            x: cx + off.dx - 12, y: cy + off.dy - 12,
                            w: 24, h: 24,
                            speed: 2.5,
                            hp: 150, maxHp: 150,
                            life: 600, maxLife: 600,
                            fireCooldown: Math.floor(Math.random() * 40),
                            turretAngle: 0,
                            wanderAngle: Math.random() * Math.PI * 2,
                            alive: true,
                            team: 0
                        });
                    }
                    tank.robotDroneCooldown = 900; // 15 second cooldown
                    // Spawn effect
                    for (let i = 0; i < 20; i++) {
                        spawnParticle(cx + (Math.random()-0.5)*60, cy + (Math.random()-0.5)*60, '#00e5ff', 0.8);
                    }
                }
                keys['KeyE'] = false;
            }
        }
        if (tank.robotDroneCooldown > 0) tank.robotDroneCooldown--;
        // Roman standard calls in a small legion after a vulnerable rally period.
        if (tankType === 'roman' && keys['KeyE']) {
            castRomanBanner(tank, 'player');
            keys['KeyE'] = false;
        }
        // Квант: E — «Перегруз сети» (волна замедляет/снижает урон врагов, через 5с взрыв 80 урона)
        if (tankType === 'kvant') {
            if (keys['KeyE'] && (!tank.kvantUltCooldown || tank.kvantUltCooldown <= 0) && !tank.kvantUltActive) {
                tank.kvantUltActive = true;
                tank.kvantUltTimer = 300; // 5 seconds at 60fps
                tank.kvantUltCooldown = 900; // 15 seconds cooldown
                const _cx = tank.x + tank.w/2, _cy = tank.y + tank.h/2;
                // Expanding wave ring effect
                objects.push({ type: 'shockwave', x: _cx, y: _cy, radius: 10, speed: 18, life: 14, maxLife: 14, color: '#00e5ff' });
                // Apply overload debuff to all nearby enemies within 250px
                for (let _ei = 0; _ei < enemies.length; _ei++) {
                    const _e = enemies[_ei];
                    if (!_e || !_e.alive) continue;
                    if (Math.hypot((_e.x + _e.w/2) - _cx, (_e.y + _e.h/2) - _cy) <= 250) {
                        _e._kvantOverload = true;
                        _e._kvantOverloadTimer = 300; // 5 seconds
                        if (!_e._kvantBaseSpeed) _e._kvantBaseSpeed = _e.speed;
                    }
                }
                for (let _p = 0; _p < 40; _p++) {
                    const _pa = Math.random() * Math.PI * 2, _pd = Math.random() * 130;
                    spawnParticle(_cx + Math.cos(_pa)*_pd, _cy + Math.sin(_pa)*_pd, '#00e5ff', 0.85);
                }
                keys['KeyE'] = false;
            }
        }
        if (tank.kvantUltActive) {
            tank.kvantUltTimer--;
            if (tank.kvantUltTimer <= 0) tank.kvantUltActive = false;
        }
        if ((tank.kvantUltCooldown || 0) > 0) tank.kvantUltCooldown--;
        // Tick overload debuff on enemies each frame; explode on expiry
        for (let _oi = enemies.length - 1; _oi >= 0; _oi--) {
            const _oe = enemies[_oi];
            if (!_oe || !_oe.alive || !_oe._kvantOverload) continue;
            _oe._kvantOverloadTimer--;
            // 20% speed penalty each frame
            _oe.speed = (_oe._kvantBaseSpeed || _oe.speed) * 0.8;
            if (_oe._kvantOverloadTimer <= 0) {
                // Debuff expired — Квант explosion: cyan shockwave burst
                _oe._kvantOverload = false;
                _oe.speed = _oe._kvantBaseSpeed || _oe.speed;
                _oe._kvantBaseSpeed = null;
                const _ex = _oe.x + _oe.w/2, _ey = _oe.y + _oe.h/2;
                // Cyan shockwave ring (handled in tanks.js via color flag)
                if (typeof objects !== 'undefined') {
                    objects.push({ type: 'shockwave', x: _ex, y: _ey, radius: 5, speed: 14, life: 18, maxLife: 18, color: '#00e5ff' });
                    objects.push({ type: 'shockwave', x: _ex, y: _ey, radius: 5, speed: 8,  life: 14, maxLife: 14, color: '#00e5ff' });
                }
                // Cyan particles burst
                if (typeof spawnParticle === 'function') {
                    for (let _pp = 0; _pp < 18; _pp++) {
                        const _pa = Math.random() * Math.PI * 2, _pd = Math.random() * 45;
                        spawnParticle(_ex + Math.cos(_pa)*_pd, _ey + Math.sin(_pa)*_pd, '#00e5ff', 0.85);
                    }
                }
                if (!(_oe.kamikazeUltActive && _oe.kamikazeInvincible)) _oe.hp -= 80;
                if (_oe.hp <= 0) {
                    if (typeof objects !== 'undefined') objects.push({ type: 'shockwave', x: _ex, y: _ey, radius: 5, speed: 18, life: 20, maxLife: 20, color: '#00e5ff' });
                    if (typeof spawnExplosion === 'function') spawnExplosion(_ex, _ey, 50, 'tank', _oe);
                    enemies.splice(_oi, 1);
                    if (typeof gainTrophies === 'function') gainTrophies(1);
                    // Trigger win immediately if this was the last enemy alive
                    // (updatePhysics win-check may not fire correctly for kills originating outside physics.js)
                    if (enemies.length === 0 && gameState === 'playing' && currentMode !== 'training' && currentMode !== 'war') {
                        gameState = 'win';
                        if (!window._customMapActive) {
                            awardVictoryTrophies(currentMode);
                            awardVictoryTokens(currentMode);
                            if (typeof saveProgress === 'function') saveProgress();
                        }
                        if (typeof syncResultOverlay === 'function') syncResultOverlay('win');
                    }
                }
            }
        }
        // Myasnoy "Отделение" ult — separate eye from body
        if (tankType === 'myasnoy') {
            if (keys['KeyE'] && !tank.myasnoyUltActive && (tank.myasnoyUltCooldown || 0) <= 0) {
                const _originX = tank.x;
                const _originY = tank.y;
                const _mySpeedBonus = typeof getTankSpeedBonus === 'function' ? getTankSpeedBonus('myasnoy') : 0;
                const _myBodyMaxHp = roundMyasnoyFormHp(tank.maxHp * (300 / 320), 10);
                const _myBodyHp = Math.min(_myBodyMaxHp, roundMyasnoyFormHp(tank.hp * (300 / 320), 1));
                const _myBodySpot = findFreeSpot(_originX, _originY, tank.w, tank.h, 140, 10, tank, 20) || { x: _originX, y: _originY };
                // Activate separation: spawn body as ally bot, player becomes eye
                const _myBodyBot = {
                    x: _myBodySpot.x, y: _myBodySpot.y, w: tank.w, h: tank.h,
                    color: tank.color,
                    tankType: 'myasnoy',
                    hp: _myBodyHp,
                    maxHp: _myBodyMaxHp,
                    turretAngle: tank.turretAngle, baseAngle: 0,
                    speed: parseFloat((3.2 + _mySpeedBonus).toFixed(1)), trackOffset: 0, alive: true, team: 0,
                    stuckCount: 0, fireCooldown: 0,
                    myasnoyBurstShots: 0, myasnoyReloading: false,
                    dodgeAccuracy: 0.85,
                    heat: 0, overheated: false,
                    _vx: 0, _vy: 0,
                    paralyzed: false, paralyzedTime: 0,
                    robotDroneCooldown: 0,
                    isMyasnoyBody: true
                };
                allies.push(_myBodyBot);
                tank.myasnoyBodyBot = _myBodyBot;
                tank.myasnoyUltActive = true;
                tank.myasnoyBurstFrames = 0;
                tank.myasnoyReloading = false;
                tank.myasnoyUltTimer = 600; // 10 seconds
                const _myEyeMaxHp = roundMyasnoyFormHp(tank.maxHp * (180 / 320), 10);
                tank.hp = _myEyeMaxHp;
                tank.maxHp = _myEyeMaxHp;
                tank.speed = parseFloat((3.6 + _mySpeedBonus).toFixed(1));
                // Animate the eye separating from the body instead of teleporting instantly
                const _sepAng = tank.turretAngle;
                const _eyeStartDist = tank.w * 1.0;
                const _eyeTargetDist = tank.w * 1.95;
                const _eyeStartCandidateX = _myBodySpot.x + Math.cos(_sepAng) * _eyeStartDist;
                const _eyeStartCandidateY = _myBodySpot.y + Math.sin(_sepAng) * _eyeStartDist;
                const _eyeStartSpot = findFreeSpot(_eyeStartCandidateX, _eyeStartCandidateY, tank.w, tank.h, 140, 10, tank, 20) || {
                    x: Math.max(0, Math.min(worldWidth - tank.w, _eyeStartCandidateX)),
                    y: Math.max(0, Math.min(worldHeight - tank.h, _eyeStartCandidateY))
                };
                const _eyeTargetCandidateX = _myBodySpot.x + Math.cos(_sepAng) * _eyeTargetDist;
                const _eyeTargetCandidateY = _myBodySpot.y + Math.sin(_sepAng) * _eyeTargetDist;
                const _eyeTargetSpot = findFreeSpot(_eyeTargetCandidateX, _eyeTargetCandidateY, tank.w, tank.h, 220, 10, tank, 20) || _eyeStartSpot;
                tank.myasnoySeparationStartX = _eyeStartSpot.x;
                tank.myasnoySeparationStartY = _eyeStartSpot.y;
                tank.myasnoySeparationTargetX = _eyeTargetSpot.x;
                tank.myasnoySeparationTargetY = _eyeTargetSpot.y;
                tank.myasnoySeparationAnim = 18;
                tank.myasnoySeparationAnimMax = 18;
                tank.x = _eyeStartSpot.x;
                tank.y = _eyeStartSpot.y;
                const _mySx = _myBodySpot.x + tank.w/2, _mySy = _myBodySpot.y + tank.h/2;
                for (let _sp = 0; _sp < 14; _sp++) {
                    const _spa = Math.random() * Math.PI * 2;
                    spawnParticle(_mySx + Math.cos(_spa) * 20, _mySy + Math.sin(_spa) * 20, '#cc0000', 0.95);
                }
                if (typeof objects !== 'undefined') {
                    objects.push({ type: 'shockwave', x: _mySx, y: _mySy, radius: 3, speed: 8, life: 16, maxLife: 16, color: '#8a0000' });
                }
                keys['KeyE'] = false;
            } else if (keys['KeyE'] && tank.myasnoyUltActive && (tank.myasnoyEyeUltCooldown || 0) <= 0) {
                // Eye ult: hypnosis beam in a tighter cone than the normal slash
                const _myEx = tank.x + tank.w/2, _myEy = tank.y + tank.h/2;
                const _myRadius = tank.w * 1.65;
                const _myHalfArc = Math.PI * 0.48;
                let _myHypCount = 0;
                for (let _ei = enemies.length - 1; _ei >= 0; _ei--) {
                    const _e = enemies[_ei];
                    if (!_e || !_e.alive) continue;
                    const _eDx = (_e.x + _e.w/2) - _myEx, _eDy = (_e.y + _e.h/2) - _myEy;
                    if (Math.hypot(_eDx, _eDy) <= _myRadius) {
                        let _eAngD = Math.atan2(_eDy, _eDx) - tank.turretAngle;
                        while (_eAngD > Math.PI) _eAngD -= Math.PI * 2;
                        while (_eAngD < -Math.PI) _eAngD += Math.PI * 2;
                        if (Math.abs(_eAngD) > _myHalfArc) continue;
                        _e.myasnoyHypnoTimer = 300;
                        _e.hitFlashTime = Date.now();
                        _e.path = [];
                        _e.pathIndex = 0;
                        _e.pathRecalc = 0;
                        _myHypCount++;
                    }
                }
                tank.myasnoyHypnoBeamTimer = 24;
                objects.push({ type: 'shockwave', x: _myEx, y: _myEy, radius: 6, speed: 9, life: 18, maxLife: 18, color: 'rgba(173,106,255,0.9)' });
                objects.push({ type: 'shockwave', x: _myEx, y: _myEy, radius: 3, speed: 6,  life: 14, maxLife: 14, color: 'rgba(228,193,255,0.9)' });
                for (let _pp = 0; _pp < 18 + _myHypCount * 2; _pp++) {
                    const _pa = tank.turretAngle + (Math.random() - 0.5) * (_myHalfArc * 2.2);
                    const _pd = _myRadius * (0.35 + Math.random() * 0.65);
                    spawnParticle(_myEx + Math.cos(_pa) * _pd, _myEy + Math.sin(_pa) * _pd, _pp % 2 === 0 ? '#b86cff' : '#f1d7ff', 0.92);
                }
                tank.myasnoyEyeUltCooldown = 480;
                keys['KeyE'] = false;
            } else {
                keys['KeyE'] = false;
            }
            // Tick eye ult cooldown
            if ((tank.myasnoyEyeUltCooldown || 0) > 0) tank.myasnoyEyeUltCooldown--;
            // Tick separation; check body bot alive — only revert when body is destroyed
            if (tank.myasnoyUltActive) {
                if ((tank.myasnoySeparationAnim || 0) > 0) {
                    const _sepMax = Math.max(1, tank.myasnoySeparationAnimMax || 18);
                    const _sepProg = 1 - (tank.myasnoySeparationAnim / _sepMax);
                    const _sepEase = 1 - Math.pow(1 - Math.max(0, Math.min(1, _sepProg)), 3);
                    tank.x = tank.myasnoySeparationStartX + (tank.myasnoySeparationTargetX - tank.myasnoySeparationStartX) * _sepEase;
                    tank.y = tank.myasnoySeparationStartY + (tank.myasnoySeparationTargetY - tank.myasnoySeparationStartY) * _sepEase;
                    if (typeof spawnParticle === 'function') {
                        const _sepCx = tank.x + tank.w / 2;
                        const _sepCy = tank.y + tank.h / 2;
                        spawnParticle(_sepCx + (Math.random() - 0.5) * 12, _sepCy + (Math.random() - 0.5) * 12, '#d31616', 0.75);
                        spawnParticle(
                            _sepCx - Math.cos(tank.turretAngle) * (12 + Math.random() * 12),
                            _sepCy - Math.sin(tank.turretAngle) * (12 + Math.random() * 12),
                            '#6a0000',
                            0.55
                        );
                    }
                    tank.myasnoySeparationAnim--;
                }
                const _bodyAlive = tank.myasnoyBodyBot && tank.myasnoyBodyBot.alive !== false;
                if (_bodyAlive && checkRectCollision(tank, tank.myasnoyBodyBot)) {
                    const _unstick = findFreeSpot(
                        tank.myasnoyBodyBot.x + Math.cos(tank.turretAngle) * tank.w * 1.2,
                        tank.myasnoyBodyBot.y + Math.sin(tank.turretAngle) * tank.h * 1.2,
                        tank.w,
                        tank.h,
                        180,
                        10,
                        tank,
                        20
                    );
                    if (_unstick) {
                        tank.x = _unstick.x;
                        tank.y = _unstick.y;
                        if ((tank.myasnoySeparationAnim || 0) > 0) {
                            tank.myasnoySeparationStartX = _unstick.x;
                            tank.myasnoySeparationStartY = _unstick.y;
                        }
                    }
                }
                if (!_bodyAlive) {
                    // Return to normal form
                    tank.myasnoyUltActive = false;
                    tank.myasnoyBurstFrames = 0;
                    tank.myasnoyReloading = false;
                    const _restoredMaxHp = tankMaxHpByType.myasnoy + getTankUpgrade('myasnoy', 'hp') * 50;
                    const _restoredSpeed = ((typeof tankMaxSpeedByType !== 'undefined' && tankMaxSpeedByType['myasnoy']) || 3.0) + (typeof getTankSpeedBonus === 'function' ? getTankSpeedBonus('myasnoy') : 0);
                    const _hpRatio = tank.hp / tank.maxHp;
                    tank.maxHp = _restoredMaxHp;
                    tank.hp = Math.max(1, Math.round(_restoredMaxHp * _hpRatio));
                    tank.speed = parseFloat(_restoredSpeed.toFixed(1));
                    tank.myasnoyUltCooldown = 720;
                    tank.myasnoyBodyBot = null;
                    tank.myasnoyHypnoBeamTimer = 0;
                    tank.myasnoyAttackTimer = 0;
                    tank.myasnoyAttackHitTargets = null;
                    tank.myasnoySeparationAnim = 0;
                    tank.myasnoySeparationAnimMax = 0;
                    // Return visual
                    for (let _rp = 0; _rp < 16; _rp++) {
                        spawnParticle(tank.x + tank.w/2 + (Math.random()-0.5)*30, tank.y + tank.h/2 + (Math.random()-0.5)*30, '#aa0000', 0.9);
                    }
                }
            }
            if ((tank.myasnoyUltCooldown || 0) > 0) tank.myasnoyUltCooldown--;
            if ((tank.myasnoyAttackTimer || 0) > 0) tank.myasnoyAttackTimer--;
            if ((tank.myasnoyHypnoBeamTimer || 0) > 0) tank.myasnoyHypnoBeamTimer--;
        }
        if (tank.isAutopilotActive) {
            tank.autoPilotTimer--;
            if (tank.autoPilotTimer <= 0) {
                tank.isAutopilotActive = false;
            }
        }
        // Tick player overload debuff (applied by enemy Квант bot ult)
        if (tank._kvantOverload) {
            tank._kvantOverloadTimer--;
            tank.speed = (tank._kvantBaseSpeed || tank.speed) * 0.8;
            if (tank._kvantOverloadTimer <= 0) {
                tank._kvantOverload = false;
                tank.speed = tank._kvantBaseSpeed || tank.speed;
                tank._kvantBaseSpeed = null;
                const _ptx = tank.x + tank.w/2, _pty = tank.y + tank.h/2;
                if (typeof objects !== 'undefined') {
                    objects.push({ type: 'shockwave', x: _ptx, y: _pty, radius: 5, speed: 14, life: 18, maxLife: 18, color: '#00e5ff' });
                    objects.push({ type: 'shockwave', x: _ptx, y: _pty, radius: 5, speed: 8,  life: 14, maxLife: 14, color: '#00e5ff' });
                }
                for (let _pp = 0; _pp < 18; _pp++) {
                    const _pa = Math.random() * Math.PI * 2, _pd = Math.random() * 45;
                    if (typeof spawnParticle === 'function') spawnParticle(_ptx + Math.cos(_pa)*_pd, _pty + Math.sin(_pa)*_pd, '#00e5ff', 0.85);
                }
                if (!isPlayerDamageProtected()) tank.hp -= 80;
                if (tank.hp <= 0 && gameState === 'playing') {
                    tank.alive = false;
                    gameState = 'lose';
                    if (typeof syncResultOverlay === 'function') syncResultOverlay('lose');
                }
            }
        }
        if (tank.autoPilotCooldown > 0) tank.autoPilotCooldown--;

        // Update ultimate timers
        if (tank.isUltimateActive) {
            tank.ultimateTimer--;
            if (tank.ultimateTimer <= 0) {
                // End charge and unleash nova that hits all enemies through walls
                tank.isUltimateActive = false;
                const cx = tank.x + tank.w/2;
                const cy = tank.y + tank.h/2;
                if (tank.iceUltimate) {
                    // Ice wave: completely freeze all enemies in radius
                    tank.iceUltimate = false;
                    if (typeof createIceNova === 'function') {
                        createIceNova(cx, cy, 220, tank.team);
                    }
                    for (let p = 0; p < 40; p++) spawnParticle(cx + (Math.random()-0.5)*120, cy + (Math.random()-0.5)*120, '#a8e6ff', 0.9);
                } else {
                    // Reduced radius ~200px for electric electric ultimate
                    if (typeof createElectricNova === 'function') {
                        createElectricNova(cx, cy, 200, Math.round(200 * getPlayerDmgMult()), tank.team);
                    }
                    // Center burst particles
                    for (let p = 0; p < 40; p++) spawnParticle(cx + (Math.random()-0.5)*120, cy + (Math.random()-0.5)*120, '#00f2ff', 0.9);
                }
            }
        }
        if (tank.ultimateCooldown > 0) tank.ultimateCooldown--;

        // Persistent Illuminat signs hurt hostile units standing on them.
        updateIlluminatMarkDamage();

        // Update active nova zones (continuous damage)
        if (typeof updateNovaZones === 'function') {
            updateNovaZones();
        }

        // Update medical healing zones
        for (let zi = medicalZones.length - 1; zi >= 0; zi--) {
            const zone = medicalZones[zi];
            zone.life--;
            if (zone.life <= 0) { medicalZones.splice(zi, 1); continue; }

            // Heal player if in range and same team
            if (tank.alive !== false && tank.hp > 0 && combatTeamsMatch(zone.team, tank.team)) {
                const dx = (tank.x + tank.w/2) - zone.x;
                const dy = (tank.y + tank.h/2) - zone.y;
                const dist = Math.hypot(dx, dy);
                if (dist <= zone.radius) {
                    tank.hp = Math.min(tank.hp + zone.healRate, tank.maxHp);
                }
            }

            // Heal allies in zone
            for (const a of allies) {
                if (!a.alive || a.hp <= 0) continue;
                if (!combatTeamsMatch(a.team, zone.team)) continue; // Don't heal enemies
                const dx = (a.x + a.w/2) - zone.x;
                const dy = (a.y + a.h/2) - zone.y;
                const dist = Math.hypot(dx, dy);
                if (dist <= zone.radius) {
                    a.hp = Math.min((a.hp || 300) + zone.healRate, (a.maxHp || 300));
                }
            }

            // Heal player drones in zone
            for (const d of playerDrones) {
                if (!d.alive) continue;
                if (!combatTeamsMatch(d.team, zone.team)) continue;
                const dx = (d.x + d.w/2) - zone.x;
                const dy = (d.y + d.h/2) - zone.y;
                const dist = Math.hypot(dx, dy);
                if (dist <= zone.radius) {
                    d.hp = Math.min(d.hp + zone.healRate, d.maxHp);
                }
            }
        }

        // Burn DoT tick: apply 10 HP/sec to burning enemies (pyro tank effect)
        for (let bi = enemies.length - 1; bi >= 0; bi--) {
            const be = enemies[bi];
            if (!be || !be.alive || !be.burning) continue;
            if (extinguishTidalBurn(be)) continue;
            if (be.isBoss) { be.burning = false; be.burnTimer = 0; continue; } // Boss immune to burn
            be.burnTimer = (be.burnTimer || 0) - 1;
            // Deal 10 HP/sec at 60fps = 10/60 per frame
            if (!(be.kamikazeUltActive && be.kamikazeInvincible)) be.hp -= (be.burnDps || 10) / 60;
            // Emit small orange particles
            if (Math.random() > 0.6) spawnParticle(be.x + Math.random() * be.w, be.y + Math.random() * be.h, '#ff6600', 0.5);
            if (be.burnTimer <= 0) { be.burning = false; be.burnTimer = 0; }
            if (be.hp <= 0) {
                be.alive = false;
                enemies.splice(bi, 1);
                spawnExplosion(be.x + be.w/2, be.y + be.h/2, 65, 'tank', be);
            }
        }

        // Burn DoT on player (from enemy pyro)
        if (tank.burning && !extinguishTidalBurn(tank)) {
            tank.burnTimer = (tank.burnTimer || 0) - 1;
            if (!tank.mirrorShieldActive) {
                if (!isPlayerDamageProtected()) tank.hp -= (tank.burnDps || 10) / 60;
                if (Math.random() > 0.6) spawnParticle(tank.x + Math.random() * tank.w, tank.y + Math.random() * tank.h, '#ff6600', 0.5);
            }
            if (tank.burnTimer <= 0) { tank.burning = false; tank.burnTimer = 0; }
        }

        // Burn DoT on wooden walls (2x damage per second vs tanks)
        for (let wi = objects.length - 1; wi >= 0; wi--) {
            const wo = objects[wi];
            if (!wo || wo.type !== 'woodenWall') continue;
            updateWoodenWallRot(wo);
            if (!objects.includes(wo)) continue;
            updateWoodenWallBurn(wo);
            if (wo.hp <= 0) {
                destroyWoodenWall(wo);
            }
        }

        // Universal death sweep: catch any tank that reached 0 HP without being removed
        if (gameState === 'playing') {
            // Enemy sweep
            for (let _di = enemies.length - 1; _di >= 0; _di--) {
                const _de = enemies[_di];
                if (!_de || _de.hp > 0 || _de.alive === false) continue;
                _de.alive = false;
                if (typeof spawnExplosion === 'function') spawnExplosion(_de.x + _de.w/2, _de.y + _de.h/2, 65, 'tank', _de);
                if (currentMode === 'war') {
                    _de.respawnTimer = _de.respawnTimer || 600;
                } else {
                    enemies.splice(_di, 1);
                }
            }
            // Ally sweep
            if (typeof allies !== 'undefined') {
                for (let _ai = allies.length - 1; _ai >= 0; _ai--) {
                    const _al = allies[_ai];
                    if (!_al || _al.hp > 0 || _al.alive === false) continue;
                    _al.alive = false;
                    if (typeof spawnExplosion === 'function') spawnExplosion(_al.x + _al.w/2, _al.y + _al.h/2, 65, 'tank', _al);
                    if (currentMode === 'war') {
                        _al.respawnTimer = _al.respawnTimer || 600;
                    } else {
                        allies.splice(_ai, 1);
                    }
                }
            }
            // Player tank sweep
            if (typeof tank !== 'undefined' && tank.hp <= 0 && tank.alive !== false) {
                tank.alive = false;
                if (typeof spawnExplosion === 'function') spawnExplosion(tank.x + tank.w/2, tank.y + tank.h/2, 70, 'tank', tank);
                if (currentMode !== 'war' && currentMode !== 'training') {
                    gameState = 'lose';
                    if (typeof loseModeTrophies === 'function') loseModeTrophies();
                    if (typeof syncResultOverlay === 'function') syncResultOverlay('lose');
                }
            }
        }

        // Update mines — check collisions and trigger explosions
        for (let mi = mines.length - 1; mi >= 0; mi--) {
            const mine = mines[mi];
            let triggered = false;

            for (const target of [tank, ...allies, ...enemies]) {
                if (!target || !target.alive || combatTeamsMatch(target.team, mine.team)) continue;
                const distance = Math.hypot(target.x + target.w / 2 - mine.x, target.y + target.h / 2 - mine.y);
                if (distance >= mine.radius + target.w / 2) continue;
                spawnExplosion(mine.x, mine.y, 55, 'blast');
                const protectedTarget = target === tank ? isPlayerDamageProtected() : target.kamikazeUltActive && target.kamikazeInvincible;
                const damage = mine.team === 0 ? applyPlayerDamage(mine.damage) : mine.damage;
                if (!protectedTarget) { target.hp -= damage; }
                if (target !== tank && target.hp <= 0) target.alive = false;
                for (let p = 0; p < 20; p++) spawnParticle(mine.x + (Math.random() - 0.5) * 80, mine.y + (Math.random() - 0.5) * 80, '#ff6600', 0.9);
                triggered = true;
                break;
            }

            if (!triggered) {
                forEachHostileDrone(mine.team, drone => {
                    if (triggered) return;
                    const dx = drone.x + drone.w / 2 - mine.x;
                    const dy = drone.y + drone.h / 2 - mine.y;
                    if (Math.hypot(dx, dy) >= mine.radius + drone.w / 2) return;
                    spawnExplosion(mine.x, mine.y, 55, 'blast');
                    for (let p = 0; p < 20; p++) spawnParticle(mine.x + (Math.random() - 0.5) * 80, mine.y + (Math.random() - 0.5) * 80, '#ff6600', 0.9);
                    triggered = true;
                });
            }

            if (!triggered) {
                for (const obj of objects) {
                    if (obj.type !== 'box' && obj.type !== 'woodenWall') continue;
                    if (!circleIntersectsRect(mine.x, mine.y, mine.radius, obj)) continue;
                    spawnExplosion(mine.x, mine.y, 55, 'blast');
                    triggered = true;
                    break;
                }
            }

            if (triggered) {
                const damage = mine.owner === 'player' ? applyPlayerDamage(mine.damage) : mine.damage;
                damageDronesInRadius(mine.x, mine.y, 55, damage, mine.team);
                damageTerrainInRadius(mine.x, mine.y, 55, damage);
                mines.splice(mi, 1);
            }
        }

        // Update combat drones (robot tank ultimate)
        if (playerDrones.length > 0) {
            for (let di = playerDrones.length - 1; di >= 0; di--) {
                const d = playerDrones[di];
                if (d.romanSummon) continue;
                if (!d.alive) { playerDrones.splice(di, 1); continue; }
                // Countdown lifespan
                d.life--;
                if (d.life <= 0) { playerDrones.splice(di, 1); continue; }
                // Find nearest enemy
                let nearestEnemy = null;
                let nearestDist = Infinity;
                for (const e of [...enemies, ...allies]) {
                    if (!e.alive || !isCombatTargetHostile(d, e) || !canCombatUnitLocate(d, e)) continue;
                    const dist = Math.hypot((e.x + e.w/2) - (d.x + d.w/2), (e.y + e.h/2) - (d.y + d.h/2));
                    if (dist < nearestDist) { nearestDist = dist; nearestEnemy = e; }
                }
                if (nearestEnemy) {
                    const dx = (nearestEnemy.x + nearestEnemy.w/2) - (d.x + d.w/2);
                    const dy = (nearestEnemy.y + nearestEnemy.h/2) - (d.y + d.h/2);
                    const dist = Math.hypot(dx, dy);
                    // Aim turret toward enemy
                    d.turretAngle = Math.atan2(dy, dx);
                    // Move toward enemy with wall avoidance
                    if (dist > 60) {
                        const stepX = (dx / dist) * d.speed;
                        const stepY = (dy / dist) * d.speed;
                        const newX = d.x + stepX;
                        const newY = d.y + stepY;
                        const dRect = { x: newX, y: newY, w: d.w, h: d.h };
                        let blocked = false;
                        for (const o of objects) {
                            if ((o.type === 'wall' || o.type === 'woodenWall' || o.type === 'box' || o.type === 'barrel') && checkRectCollision(dRect, o)) {
                                blocked = true; break;
                            }
                        }
                        if (!blocked) {
                            d.x = newX; d.y = newY;
                        } else {
                            // Try sliding along each axis independently
                            const rxRect = { x: d.x + stepX, y: d.y, w: d.w, h: d.h };
                            const ryRect = { x: d.x, y: d.y + stepY, w: d.w, h: d.h };
                            let slideX = true, slideY = true;
                            for (const o of objects) {
                                if (o.type !== 'wall' && o.type !== 'woodenWall' && o.type !== 'box' && o.type !== 'barrel') continue;
                                if (checkRectCollision(rxRect, o)) slideX = false;
                                if (checkRectCollision(ryRect, o)) slideY = false;
                            }
                            if (slideX) d.x += stepX;
                            else if (slideY) d.y += stepY;
                            else {
                                // Fully blocked: wander to get unstuck
                                d.wanderAngle = (d.wanderAngle || 0) + 0.18;
                                const wx = Math.cos(d.wanderAngle) * d.speed;
                                const wy = Math.sin(d.wanderAngle) * d.speed;
                                const wrRect = { x: d.x + wx, y: d.y + wy, w: d.w, h: d.h };
                                let wBlocked = false;
                                for (const o of objects) {
                                    if ((o.type === 'wall' || o.type === 'woodenWall' || o.type === 'box' || o.type === 'barrel') && checkRectCollision(wrRect, o)) {
                                        wBlocked = true; break;
                                    }
                                }
                                if (!wBlocked) { d.x += wx; d.y += wy; }
                            }
                        }
                    }
                    // Clamp to world bounds
                    d.x = Math.max(0, Math.min(worldWidth - d.w, d.x));
                    d.y = Math.max(0, Math.min(worldHeight - d.h, d.y));
                    // Fire at enemy when in range
                    if (d.fireCooldown <= 0 && nearestDist < 320) {
                        const angle = d.turretAngle;
                        bullets.push({
                            x: d.x + d.w/2 + Math.cos(angle) * 14,
                            y: d.y + d.h/2 + Math.sin(angle) * 14,
                            vx: Math.cos(angle) * 7,
                            vy: Math.sin(angle) * 7,
                            w: 6, h: 6,
                            damage: 25,
                            type: 'droneBullet',
                            team: 0,
                            owner: 'drone',
                            life: 90
                        });
                        d.fireCooldown = 55;
                    }
                }
                if (d.fireCooldown > 0) d.fireCooldown--;
            }
        }

        // Update enemy combat drones
        if (enemyDrones.length > 0) {
            for (let di = enemyDrones.length - 1; di >= 0; di--) {
                const d = enemyDrones[di];
                if (d.romanSummon) continue;
                if (!d.alive) { enemyDrones.splice(di, 1); continue; }
                // Countdown lifespan
                d.life--;
                if (d.life <= 0) { enemyDrones.splice(di, 1); continue; }
                // Find nearest target (player or allies)
                let nearestTarget = null;
                let nearestDist = Infinity;
                const potentialTargets = [tank, ...allies, ...enemies];
                for (const t of potentialTargets) {
                    if (!t || !t.alive || !isCombatTargetHostile(d, t) || !canCombatUnitLocate(d, t)) continue;
                    const dist = Math.hypot((t.x + t.w/2) - (d.x + d.w/2), (t.y + t.h/2) - (d.y + d.h/2));
                    if (dist < nearestDist) { nearestDist = dist; nearestTarget = t; }
                }
                if (nearestTarget) {
                    const dx = (nearestTarget.x + nearestTarget.w/2) - (d.x + d.w/2);
                    const dy = (nearestTarget.y + nearestTarget.h/2) - (d.y + d.h/2);
                    const dist = Math.hypot(dx, dy);
                    // Aim turret toward target
                    d.turretAngle = Math.atan2(dy, dx);
                    // Move toward target with wall avoidance
                    if (dist > 60) {
                        const stepX = (dx / dist) * d.speed;
                        const stepY = (dy / dist) * d.speed;
                        const newX = d.x + stepX;
                        const newY = d.y + stepY;
                        const dRect = { x: newX, y: newY, w: d.w, h: d.h };
                        let blocked = false;
                        for (const o of objects) {
                            if ((o.type === 'wall' || o.type === 'woodenWall' || o.type === 'box' || o.type === 'barrel') && checkRectCollision(dRect, o)) {
                                blocked = true; break;
                            }
                        }
                        if (!blocked) {
                            d.x = newX; d.y = newY;
                        } else {
                            // Try sliding along each axis independently
                            const rxRect = { x: d.x + stepX, y: d.y, w: d.w, h: d.h };
                            const ryRect = { x: d.x, y: d.y + stepY, w: d.w, h: d.h };
                            let slideX = true, slideY = true;
                            for (const o of objects) {
                                if (o.type !== 'wall' && o.type !== 'woodenWall' && o.type !== 'box' && o.type !== 'barrel') continue;
                                if (checkRectCollision(rxRect, o)) slideX = false;
                                if (checkRectCollision(ryRect, o)) slideY = false;
                            }
                            if (slideX) d.x += stepX;
                            else if (slideY) d.y += stepY;
                            else {
                                // Fully blocked: wander to get unstuck
                                d.wanderAngle = (d.wanderAngle || 0) + 0.18;
                                const wx = Math.cos(d.wanderAngle) * d.speed;
                                const wy = Math.sin(d.wanderAngle) * d.speed;
                                const wrRect = { x: d.x + wx, y: d.y + wy, w: d.w, h: d.h };
                                let wBlocked = false;
                                for (const o of objects) {
                                    if ((o.type === 'wall' || o.type === 'woodenWall' || o.type === 'box' || o.type === 'barrel') && checkRectCollision(wrRect, o)) {
                                        wBlocked = true; break;
                                    }
                                }
                                if (!wBlocked) { d.x += wx; d.y += wy; }
                            }
                        }
                    }
                    // Clamp to world bounds
                    d.x = Math.max(0, Math.min(worldWidth - d.w, d.x));
                    d.y = Math.max(0, Math.min(worldHeight - d.h, d.y));
                    // Fire at target when in range
                    if (d.fireCooldown <= 0 && nearestDist < 320) {
                        const angle = d.turretAngle;
                        bullets.push({
                            x: d.x + d.w/2 + Math.cos(angle) * 14,
                            y: d.y + d.h/2 + Math.sin(angle) * 14,
                            vx: Math.cos(angle) * 7,
                            vy: Math.sin(angle) * 7,
                            w: 6, h: 6,
                            damage: 25,
                            type: 'droneBullet',
                            team: d.team, sourceUnit: d.commander || d,
                            owner: 'drone',
                            life: 90
                        });
                        d.fireCooldown = 55;
                    }
                }
                if (d.fireCooldown > 0) d.fireCooldown--;
            }
        }

        if (keys['ArrowRight']) tank.turretAngle += 0.06;

    // Time Travel Record (for Time Rewind ability)
    if (tankType === 'time') {
        if (!tank.history) tank.history = [];
        // Save current state every frame (at 60fps, 300 frames = 5 seconds)
        tank.history.push({
            x: tank.x,
            y: tank.y,
            turretAngle: tank.turretAngle,
            baseAngle: tank.baseAngle,
            hp: tank.hp
        });
        // Limit history to 5 seconds
        if (tank.history.length > 300) {
            tank.history.shift();
        }
    }

    // Перезарядка игрока
    if (tank.fireCooldown > 0) {
        const fireCooldownStep = (typeof getEntityFireCooldownStep === 'function') ? getEntityFireCooldownStep(tank) : 1;
        tank.fireCooldown = Math.max(0, tank.fireCooldown - fireCooldownStep);
    }

    // Logic for Machinegun Overheating
    if (tankType === 'machinegun') {
        tank.heat = tank.heat || 0;
        const HEAT_MAX = MACHINEGUN_MAX_HEAT;
        const COOL_RATE = MACHINEGUN_COOL_RATE;
        const playerDisarmed = tank.paralyzed || (tank.sandNoShootTimer || 0) > 0;
        
        if (tank.overheated) {
            // Overheated: Cool down, cannot shoot
            tank.heat -= COOL_RATE;
            if (tank.heat <= 0) {
                tank.heat = 0;
                tank.overheated = false;
            }
            // Add smoke effect when overheated
             if (Math.random() > 0.5) spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#555', 0.5);
           } else {
               if (keys['Space'] && !playerDisarmed) {
                // Shooting heats up
                tank.heat++;
                if (tank.heat >= HEAT_MAX) {
                    tank.heat = HEAT_MAX;
                    tank.overheated = true;
                    // Steam effect
                    for(let i=0; i<10; i++) spawnParticle(tank.x + tank.w/2, tank.y + tank.h/2, '#fff', 1);
                }
             } else {
                 // Not shooting cools down
                 if (tank.heat > 0) tank.heat = Math.max(0, tank.heat - COOL_RATE);
             }
        }
    } else {
        tank.heat = 0;
        tank.overheated = false;
    }

        // Myasnoy eye form: damage follows the visible sweeping beam.
        if (tankType === 'myasnoy' && tank.myasnoyUltActive && keys['Space'] && tank.fireCooldown <= 0 && !tank.paralyzed) {
            tank.fireCooldown = 30;
            tank.myasnoyAttackTimer = MYASNOY_EYE_ATTACK_DURATION;
            tank.myasnoyAttackAngle = tank.turretAngle;
            tank.myasnoyAttackHitTargets = new Set();
        }
        if (tankType === 'myasnoy' && tank.myasnoyUltActive) updateMyasnoyEyeAttackSweep(tank);

        // mechRocket: fire single rocket on Space (costs 20 energy)
        if (tankType === 'mechRocket' && keys['Space'] && tank.fireCooldown <= 0 && (tank.mechEnergy || 0) >= 20 && !tank.paralyzed) {
            tank.mechEnergy -= 20;
            const _dMult = getPlayerDmgMult();
            const _ang = tank.turretAngle;
            bullets.push({
                x: tank.x + tank.w/2 + Math.cos(_ang) * 26,
                y: tank.y + tank.h/2 + Math.sin(_ang) * 26,
                w: 12, h: 12,
                vx: Math.cos(_ang) * 5.5,
                vy: Math.sin(_ang) * 5.5,
                life: 110,
                owner: 'player', team: 0,
                type: 'mechRocketBullet',
                damage: Math.round(150 * _dMult),
                explodeRadius: 50
            });
            tank.fireCooldown = 50;
        }
        // mechRocket ultimate (E): 4 rockets in 4 directions, 80 energy, 10s cooldown, unlimited uses
        if (tankType === 'mechRocket' && keys['KeyE']) {
            launchMechRocketUltimate(tank, 'player');
            keys['KeyE'] = false;
        }
        // mechDiy: activate burst on Space press (costs 20 energy, queues 3 shots)
        if (tankType === 'mechDiy' && keys['Space'] && !tank.paralyzed && !(tank.mechBurstShots || 0) && (tank.mechEnergy || 0) >= 20 && !tank.isAutopilotActive && !tank.isUltimateActive && !(tank.mechBurstCooldown || 0)) {
            tank.mechEnergy -= 20;
            tank.mechBurstShots = 3;
            tank.mechBurstDelay = 0;
            tank.mechBurstCannon = 0;
            tank.mechBurstCooldown = 60;
        }
        // mechShield: fire single dense shot on Space (costs 20 energy)
        if (tankType === 'mechShield' && keys['Space'] && tank.fireCooldown <= 0 && (tank.mechEnergy || 0) >= 20 && !tank.paralyzed) {
            tank.mechEnergy -= 20;
            const _dMult = getPlayerDmgMult();
            const _ang = tank.turretAngle;
            bullets.push({
                x: tank.x + tank.w/2 + Math.cos(_ang) * 26,
                y: tank.y + tank.h/2 + Math.sin(_ang) * 26,
                w: 14, h: 14,
                vx: Math.cos(_ang) * 5.5,
                vy: Math.sin(_ang) * 5.5,
                life: 110,
                owner: 'player', team: 0,
                type: 'mechShield',
                damage: Math.round(120 * _dMult)
            });
            tank.fireCooldown = 45;
        }
        // Decrease burst cooldown
        if ((tank.mechBurstCooldown || 0) > 0) {
            tank.mechBurstCooldown--;
        }
        // mechDiy: fire queued burst shots (one per trigger, 25 frames apart for visible delay)
        if (tankType === 'mechDiy' && !tank.paralyzed && (tank.mechBurstShots || 0) > 0) {
            if ((tank.mechBurstDelay || 0) <= 0) {
                const _bc = (tank.mechBurstCannon || 0) % 2;
                const _pX = Math.cos(tank.turretAngle + Math.PI / 2);
                const _pY = Math.sin(tank.turretAngle + Math.PI / 2);
                const _off = (_bc === 0 ? 1 : -1) * 5;
                const _bx = tank.x + tank.w/2 + Math.cos(tank.turretAngle) * 22 + _pX * _off;
                const _by = tank.y + tank.h/2 + Math.sin(tank.turretAngle) * 22 + _pY * _off;
                const _dMult = getPlayerDmgMult();
                bullets.push({
                    x: _bx, y: _by,
                    w: 10, h: 10,
                    vx: Math.cos(tank.turretAngle) * 10.0,
                    vy: Math.sin(tank.turretAngle) * 10.0,
                    life: 80,
                    owner: 'player', team: 0,
                    type: 'mechDiy',
                    damage: Math.round(40 * _dMult)
                });
                tank.mechBurstShots--;
                tank.mechBurstCannon = (_bc + 1) % 2;
                tank.mechBurstDelay = 25;
            } else {
                tank.mechBurstDelay--;
            }
        }

        if (tankType === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
            const wantsBurovoyAttack = keys['Space'] && !tank.overheated && !tank.isAutopilotActive && !tank.isUltimateActive && !tank.paralyzed && (tank.sandNoShootTimer || 0) <= 0 && !tank.burovoyBurrowActive;
            updateBurovoyDrillAttack(tank, wantsBurovoyAttack, { damagePerSecond: 40 });
        }

        // Стрельба (только если перезарядка закончилась, нет перегрева и не активен автопилот/ульт)
        if (keys['Space'] && !tank.paralyzed && tank.fireCooldown <= 0 && !tank.overheated && !tank.isAutopilotActive && !tank.isUltimateActive && (tank.sandNoShootTimer || 0) <= 0 && tankType !== 'mechDiy' && tankType !== 'mechShield' && tankType !== 'mechRocket' && tankType !== 'burovoy' && !(tankType === 'myasnoy' && tank.myasnoyUltActive)) {
            const _prevBLen = bullets.length, _prevFLen = flames.length;
            shoot();
            // Apply player damage upgrade multiplier to newly created bullets/flames (except plasma which needs special handling)
            const _dMult = getPlayerDmgMult();
            if (_dMult > 1) {
                for (let _i = _prevBLen; _i < bullets.length; _i++) {
                    const _b = bullets[_i];
                    // Apply multiplier to all bullet types including plasma
                    if (_b.type === 'myasnoyBio') {
                        _b.damage = (_b.damage != null ? _b.damage : 2) * _dMult;
                    } else {
                        _b.damage = Math.round((_b.damage != null ? _b.damage : 100) * _dMult);
                    }
                }
                for (let _i = _prevFLen; _i < flames.length; _i++) {
                    const _f = flames[_i];
                    // Keep fractional flame damage when upgrades are applied.
                    _f.damage = (_f.damage != null ? _f.damage : 1) * _dMult;
                }
            }
        }
    }
// --- APPEND_POINT_UPDATE_AI ---
    // Autopilot evasion for electric tank
    if (tank.isAutopilotActive) {
        updateAutopilotEvasion();
    }
    if (currentMode === 'bossfight') {
        _measureGamePhase('enemyAI', updateBossFight);
    } else {
        _measureGamePhase('enemyAI', updateEnemyAI);
    }
// --- APPEND_POINT_UPDATE_AI_ALLIES ---
    _measureGamePhase('allyAI', updateAllyAI);
// --- APPEND_POINT_UPDATE_REST ---
    updateSpecialProjectiles();
    if (gameState !== 'playing') return;
    updateRomanLegion();
    _measureGamePhase('physics', updatePhysics);
    GameTerrain.updateMovement(tank, enemies, allies, tankType);
}

let _lastDisplayedResources = null;
function updateCoinDisplay() {
    const resources = `${coins}|${tokens}|${gems}|${trophies}|${parts}`;
    if (resources === _lastDisplayedResources) return;
    _lastDisplayedResources = resources;
    // Optimization: Cache DOM elements
    _ensureDOMCache();
    
    // Game HUD
    if (_domCache.coinDisplay) _domCache.coinDisplay.textContent = coins;
    if (_domCache.gemDisplay) _domCache.gemDisplay.textContent = gems;
    if (_domCache.trophyDisplay) _domCache.trophyDisplay.textContent = trophies;
    if (_domCache.partDisplay) _domCache.partDisplay.textContent = parts;

    // Menu Displays (using cached elements)
    _domCache.currencyCoins.forEach(el => el.textContent = coins);
    _domCache.currencyTokens.forEach(el => el.textContent = tokens);
    _domCache.currencyGems.forEach(el => el.textContent = gems);
    _domCache.currencyTrophies.forEach(el => el.textContent = trophies);
    _domCache.currencyParts.forEach(el => el.textContent = parts);

    // Update trophy progress bar if present (progress toward next milestone)
    const trophyBarFill = _domCache.trophyBarFill;
    if (trophyBarFill) {
        let prev = 0;
        const visibleRewards = trophyRoadRewards.filter(isTrophyRewardVisible);
        let next = Math.max(100, ...visibleRewards.map(reward => reward.trophies));
        for (const reward of [...visibleRewards].sort((a, b) => a.trophies - b.trophies)) {
            const tReq = reward.trophies;
            if (trophies >= tReq) prev = tReq;
            else { next = tReq; break; }
        }
        const pct = (next === prev) ? 100 : Math.max(0, Math.min(100, Math.floor((trophies - prev) / (next - prev) * 100)));
        trophyBarFill.style.width = pct + '%';
    }

    // Check for new available trophy rewards
    checkTrophyRewards();

    saveProgress();

    // Trigger negative resource check 2 seconds after detection
    scheduleNegativeResourceCheck();
}

// Track whether a negative-resource warning is already scheduled
let _negResCheckScheduled = false;

function scheduleNegativeResourceCheck() {
    if (_negResCheckScheduled) return;
    if (coins < 0 || gems < 0 || parts < 0) {
        _negResCheckScheduled = true;
        setTimeout(() => {
            _negResCheckScheduled = false;
            // Re-confirm still negative
            if (coins < 0 || gems < 0 || parts < 0) {
                showNegativeResourcePunishment();
            }
        }, 2000);
    }
}

function showNegativeResourcePunishment() {
    // Build modal using game's standard modal classes
    const overlay = document.createElement('div');
    overlay.id = 'negResOverlay';
    overlay.className = 'modal-overlay';
    overlay.style.cssText = 'display:flex; z-index:99999;';

    overlay.innerHTML = `
        <div class="modal-box" style="background:#0d0000;border:2px solid #e74c3c;max-width:min(32rem,95vw);text-align:center;">
            <div style="font-size:2.5rem;margin-bottom:1rem;">⛔</div>
            <h2 class="modal-title" style="color:#e74c3c;font-size:1.3rem;letter-spacing:0.1rem;">
                Нарушение целостности аккаунта
            </h2>
            <p style="color:#ddd;font-size:0.9rem;line-height:1.7;margin:0 0 0.75rem 0;">
                На вашем аккаунте обнаружены
                <strong style="color:#e74c3c;">отрицательные ресурсы</strong>.
                Приобретение контента за отрицательный баланс является нарушением правил игры.
            </p>
            <p style="color:#aaa;font-size:0.82rem;line-height:1.6;margin:0 0 1.5rem 0;
                border:1px solid rgba(231,76,60,0.25);border-radius:0.5rem;
                padding:0.75rem 1rem;background:rgba(231,76,60,0.07);">
                В целях восстановления баланса ваш аккаунт будет полностью очищен.
                Все танки, ресурсы и улучшения будут сброшены до начальных значений.
            </p>
            <button id="negResDismiss" class="btn btn-primary" style="width:100%;">
                Закрыть
            </button>
        </div>
    `;

    document.body.appendChild(overlay);

    overlay.querySelector('#negResDismiss').addEventListener('click', () => {
        // Full account wipe
        coins = 0;
        gems = 0;
        parts = 0;
        trophies = 0;
        unlockedTanks = ['normal'];
        tankUpgrades = {};
        claimedRewards = [];

        localStorage.setItem('tankCoins', 0);
        localStorage.setItem('tankGems', 0);
        localStorage.setItem('tankParts', 0);
        localStorage.setItem('tankTrophies', 0);
        localStorage.setItem('tankClaimedRewards', JSON.stringify([]));
        localStorage.setItem('tankUnlockedTanks', JSON.stringify(['normal']));
        saveTankUpgrades();
        saveProgress();

        // Switch to normal tank
        tankType = 'normal';
        localStorage.setItem('tankSelected', 'normal');
        if (typeof window.setSelectedTank === 'function') window.setSelectedTank('normal');

        updateCoinDisplay();

        overlay.remove();
    });
}

// Update shop button styles based on player gems and tank affordability
function updateShopButtonStyles() {
    const tankButtonMap = {
        'fire': 'selectFireTank',
        'waterjet': 'selectWaterjetTank',
        'medical': 'selectMedicalTank',
        'mine': 'selectMineTank',
        'buratino': 'selectBuratinoTank',
        'musical': 'selectMusicalTank',
        'toxic': 'selectToxicTank',
        'mirror': 'selectMirrorTank',
        'egyptian': 'selectEgyptianTank',
        'robot': 'selectRobotTank',
        'illuminat': 'selectIlluminatTank',
        'plasma': 'selectPlasmaTank',
        'electric': 'selectElectricTank',
        'burovoy': 'selectBurovoyTank',
        'roman': 'selectRomanTank',
        'kvant': 'selectKvantTank',
        'pyro': 'selectPyroTank',
        'air': 'selectAirTank',
        'spartan': 'selectSpartanTank',
        'mechDiy': 'selectMechDiy',
        'mechShield': 'selectMechShield',
        'mechRocket': 'selectMechRocket'
    };
    
    const tankRarityMap = {
        'fire': 'super', 'waterjet': 'super', 'mine': 'super', 'spartan': 'super',
        'buratino': 'epic', 'musical': 'epic', 'medical': 'epic',
        'toxic': 'legendary', 'mirror': 'legendary', 'egyptian': 'legendary', 'robot': 'legendary',
        'illuminat': 'mythic', 'plasma': 'mythic', 'electric': 'mythic', 'burovoy': 'mythic',
        'roman': 'chromatic',
        'kvant': 'chromatic',
        'pyro': 'rare',
        'air': 'rare',
        'mechDiy': 'rare',
        'mechShield': 'super',
        'mechRocket': 'epic'
    };
    
    Object.keys(tankButtonMap).forEach(tankType => {
        const btnId = tankButtonMap[tankType];
        const btn = document.getElementById(btnId);
        if (!btn) return;
        
        const price = tankGemPrices[tankType] || window.mechGemPrices?.[tankType];
        const isUnlocked = unlockedTanks && unlockedTanks.includes(tankType);
        
        // If unlocked, keep normal appearance (no dynamic changes needed)
        if (isUnlocked) return;
        
        // If not unlocked, update class based on affordability
        const rarity = tankRarityMap[tankType];
        const canAfford = (typeof gems !== 'undefined' && gems >= price);
        
        if (canAfford) {
            // Add rarity class when affordable, remove btn-* classes
            btn.classList.remove('btn-shop', 'btn-gold', 'btn-blood', 'btn-mythic', 'btn-char', 'btn-mode', 'btn-rare');
            btn.classList.add('rarity-' + rarity);
        } else {
            // Remove rarity class when not affordable, use default style
            btn.classList.remove('rarity-rare', 'rarity-super', 'rarity-epic', 'rarity-legendary', 'rarity-mythic');
            // Restore original btn-* class for unaffordable tanks
            btn.classList.add('btn-char'); // Medical and epics use btn-char
            if (rarity === 'super') {
                btn.classList.remove('btn-char');
                btn.classList.add('btn-rare');
            } else if (rarity === 'legendary') {
                btn.classList.remove('btn-char');
                btn.classList.add('btn-gold');
            } else if (rarity === 'mythic') {
                btn.classList.remove('btn-char');
                btn.classList.add('btn-mythic');
            }
        }
    });
}

// Check and auto-unlock trophy rewards
function checkTrophyRewards() {
    trophyRoadRewards.forEach((reward, index) => {
        if (trophies >= reward.trophies && !claimedRewards.includes(index)) {
            // Reward is available but not claimed
            reward.claimed = false;
        }
    });
}

// Generate trophy road UI
function generateTrophyRoad() {
    const container = document.getElementById('trophyRoadContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    const league = getTrophyLeague(trophies);
    const roadModal = document.getElementById('trophyRoadModal');
    if (roadModal) roadModal.style.setProperty('--league-color', league.color);
    const visibleLeagues = getVisibleTrophyLeagues();
    const visibleRewards = trophyRoadRewards.map((reward, index) => ({ reward, index }))
        .filter(({ reward }) => isTrophyRewardVisible(reward))
        .sort((a, b) => a.reward.trophies - b.reward.trophies);
    const nextLeague = visibleLeagues.find(item => item.base > league.base);
    const target = nextLeague ? nextLeague.base : visibleRewards[visibleRewards.length - 1].reward.trophies;
    const progress = Math.min(100, (trophies - league.base) / (target - league.base) * 100);
    const header = document.createElement('div');
    header.className = 'trophy-league-summary';
    header.style.setProperty('--league-color', league.color);
    header.innerHTML = `<div class="league-emblem">★</div><div class="league-caption">ВАША ЛИГА</div><strong>${league.name}</strong><div>${trophies} / ${target} трофеев</div><div class="league-progress"><span style="width:${progress}%"></span></div><small>${nextLeague ? 'Следующая лига: ' + nextLeague.name : 'Цель Трофейной дороги: ' + target + ' трофеев'}</small>`;
    container.appendChild(header);
    const leagueArt = window.leagueInsignia;
    if (leagueArt) header.querySelector('.league-emblem').innerHTML = leagueArt(league, league.id);

    let currentStage = '';
    visibleRewards.forEach(({ reward, index }) => {
        const stage = getTrophyLeague(reward.trophies);
        if (stage.name !== currentStage) {
            currentStage = stage.name;
            const stageDiv = document.createElement('div');
            stageDiv.className = 'trophy-stage trophy-league-stage';
            stageDiv.style.setProperty('--league-color', stage.color);
            stageDiv.textContent = stage.name;
            if (leagueArt) stageDiv.innerHTML = leagueArt(stage, stage.id) + '<span>' + stage.name + '</span>';
            container.appendChild(stageDiv);
        }
        const itemDiv = document.createElement('div');
        itemDiv.className = 'trophy-item';
        // attach current stage class so we can style buttons according to stage color
        itemDiv.style.setProperty('--league-color', stage.color);
        
        const isStart = reward.type === 'start';
        const isClaimed = claimedRewards.includes(index);
        const isAvailable = !isStart && trophies >= reward.trophies && !isClaimed;
        
        if (isClaimed) {
            itemDiv.classList.add('claimed');
        } else if (isAvailable) {
            itemDiv.classList.add('available');
        }
        
        itemDiv.innerHTML = `
            <div class="trophy-milestone">${reward.trophies} <span class="currency-icon currency-icon--trophy" role="img" aria-label="трофеев"></span></div>
            <div class="trophy-reward">${reward.reward}</div>
            ${isStart ? '' : `<button class="trophy-claim" ${!isAvailable || isClaimed ? 'disabled' : ''}
                onclick="claimTrophyReward(${index})">
                ${isClaimed ? 'Получено' : isAvailable ? 'Получить' : 'Заблокировано'}
            </button>`}
        `;
        
        container.appendChild(itemDiv);
    });
}

function showTrophyRoadReward(reward, label, art, onComplete, hint) {
    const item = { title: 'НАГРАДА ДОРОГИ', label, art, hint, leagueColor: getTrophyLeague(reward.trophies).color };
    if (window.showProgressionRewards) window.showProgressionRewards([item], onComplete);
    else { showNotification(label, item.leagueColor); if (onComplete) onComplete(); }
}

// Claim trophy reward
function claimTrophyReward(index) {
    const reward = trophyRoadRewards[index];
    if (!reward || reward.type === 'start' || reward.retired || claimedRewards.includes(index) || trophies < reward.trophies) return;
    
    claimedRewards.push(index);
    
    // Process reward
    switch (reward.type) {
        case 'league':
            if (window.claimLeagueCosmetics) window.claimLeagueCosmetics(reward.leagueId);
            break;
        case 'coins':
            coins += reward.amount;
            showTrophyRoadReward(reward, `+${reward.amount} монет`, window.rewardPileMarkup?.('coin', reward.amount));
            break;
        case 'gems':
            gems += reward.amount;
            showTrophyRoadReward(reward, `+${reward.amount} гемов`, window.rewardPileMarkup?.('gem', reward.amount));
            break;
        case 'tokens':
            tokens += reward.amount;
            showTrophyRoadReward(reward, `+${reward.amount} жетонов`, window.rewardPileMarkup?.('token', reward.amount));
            break;
        case 'avatar':
            if (_isAvatarUnlocked(reward.avatar)) {
                gems += 50;
                showTrophyRoadReward(reward, 'Иконка уже открыта · 50 гемов', window.rewardPileMarkup?.('gem', 50));
            } else {
                _unlockAvatar(reward.avatar);
                showTrophyRoadReward(reward, reward.reward, profileAvatarMarkup(reward.avatar, 190));
            }
            break;
        case 'bundle':
            if (reward.coins) { coins += reward.coins; showNotification(`+${reward.coins} монет!`, '#f1c40f'); }
            if (reward.gems) { gems += reward.gems; showNotification(`+${reward.gems} гемов!`, '#2ecc71'); }
            break;
        case 'container':
        case 'containers':
            {
                const types = { mini: 'mini', normal: 'bronze', super: 'legendary', omega: 'omega', alpha: 'alpha', glitch: 'glitch', mythic: 'mythic', mechParts: 'mechParts' };
                const type = types[reward.level];
                if (type) {
                    showFreeContainerFlow(type, reward.amount || 1, false, getTrophyLeague(reward.trophies).color);
                }
            }
            break;
        case 'choice':
            // Defer claiming until choice is made. We must remove it from claimedRewards temporarily.
            claimedRewards.pop(); 
            openChoiceModal(reward, index);
            return; // Exit function so we don't save progress yet
        case 'tank':
            if (unlockedTanks.includes(reward.tank)) {
                // Already has tank, give gems as compensation
                gems += reward.compensation;
                showTrophyRoadReward(reward, `Танк уже открыт · ${reward.compensation} гемов`, window.rewardPileMarkup?.('gem', reward.compensation));
            } else {
                unlockedTanks.push(reward.tank);
                // Show tank reward modal like in shop
                const tankName = (window.tankDescriptions && window.tankDescriptions[reward.tank]) ? window.tankDescriptions[reward.tank].name : reward.tank;
                showReward('tank', 1, `Новый танк разблокирован!`, reward.tank, { leagueColor: getTrophyLeague(reward.trophies).color });
                showNotification(`Разблокирован ${tankName}!`, '#e74c3c');
            }
            break;
        case 'chromatic':
            // Grant chromatic variant based on player's 1000-choice
            try {
                const chosenKey = localStorage.getItem('trophyChoice_1000');
                if (!chosenKey) {
                    gems += 150;
                    showNotification('Нет выбранного танка на 1000 трофеев. +150 гемов вместо хроматического танка.', '#2ecc71');
                } else {
                    const tankName = (window.tankDescriptions && window.tankDescriptions[chosenKey]) ? window.tankDescriptions[chosenKey].name : chosenKey;
                    const chromKey = 'tankChromatic_' + chosenKey;
                    if (localStorage.getItem(chromKey)) {
                        gems += 200;
                        showNotification('У вас уже есть хроматическая версия! +200 гемов.', '#f1c40f');
                    } else {
                        localStorage.setItem(chromKey, 'true');
                        if (!unlockedTanks.includes(chosenKey)) unlockedTanks.push(chosenKey);
                        showNotification(`Разблокирована хроматическая версия ${tankName}!`, '#9b59b6');
                        saveProgress();
                    }
                }
            } catch (e) {
                console.error('Chromatic reward error', e);
            }
            break;
        default:
            console.warn('Unknown trophy reward type:', reward.type);
    }
    
    // Persist changes and refresh UI
    saveProgress();
    
    updateCoinDisplay();
    generateTrophyRoad(); // Refresh the display
}

// Simple notification system
function showNotification(text, color = '#ffffff') {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        top: 50px;
        right: 20px;
        background: rgba(0,0,0,0.9);
        color: ${color};
        padding: 15px 20px;
        border-radius: 8px;
        font-weight: bold;
        z-index: 9999;
        box-shadow: 0 4px 15px rgba(0,0,0,0.5);
        animation: slideIn 0.3s ease;
    `;
    notification.textContent = text;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}


// ─ Optimization: Cache DOM elements to avoid repeated queries
const _domCache = {
    coinDisplay: null,
    gemDisplay: null,
    trophyDisplay: null,
    partDisplay: null,
    trophyBarFill: null,
    currencyCoins: [],
    currencyTokens: [],
    currencyGems: [],
    currencyTrophies: [],
    currencyParts: []
};
function _ensureDOMCache() {
    _domCache.coinDisplay = _domCache.coinDisplay || document.getElementById('coinDisplay');
    _domCache.gemDisplay = _domCache.gemDisplay || document.getElementById('gemDisplay');
    _domCache.trophyDisplay = _domCache.trophyDisplay || document.getElementById('trophyDisplay');
    _domCache.partDisplay = _domCache.partDisplay || document.getElementById('partDisplay');
    _domCache.trophyBarFill = _domCache.trophyBarFill || document.getElementById('trophyBarFill');
    if (_domCache.currencyCoins.length === 0) {
        _domCache.currencyCoins = Array.from(document.querySelectorAll('.currency-coin'));
        _domCache.currencyTokens = Array.from(document.querySelectorAll('.currency-token'));
        _domCache.currencyGems = Array.from(document.querySelectorAll('.currency-gem'));
        _domCache.currencyTrophies = Array.from(document.querySelectorAll('.currency-trophy'));
        _domCache.currencyParts = Array.from(document.querySelectorAll('.currency-part'));
    }
}

// Optimization: Limit max particles to prevent performance degradation
const MAX_PARTICLES = 200;

// One frame loop for simulation and rendering.
window.frameCount = 0;
let lastGameLoopTime = performance.now();
let gameLoopAccumulator = 0;
const GAME_LOOP_STEP = 1000 / 60;
const MAX_CATCHUP_STEPS = 12;
const MAX_CATCHUP_MS = 1000;
let lastMobileHudState = '';

function menuBattleVisible() {
    return !document.hidden && mainMenu?.style.display !== 'none' && !!mainMenu;
}

function updateMenuBattle() {
    const player = tank;
    // Keep the selected vehicle out of both targeting and the demo's physics.
    tank = menuObserver;
    try {
        const tick = window.frameCount;
        if (!menuSpectator || (menuBattleEndsAt && tick >= menuBattleEndsAt)) {
            worldWidth = 1150; worldHeight = 850;
            window.currentTerrain = 'forest';
            GameTerrain.resetBattle();
            particles = []; bullets = []; flames = []; soundWaves = []; illusions = [];
            electricRays = []; novaZones = []; allies = []; playerDrones = []; enemyDrones = [];
            medicalZones = []; buratinoBarrages = []; musicalSoundWaves = []; mines = []; kamikazeGhosts = [];
            bossMeteors = [];
            generateMap();
            const roster = ['normal', 'ice', 'machinegun', 'buckshot'];
            const colors = ['#ba773e', '#66b4c2', '#ac5d57', '#8b9d4c'];
            const spawns = [[250, 215], [860, 223], [850, 610], [255, 600]];
            enemies = [];
            for (let i = 0; i < roster.length; i++) {
                const [x, y] = spawns[i];
                const position = findFreeSpot(x, y, 38, 38, 850, 16) || { x, y };
                const tankType = roster[i];
                const hp = tankMaxHpByType[tankType];
                enemies.push({ ...position, w: 38, h: 38, tankType, hp, maxHp: hp, alive: true,
                    team: i + 1, color: colors[i], speed: 2.5, turretAngle: 0, baseAngle: 0,
                    fireCooldown: 18 + i * 7, dodgeAccuracy: 0.8, stuckCount: 0 });
            }
            menuSpectator = enemies[0];
            menuBattleEndsAt = 0;
            menuBattleStartedAt = tick;
            menuBattleLastAction = tick;
            menuBattlePositions.clear();
            navGrid = null; navNeedsRebuild = true;
        }
        if (!menuBattleEndsAt) {
            allyPathReserve = 0;
            globalPathBudget = MAX_PATH_BUDGET;
            if (navNeedsRebuild && (!navGrid || tick % 4 === 0)) {
                buildNavGrid();
                navNeedsRebuild = false;
            }
            updateEnemyAI();
        }
        updatePhysics();
        for (const unit of enemies) {
            const previous = menuBattlePositions.get(unit);
            if (previous && Math.hypot(unit.x - previous.x, unit.y - previous.y) < 18 && unit.hp === previous.hp) continue;
            menuBattlePositions.set(unit, { x: unit.x, y: unit.y, hp: unit.hp });
            menuBattleLastAction = tick;
        }
        if (!enemies.includes(menuSpectator) && enemies.length) menuSpectator = enemies[0];
        GameTerrain.updateMovement(menuSpectator, enemies.filter(unit => unit !== menuSpectator), [], menuSpectator.tankType);
        if (!menuBattleEndsAt && (enemies.length <= 1 || tick - menuBattleStartedAt >= 60 * 120)) menuBattleEndsAt = tick + 150;
        if (!menuBattleEndsAt && tick - menuBattleLastAction >= 8 * 60) menuBattleEndsAt = tick;
    } finally {
        tank = player;
    }
}

function gameLoop(now) {
    if (window.GameLoading?.preparing) {
        lastGameLoopTime = now;
        gameLoopAccumulator = 0;
        requestAnimationFrame(gameLoop);
        return;
    }
    const delta = Math.max(0, Math.min(MAX_CATCHUP_MS, now - lastGameLoopTime));
    lastGameLoopTime = now;
    const paused = typeof window.isPaused === 'function' && window.isPaused();
    if (typeof gameState !== 'undefined' && gameState === 'playing' && !paused) {
        gameLoopAccumulator = Math.min(MAX_CATCHUP_MS, gameLoopAccumulator + delta);
        const start = performance.now();
        let steps = 0;
        while (gameLoopAccumulator >= GAME_LOOP_STEP && steps < MAX_CATCHUP_STEPS && gameState === 'playing') {
            window.frameCount++;
            _measureGamePhase('update', update);
            gameLoopAccumulator -= GAME_LOOP_STEP;
            steps++;
            if (performance.now() - start >= 8) break;
        }
    } else if (gameState === 'menu' && !paused && typeof mainMenu !== 'undefined' && menuBattleVisible()) {
        if (!menuSpectator) gameLoopAccumulator = GAME_LOOP_STEP;
        gameLoopAccumulator = Math.min(4 * GAME_LOOP_STEP, gameLoopAccumulator + delta);
        while (gameLoopAccumulator >= GAME_LOOP_STEP) {
            window.frameCount++;
            updateMenuBattle();
            gameLoopAccumulator -= GAME_LOOP_STEP;
        }
        updateMusic();
    } else {
        gameLoopAccumulator = 0;
        update();
    }
    if (typeof window.renderActiveGameFrame === 'function') {
        _measureGamePhase('render', window.renderActiveGameFrame);
        window.GameLoading?.frameRendered();
    }
    const mobileHudState = `${typeof gameState === 'undefined' ? '' : gameState}|${!!window.deviceModeMobile}`;
    if (typeof updateMobileHud === 'function' && ((typeof gameState !== 'undefined' && gameState === 'playing') || mobileHudState !== lastMobileHudState)) updateMobileHud();
    lastMobileHudState = mobileHudState;
    requestAnimationFrame(gameLoop);
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    gameLoopAccumulator = 0;
    lastGameLoopTime = performance.now();
});

document.addEventListener('DOMContentLoaded', () => {
    window.GameLoading?.menuReady();
    try {
        draw();
        lastGameLoopTime = performance.now();
        requestAnimationFrame(gameLoop);
    } catch (error) {
        window.GameLoading?.fail('Не удалось загрузить игру.', error);
    }
});

// Function to set selected tank (called from tanks.js)
window.setSelectedTank = function(selectedType) {
    console.log('Setting selected tank to: ' + selectedType);
    tankType = selectedType;
    localStorage.setItem('tankSelected', selectedType);
    if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
    // Update selection highlight in char-grid
    document.querySelectorAll('.char-grid > div').forEach(d => d.classList.remove('tank-selected'));
    const _selPreview = document.getElementById(selectedType + 'TankPreview');
    if (_selPreview) _selPreview.parentElement.classList.add('tank-selected');
    tankColor = '#0000FF';
    tank.color = tankColor;

    // Special properties for specific tanks
    setTankHP(selectedType);
    setTankSpeed(selectedType);
    if (selectedType === 'mirror') {
        tank.lastHitType = null;
        tank.lastHitTime = 0;
        tank.lastHitProjectileSize = null;
        tank.mirrorShieldActive = false;
        tank.mirrorShieldTimer = 0;
    }
    
    if (selectedType === 'toxic') {
        tank.megaGasUsed = false;
    } else if (selectedType === 'plasma') {
        tank.plasmaBlastUsed = 0; // counter for plasma blasts used
    }
};

// Function to get current tank type
window.getCurrentTankType = () => tankType;

// Tank detail modal event listeners
const tankDetailClose = document.getElementById('tankDetailClose');
const tankDetailSelect = document.getElementById('tankDetailSelect');
let currentTankType = 'normal'; // To remember which tank is being viewed

// Function to update tank detail button moved up


function updateTankDetailButton(type) {
    const btn = document.getElementById('tankDetailSelect');
    if (!btn) return;

    if (unlockedTanks.includes(type)) {
        btn.textContent = 'Выбрать';
        btn.className = 'btn btn-primary';
        return;
    }

    const price = tankGemPrices[type] || window.mechGemPrices?.[type] || 9999;
    btn.textContent = `Купить (${price} 💎)`;

    // Base buy style
    let classes = 'btn btn-buy';

    // Map tank type to rarity class
    const rarityMap = {
        'normal': 'common',
        'ice': 'epic', 'machinegun': 'rare', 'buckshot': 'rare', 'pyro': 'rare', 'air': 'rare',
        'fire': 'super', 'waterjet': 'super', 'mine': 'super',
        'buratino': 'epic', 'musical': 'epic', 'medical': 'epic',
        'toxic': 'legendary', 'mirror': 'legendary', 'egyptian': 'legendary', 'robot': 'legendary',
        'illuminat': 'mythic', 'plasma': 'mythic', 'electric': 'mythic', 'burovoy': 'mythic', 'time': 'chromatic', 'imitator': 'chromatic', 'roman': 'chromatic', 'kvant': 'chromatic',
        'spartan': 'super', 'mechDiy': 'rare', 'mechShield': 'super', 'mechRocket': 'epic',
        'kamikaze': 'limited'
    };

    // If player has enough gems, color the buy button by rarity
    if (typeof gems !== 'undefined' && gems >= price) {
        const rarity = rarityMap[type] || 'common';
        classes += ' rarity-' + rarity;
    }

    btn.className = classes;
}

window.setCurrentTankDetail = function(type) {
    currentTankType = type;
    window._currentDetailTankType = type;
    updateTankDetailButton(type);
};

if (tankDetailClose) tankDetailClose.addEventListener('click', () => {
    hideTankDetail();
});

if (tankDetailSelect) tankDetailSelect.addEventListener('click', () => {
    if (unlockedTanks.includes(currentTankType)) {
        selectTank(currentTankType);
        // Close modal after selection
        if (document.getElementById('tankDetailModal')) {
            document.getElementById('tankDetailModal').style.display = 'none';
        }
    } else {
        // Try to buy (use styled modal instead of alert/confirm)
        const price = tankGemPrices[currentTankType] || window.mechGemPrices?.[currentTankType];
        const showBuyModal = (title, message, canBuy) => {
            const modal = document.getElementById('buyConfirmModal');
            if (!modal) return;
            const tEl = document.getElementById('buyConfirmTitle');
            const mEl = document.getElementById('buyConfirmMessage');
            const buyBtn = document.getElementById('buyConfirmBtn');
            const cancelBtn = document.getElementById('buyCancelBtn');
            tEl.textContent = title;
            mEl.textContent = message;
            buyBtn.style.display = canBuy ? 'inline-block' : 'none';
            modal.style.display = 'flex';

            const cleanup = () => { buyBtn.onclick = null; cancelBtn.onclick = null; modal.style.display = 'none'; };

            buyBtn.onclick = () => {
                // perform purchase
                gems -= price;
                unlockedTanks.push(currentTankType);
                saveProgress();
                updateCoinDisplay();
                updateTankDetailButton(currentTankType);
                // Refresh character previews so the unlocked state is visible immediately
                if (typeof drawCharacterPreviews === 'function') drawCharacterPreviews();
                // Update shop button styles after purchase
                updateShopButtonStyles();
                cleanup();
                // show success reward: display the new tank card
                const _isMechUnit = ['mechDiy', 'mechShield', 'mechRocket'].includes(currentTankType);
                if (typeof showReward === 'function') showReward('tank', 1, _isMechUnit ? 'Мех успешно приобретён!' : 'Танк успешно приобретён!', currentTankType);
            };
            cancelBtn.onclick = () => { cleanup(); };
        };

        if (gems >= price) {
            const unitName = tankDescriptions[currentTankType]?.name || window.mechDescriptions?.[currentTankType]?.name || currentTankType;
            showBuyModal('Подтвердите покупку', `Купить ${unitName} за ${price} гемов?`, true);
        } else {
            showBuyModal('Недостаточно гемов', `У вас: ${gems}, нужно: ${price}`, false);
        }
    }
});

// Set up trial controls once the page has loaded.
document.addEventListener('DOMContentLoaded', () => {
    // Try button — launch FFA trial with the previewed tank
    const tankDetailTry = document.getElementById('tankDetailTry');
    if (tankDetailTry) {
        tankDetailTry.addEventListener('click', () => {
            const trialTank = window._currentDetailTankType || 'normal';
            window._preTankType = tankType;
            tankType = trialTank;
            // Show try mode selection modal instead of launching directly
            const tryModeModal = document.getElementById('tryModeModal');
            if (tryModeModal) tryModeModal.style.display = 'flex';
        });
    }
    // Try mode: Battle button
    const tryModeBattle = document.getElementById('tryModeBattle');
    if (tryModeBattle) {
        tryModeBattle.addEventListener('click', () => {
            const tryModeModal = document.getElementById('tryModeModal');
            if (tryModeModal) tryModeModal.style.display = 'none';
            const detailModal = document.getElementById('tankDetailModal');
            if (detailModal) detailModal.style.display = 'none';
            closeCharacterModal();
            startGame('trial');
        });
    }
    // Try mode: Training button
    const tryModeTraining = document.getElementById('tryModeTraining');
    if (tryModeTraining) {
        tryModeTraining.addEventListener('click', () => {
            const tryModeModal = document.getElementById('tryModeModal');
            if (tryModeModal) tryModeModal.style.display = 'none';
            const detailModal = document.getElementById('tankDetailModal');
            if (detailModal) detailModal.style.display = 'none';
            closeCharacterModal();
            startGame('training');
        });
    }
    // Try mode: Cancel button
    const tryModeCancel = document.getElementById('tryModeCancel');
    if (tryModeCancel) {
        tryModeCancel.addEventListener('click', () => {
            const tryModeModal = document.getElementById('tryModeModal');
            if (tryModeModal) tryModeModal.style.display = 'none';
            // Restore tank type if it was changed
            if (window._preTankType) { tankType = window._preTankType; window._preTankType = null; }
        });
    }
    // Training exit button — both click (desktop) and touchend (mobile)
    const trainingExitBtn = document.getElementById('trainingExitBtn');
    if (trainingExitBtn) {
        function _doTrainingExit(e) {
            e.preventDefault();
            trainingExitBtn.style.display = 'none';
            // Restore tank type
            if (window._preTankType) { tankType = window._preTankType; window._preTankType = null; }
            saveProgress();
            maybeReload();
        }
        trainingExitBtn.addEventListener('click', _doTrainingExit);
        trainingExitBtn.addEventListener('touchend', _doTrainingExit, { passive: false });
    }
});
function unlockRandomTankNew(fromSuper = false, options = {}) {
    const { suppressRewardModal = false, rarityOverride = null, ctx = null } = options;
    
    // 1. Pick rarity (use per-container override if provided)
    const rarity = getRarity(rarityOverride);
    
    // 2. Pick tank from that rarity
    const tanksInRarity = allTanksList.filter(t => tankRarityMap[t] === rarity);
    const t = tanksInRarity.length > 0 
        ? tanksInRarity[Math.floor(Math.random() * tanksInRarity.length)]
        : allTanksList[Math.floor(Math.random() * allTanksList.length)]; // fallback

    const tDesc = tankDescriptions[t] ? tankDescriptions[t].name : t.toUpperCase();
    const rarityLabel = rarity.replace('_', ' ').toUpperCase();

    const unlockTankReward = (tankType) => {
        const tankDesc = tankDescriptions[tankType] ? tankDescriptions[tankType].name : tankType.toUpperCase();
        unlockedTanks.push(tankType);
        if (!suppressRewardModal) saveProgress();
        if (!suppressRewardModal) showReward('tank', 1, `Разблокирован ${tankDesc}!`, tankType);
        updateTankDetailButton(tankType);
        return { type: 'tank', tankType: tankType, desc: `${tankDesc} разблокирован!`, icon: '🚜', rarity: rarity };
    };

    if (!unlockedTanks.includes(t)) {
        return unlockTankReward(t);
    } else {
        // Duplicate tank compensation
        const reducedComp = !!(ctx && (ctx.duplicatesInOpening || 0) >= 1);
        const isAlpha = !!(ctx && ctx.alphaContainer);
        let comp;
        if (isAlpha) {
            // Alpha container: lower duplicate gem values
            if (rarity === 'rare' || rarity === 'super_rare') {
                comp = reducedComp ? 3 : getRandomInt(3, 5);
            } else if (rarity === 'epic' || rarity === 'legendary') {
                comp = reducedComp ? getRandomInt(3, 5) : getRandomInt(5, 8);
            } else if (rarity === 'mythic' || rarity === 'chromatic') {
                comp = reducedComp ? getRandomInt(5, 8) : getRandomInt(8, 12);
            } else {
                comp = 3;
            }
        } else {
            // Standard duplicate gem values
            if (rarity === 'rare' || rarity === 'super_rare') {
                comp = reducedComp ? getRandomInt(3, 6) : getRandomInt(3, 8);
            } else if (rarity === 'epic' || rarity === 'legendary') {
                comp = reducedComp ? getRandomInt(6, 10) : getRandomInt(8, 12);
            } else if (rarity === 'mythic' || rarity === 'chromatic') {
                comp = reducedComp ? getRandomInt(10, 15) : getRandomInt(12, 18);
            } else {
                comp = 5;
            }
        }

        if (ctx) {
            ctx.duplicatesInOpening = (ctx.duplicatesInOpening || 0) + 1;
        }
        gems += comp;
        if (!suppressRewardModal) saveProgress();
        if (!suppressRewardModal) showReward('gems', comp, `Дубликат ${tDesc} конвертирован в Гемы!`);
        return { type: 'gems', amount: comp, desc: `Дубликат танка конвертирован в Гемы!`, icon: '💎', rarity: rarity };
    }
}

// Initialize trophy system on game load
initializeTrophySystem();
updateCoinDisplay();


/* --- TANK CHOICE MODAL LOGIC --- */

let choiceRewardData = null;
let choiceRewardIndex = null;
let selectedChoiceIdx = -1;

function openChoiceModal(reward, index) {
    choiceRewardData = reward;
    choiceRewardIndex = index;
    selectedChoiceIdx = -1;
    
    const choiceModal = document.getElementById('choiceModal');
    if (!choiceModal) return;
    if (choiceModal.style.setProperty) choiceModal.style.setProperty('--league-color', getTrophyLeague(reward.trophies).color);
    
    choiceModal.style.display = 'flex';
    document.getElementById('choiceConfirmation').style.display = 'none';
    const cancelCont = document.getElementById('choiceCancelContainer');
    if (cancelCont) cancelCont.style.display = 'block';
    
    const opt1El = document.getElementById('choiceOption1');
    const opt2El = document.getElementById('choiceOption2');
    for (const option of [opt1El, opt2El]) {
        if (option) { option.classList.remove('is-selected'); option.setAttribute('aria-pressed', 'false'); }
    }

    const opt1 = reward.options[0];
    const opt2 = reward.options[1];
    
    // Use descriptions
    const t1 = (window.tankDescriptions && window.tankDescriptions[opt1]) ? window.tankDescriptions[opt1] : {name: opt1, description: ''};
    const t2 = (window.tankDescriptions && window.tankDescriptions[opt2]) ? window.tankDescriptions[opt2] : {name: opt2, description: ''};
    
    const name1El = document.getElementById('choiceName1');
    if (name1El) name1El.textContent = t1.name;
    const name2El = document.getElementById('choiceName2');
    if (name2El) name2El.textContent = t2.name;
    for (const [number, tankId] of [[1, opt1], [2, opt2]]) {
        const status = document.getElementById('choiceStatus' + number);
        if (status) status.textContent = unlockedTanks.includes(tankId) ? 'Уже открыт · 50 гемов вместо танка' : 'Новая техника';
    }
    
    // Draw previews
    const cvs1 = document.getElementById('choiceCanvas1');
    if (cvs1) {
        const ctx1 = cvs1.getContext('2d');
        ctx1.clearRect(0,0,cvs1.width,cvs1.height);
        if (typeof drawTankOn === 'function') drawTankOn(ctx1, cvs1.width / 2, cvs1.height / 2, 48, 48, (typeof tankBaseColors !== 'undefined' && tankBaseColors[opt1]) || '#3498db', 0, 1, opt1);
    }
    
    const cvs2 = document.getElementById('choiceCanvas2');
    if (cvs2) {
        const ctx2 = cvs2.getContext('2d');
        ctx2.clearRect(0,0,cvs2.width,cvs2.height);
        if (typeof drawTankOn === 'function') drawTankOn(ctx2, cvs2.width / 2, cvs2.height / 2, 48, 48, (typeof tankBaseColors !== 'undefined' && tankBaseColors[opt2]) || '#3498db', 0, 1, opt2);
    }
}

window.selectChoiceOption = function(idx) {
    if (!choiceRewardData || (idx !== 0 && idx !== 1)) return;
    
    selectedChoiceIdx = idx;
    
    const opt1El = document.getElementById('choiceOption1');
    const opt2El = document.getElementById('choiceOption2');
    [opt1El, opt2El].forEach((option, index) => {
        if (option) { option.classList.toggle('is-selected', idx === index); option.setAttribute('aria-pressed', String(idx === index)); }
    });
    
    // Show confirmation
    document.getElementById('choiceConfirmation').style.display = 'block';
    const cancelCont = document.getElementById('choiceCancelContainer');
    if (cancelCont) cancelCont.style.display = 'none';
    
    const tankId = choiceRewardData.options[idx];
    const tData = (window.tankDescriptions && window.tankDescriptions[tankId]) ? window.tankDescriptions[tankId] : {name: tankId, description: ''};
    
    document.getElementById('choiceConfirmTitle').textContent = 'Выбрать «' + tData.name + '»?';
    document.getElementById('choiceConfirmDesc').textContent = unlockedTanks.includes(tankId)
        ? 'Этот танк уже открыт. Вместо него вы получите 50 гемов.'
        : (tData.description || 'После подтверждения второй вариант будет недоступен.');
}

window.cancelChoiceSelection = function() {
    selectedChoiceIdx = -1;
    for (const id of ['choiceOption1', 'choiceOption2']) {
        const option = document.getElementById(id);
        option.classList.remove('is-selected');
        option.setAttribute('aria-pressed', 'false');
    }
    document.getElementById('choiceConfirmation').style.display = 'none';
    document.getElementById('choiceCancelContainer').style.display = 'block';
}

window.confirmChoice = function() {
    if (selectedChoiceIdx === -1 || !choiceRewardData || claimedRewards.includes(choiceRewardIndex)) return;

    const chosenOption = choiceRewardData.options[selectedChoiceIdx];

    // If this choice is a title selection (2000), handle separately
    if (choiceRewardData.subType === 'title') {
        try {
            localStorage.setItem('playerTitle', chosenOption);
        } catch (e) {}
        showNotification('Вы выбрали звание: ' + (chosenOption === 'legend' ? 'ЛЕГЕНДА' : 'ЧЕМПИОН'), '#f1c40f');
        if (choiceRewardIndex !== null && choiceRewardIndex !== undefined) {
            if (!claimedRewards.includes(choiceRewardIndex)) claimedRewards.push(choiceRewardIndex);
            saveProgress();
        }
        document.getElementById('choiceModal').style.display = 'none';
        choiceRewardData = null;
        generateTrophyRoad();
        return;
    }


// Persist the player's choice for later reference (e.g., chromatic reward at 1600)
    if (choiceRewardData && typeof choiceRewardData.trophies !== 'undefined') {
        try { localStorage.setItem('trophyChoice_' + choiceRewardData.trophies, chosenOption); } catch (e) {}
    }

    // Process as a tank reward by default
    if (unlockedTanks.includes(chosenOption)) {
         gems += 50; // Compensation
         showTrophyRoadReward(choiceRewardData, 'Танк уже открыт · 50 гемов', window.rewardPileMarkup?.('gem', 50));
    } else {
         unlockedTanks.push(chosenOption);
         const tData = (window.tankDescriptions && window.tankDescriptions[chosenOption]) ? window.tankDescriptions[chosenOption] : {name: chosenOption};
         if (typeof showReward === 'function') showReward('tank', 1, 'Выбранная техника', chosenOption, { leagueColor: getTrophyLeague(choiceRewardData.trophies).color });
         else showNotification('Вы получили ' + tData.name + '!', '#2ecc71');
    }

    // Mark as claimed
    if (choiceRewardIndex !== null && choiceRewardIndex !== undefined) {
        if (!claimedRewards.includes(choiceRewardIndex)) {
            claimedRewards.push(choiceRewardIndex);
        }
        saveProgress();
    }

    // Close modal
    document.getElementById('choiceModal').style.display = 'none';
    choiceRewardData = null;
    updateCoinDisplay();
    generateTrophyRoad();
}

// ── ACHIEVEMENTS SYSTEM (top-level) ──────────────────────────────────────────
const ACHIEVEMENT_DEFS = [
    // Wins group (sequential): only active after the previous step is claimed
    { id: 'wins_1', group: 'wins', step: 0, name: 'Новичок',      desc: 'Победи в боях 10 раз',   winsNeeded: 10,  icon: '🏅', reward: { type: 'mini',   count: 1 }, rewardDesc: '1 мини-контейнер' },
    { id: 'wins_2', group: 'wins', step: 1, name: 'Освоившийся',  desc: 'Победи в боях 20 раз',   winsNeeded: 20,  icon: '🏅', reward: { type: 'mini',   count: 2 }, rewardDesc: '2 мини-контейнера' },
    { id: 'wins_3', group: 'wins', step: 2, name: 'Профессионал', desc: 'Победи в боях 50 раз',   winsNeeded: 50,  icon: '🥈', reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    { id: 'wins_4', group: 'wins', step: 3, name: 'Мастер',       desc: 'Победи в боях 100 раз',  winsNeeded: 100, icon: '🥇', reward: { type: 'normal', count: 2 }, rewardDesc: '2 контейнера' },
    { id: 'wins_5', group: 'wins', step: 4, name: 'Чемпион',      desc: 'Победи в боях 200 раз',  winsNeeded: 200, icon: '🏆', reward: { type: 'super',  count: 1 }, rewardDesc: '1 супер-контейнер' },
    // Any trio
    { id: 'any_trio',     group: 'trio', name: 'Коллекционер',      desc: 'Собери полное трио из любых 3 танков одной группы', icon: '🧩', trioMembers: null,                           reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    // Specific trio achievements
    { id: 'trio_techno',  group: 'trio', name: 'Техно-трио',        desc: 'Собери: Электрический + Робот + Плазма',            icon: '⚡', trioMembers: ['electric','robot','plasma'],   reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    { id: 'trio_fire',    group: 'trio', name: 'Огневое трио',      desc: 'Собери: Дробовик + Пулемёт + Огнемёт',             icon: '🔥', trioMembers: ['buckshot','machinegun','fire'], reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    { id: 'trio_tactic',  group: 'trio', name: 'Древнейшее трио',   desc: 'Собери: Римский + Спартанский + Фараон',             icon: '🏛', trioMembers: ['roman','spartan','egyptian'],   reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    { id: 'trio_anomaly', group: 'trio', name: 'Аномальное трио',   desc: 'Собери: Временной + Имитатор + Иллюминат',           icon: '🌀', trioMembers: ['time','imitator','illuminat'],   reward: { type: 'super',  count: 1 }, rewardDesc: '1 супер-контейнер' },
    { id: 'trio_base',    group: 'trio', name: 'Базовое трио',      desc: 'Собери: Обычный + Ледяной + Водомёт',              icon: '🛡️', trioMembers: ['normal','ice','waterjet'],      reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    { id: 'trio_control', group: 'trio', name: 'Контролирующее трио', desc: 'Собери: Мина + Буратино + Токсик',               icon: '☢️', trioMembers: ['mine','buratino','toxic'],      reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    { id: 'trio_support', group: 'trio', name: 'Поддерживающее трио', desc: 'Собери: Музыкальный + Медик + Зеркало',          icon: '💫', trioMembers: ['musical','medical','mirror'],   reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер' },
    // Special icon unlock achievements
    { id: 'icon_rome', group: 'icon', name: 'Легион Рима',      desc: 'Победи 20 раз на танке "Римский"',     icon: '🏛', reward: { type: 'icon', icon: 'rome' }, rewardDesc: 'Уникальная иконка «Щит»',      tankKey: 'roman' },
    { id: 'icon_time', group: 'icon', name: 'Мастер Времени',   desc: 'Победи 20 раз на танке "Временной"',  icon: '⏰', reward: { type: 'icon', icon: 'time' }, rewardDesc: 'Уникальная иконка «Часы»',     tankKey: 'time' },
    { id: 'icon_imit', group: 'icon', name: 'Великий Имитатор', desc: 'Победи 20 раз на танке "Имитатор"',   icon: '🌈', reward: { type: 'icon', icon: 'imit' }, rewardDesc: 'Уникальная иконка «Имитация»', tankKey: 'imitator' },
    // Mythic tank achievements (reward: legendary container)
    { id: 'mythic_illuminat', group: 'mythic', name: 'Мастер Иллюмината', desc: 'Победи 20 раз на танке "Иллюминат"',    icon: '👁️', reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер', tankKey: 'illuminat' },
    { id: 'mythic_plasma',    group: 'mythic', name: 'Плазменный Мастер', desc: 'Победи 20 раз на танке "Плазменный"',   icon: '🔮', reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер', tankKey: 'plasma' },
    { id: 'mythic_electric',  group: 'mythic', name: 'Гром и Молния',     desc: 'Победи 20 раз на танке "Электрический"', icon: '🌩️', reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер', tankKey: 'electric' },
    { id: 'mythic_burovoy',   group: 'mythic', name: 'Буровой Мастер',    desc: 'Победи 20 раз на танке "Буровой"',       icon: '⛏️', reward: { type: 'normal', count: 1 }, rewardDesc: '1 контейнер', tankKey: 'burovoy' },
];

let achievementData = (function() {
    try { return JSON.parse(localStorage.getItem('achievementData') || '{}'); } catch(e) { return {}; }
})();

function saveAchievements() {
    if (window._isProfileSwitching) return;
    try { localStorage.setItem('achievementData', JSON.stringify(achievementData)); } catch(e) {}
    if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
}

function checkAchievements() {
    if (!achievementData.totalWins) achievementData.totalWins = 0;
    if (!achievementData.claimed)   achievementData.claimed   = {};
    if (!achievementData.completed) achievementData.completed = {};

    const wins     = achievementData.totalWins;
    const claimed  = achievementData.claimed;
    const completed = achievementData.completed;

    // Wins group: a step completes only after all previous steps are claimed
    const winsGroup = ACHIEVEMENT_DEFS.filter(a => a.group === 'wins');
    for (const a of winsGroup) {
        if (completed[a.id]) continue;
        const prevsClaimed = winsGroup.filter(p => p.step < a.step).every(p => claimed[p.id]);
        if (prevsClaimed && wins >= a.winsNeeded) {
            completed[a.id] = true;
        }
    }

    // Trio achievements
    const unlocked = (typeof unlockedTanks !== 'undefined') ? unlockedTanks : [];
    const allTrioSets = [
        ['electric','robot','plasma'],
        ['buckshot','machinegun','fire'],
        ['roman','time','imitator'],
        ['normal','ice','waterjet'],
        ['mine','buratino','toxic'],
        ['musical','medical','mirror'],
    ];
    // any_trio
    if (!completed['any_trio'] && allTrioSets.some(m => m.every(t => unlocked.includes(t)))) {
        completed['any_trio'] = true;
    }
    // specific trios
    for (const a of ACHIEVEMENT_DEFS.filter(d => d.group === 'trio' && d.trioMembers)) {
        if (!completed[a.id] && a.trioMembers.every(t => unlocked.includes(t))) {
            completed[a.id] = true;
        }
    }

    achievementData.completed = completed;
    saveAchievements();
}

// ── Special icon achievements ────────────────────────────────────────────────
// Check and unlock special icon achievements based on tank wins
function checkIconAchievements() {
    if (!achievementData.tankWins) return;
    if (!achievementData.completed) achievementData.completed = {};
    if (!achievementData.claimed)   achievementData.claimed   = {};
    const tw = achievementData.tankWins;
    // Check all achievements tied to a specific tank (icon and mythic groups)
    for (const a of ACHIEVEMENT_DEFS.filter(d => d.tankKey)) {
        if (!achievementData.completed[a.id] && (tw[a.tankKey] || 0) >= 20) {
            achievementData.completed[a.id] = true;
        }
    }
    saveAchievements();
}

function _getUnlockedSpecialIcons() {
    if (!achievementData.claimed) return [];
    const result = [];
    // From achievement defs (e.g. icon_rome)
    Object.keys(achievementData.claimed).forEach(id => {
        const def = ACHIEVEMENT_DEFS.find(a => a.id === id);
        if (def && def.group === 'icon' && def.reward && def.reward.icon) {
            result.push(def.reward.icon);
        }
        // Easter eggs from shop (e.g. easter_red-egg)
        if (id.startsWith('easter_')) {
            result.push(id.slice(7)); // 'red-egg' from 'easter_red-egg'
        }
    });
    // Direct icon keys set by promo codes (e.g. icon_tank)
    if (achievementData.claimed['icon_tank']) result.push('tank');
    if (achievementData.claimed.icon_economy_veteran) result.push('economy-veteran');
    return result;
}

function _refreshSpecialIconButtons() {
    // Sidebar buttons removed — icons are used only in profile avatar selection
}

// Run on load and patch checkAchievements to also check icon achievements
(function() {
    const _origCheck = checkAchievements;
    checkAchievements = function() {
        _origCheck();
        checkIconAchievements();
        _refreshSpecialIconButtons();
    };
    _refreshSpecialIconButtons();
})();

// Called from win-lose.js after every battle win
window.onBattleWin = function() {
    if (!achievementData.totalWins) achievementData.totalWins = 0;
    achievementData.totalWins++;
    // Track per-tank wins
    const curTank = localStorage.getItem('tankSelected') || tankType;
    if (!achievementData.tankWins) achievementData.tankWins = {};
    achievementData.tankWins[curTank] = (achievementData.tankWins[curTank] || 0) + 1;
    checkAchievements();
    saveAchievements();
};

window.claimAchievement = function(id) {
    checkAchievements();
    if (!achievementData.completed || !achievementData.completed[id]) return;
    if (achievementData.claimed && achievementData.claimed[id]) return;

    const def = ACHIEVEMENT_DEFS.find(a => a.id === id);
    if (!def) return;

    achievementData.claimed[id] = true;

    // Icon reward — just unlock the button, no container
    if (def.reward.type === 'icon') {
        saveAchievements();
        _refreshSpecialIconButtons();
        const _iconPrettyNames = { rome: 'Щит', time: 'Часы', imit: 'Имитация', tank: 'Tank' };
        showNotification('🏆 Получена уникальная иконка «' + (_iconPrettyNames[def.reward.icon] || def.reward.icon) + '»!', '#f1c40f');
        renderAchievementsModal();
        return;
    }

    // Grant rewards — show full container flow animation for each container
    // mini=мини, normal=bronze(обычный), super=legendary(супер/легендарный)
    const contTypeMap = { mini: 'mini', normal: 'bronze', super: 'legendary' };
    const flowType = contTypeMap[def.reward.type] || 'mini';
    localStorage.setItem('achievementData', JSON.stringify(achievementData));
    showFreeContainerFlow(flowType, def.reward.count);

    // Re-render
    renderAchievementsModal();
};

function getActiveWinsStep() {
    // Returns the step index of the first unclaimed wins achievement, or null if all done
    for (const a of ACHIEVEMENT_DEFS.filter(x => x.group === 'wins')) {
        if (!achievementData.claimed || !achievementData.claimed[a.id]) return a.step;
    }
    return null;
}

function buildAchievementCard(a, wins, claimed, completed, activeWinsStep) {
    const isClaimed   = !!(claimed && claimed[a.id]);
    const isCompleted = !!(completed && completed[a.id]);

    let isLocked  = false;
    let isCurrent = false;
    if (a.group === 'wins') {
        if (a.step < activeWinsStep)       { /* past & claimed — handled via isClaimed */ }
        else if (a.step === activeWinsStep) { isCurrent = true; }
        else                               { isLocked = true; }
        // If activeWinsStep is null (all claimed), all steps are isClaimed
    }

    const card = document.createElement('div');
    const cls = ['achievement-card'];
    if (isClaimed)                      cls.push('achievement-claimed');
    else if (isLocked)                  cls.push('achievement-locked');
    else if (isCompleted)               cls.push('achievement-ready');
    card.className = cls.join(' ');

    // Progress HTML (only for wins group, active step)
    let progressHtml = '';
    if (a.group === 'wins') {
        const target = a.winsNeeded;
        const cur    = Math.min(wins, target);
        const pct    = Math.round((cur / target) * 100);
        if (isCurrent && !isCompleted) {
            progressHtml = `
                <div class="achievement-progress-wrap"><div class="achievement-progress-bar" style="width:${pct}%"></div></div>
                <div class="achievement-progress-text">${cur} / ${target} побед</div>`;
        } else if (isCompleted && !isClaimed) {
            progressHtml = `<div class="achievement-progress-text" style="color:#f1c40f;">✔ Условие выполнено!</div>`;
        } else if (isLocked) {
            progressHtml = `<div class="achievement-progress-text">0 / ${target} побед</div>`;
        }
    } else if (a.tankKey) {
        const target = 20;
        const tankWins = (achievementData.tankWins && achievementData.tankWins[a.tankKey]) || 0;
        const cur = Math.min(tankWins, target);
        const pct = Math.round((cur / target) * 100);
        if (!isCompleted) {
            progressHtml = `
                <div class="achievement-progress-wrap"><div class="achievement-progress-bar" style="width:${pct}%"></div></div>
                <div class="achievement-progress-text">${cur} / ${target} побед</div>`;
        } else if (!isClaimed) {
            progressHtml = `<div class="achievement-progress-text" style="color:#f1c40f;">✔ Условие выполнено!</div>`;
        }
    }

    // Action HTML
    let actionHtml;
    if (isClaimed) {
        actionHtml = `<div class="achievement-status claimed">✔ Получено</div>`;
    } else if (isCompleted && !isLocked) {
        actionHtml = `<button class="achievement-claim-btn" onclick="claimAchievement('${a.id}')">Получить</button>`;
    } else if (isLocked) {
        actionHtml = `<div class="achievement-status locked">🔒</div>`;
    } else {
        actionHtml = `<div class="achievement-status in-progress">В процессе</div>`;
    }

    card.innerHTML = `
        <div class="achievement-icon">${a.icon}</div>
        <div class="achievement-body">
            <div class="achievement-name">${a.name}</div>
            <div class="achievement-desc">${a.desc}</div>
            ${progressHtml}
            <div class="achievement-reward-label">Награда: ${a.rewardDesc}</div>
        </div>
        <div class="achievement-action">${actionHtml}</div>`;

    return card;
}

function renderAchievementsModal() {
    const container = document.getElementById('achievementsList');
    if (!container) return;

    checkAchievements();
    const wins           = achievementData.totalWins || 0;
    const claimed        = achievementData.claimed   || {};
    const completed      = achievementData.completed || {};
    const activeWinsStep = getActiveWinsStep();

    container.innerHTML = '';

    // Section: Wins group
    const winsTitle = document.createElement('div');
    winsTitle.className = 'achievement-section-title';
    winsTitle.textContent = '⚔️ Победы в боях';
    container.appendChild(winsTitle);

    const winsGroup = ACHIEVEMENT_DEFS.filter(a => a.group === 'wins');
    for (const a of winsGroup) {
        container.appendChild(buildAchievementCard(a, wins, claimed, completed, activeWinsStep));
    }

    // Section: Tank wins (icon achievements)
    const tankWinsTitle = document.createElement('div');
    tankWinsTitle.className = 'achievement-section-title';
    tankWinsTitle.style.marginTop = '16px';
    tankWinsTitle.textContent = '💎 Победы на танках';
    container.appendChild(tankWinsTitle);

    const iconAndMythicAchievements = ACHIEVEMENT_DEFS.filter(a => a.group === 'icon' || a.group === 'mythic');
    for (const a of iconAndMythicAchievements) {
        container.appendChild(buildAchievementCard(a, wins, claimed, completed, null));
    }

    // Section: Trio achievements
    const trioTitle = document.createElement('div');
    trioTitle.className = 'achievement-section-title';
    trioTitle.style.marginTop = '16px';
    trioTitle.textContent = '🧩 Сбор трио';
    container.appendChild(trioTitle);

    const trioAchievements = ACHIEVEMENT_DEFS.filter(a => a.group === 'trio');
    for (const a of trioAchievements) {
        container.appendChild(buildAchievementCard(a, wins, claimed, completed, null));
    }
}

function openAchievementsModal() {
    const modal = document.getElementById('achievementsModal');
    if (!modal) return;
    renderAchievementsModal();
    modal.style.display = 'flex';
}

// Init on page load
checkAchievements();

const achievementsBtn = document.getElementById('achievementsBtn');
if (achievementsBtn) achievementsBtn.addEventListener('click', openAchievementsModal);

const achievementsModalClose = document.getElementById('achievementsModalClose');
if (achievementsModalClose) achievementsModalClose.addEventListener('click', () => {
    const modal = document.getElementById('achievementsModal');
    if (modal) modal.style.display = 'none';
});

// ─── Profiles UI ─────────────────────────────────────────────────────────────

// Returns true for the 3 small Easter eggs that need 1.5x scale when displayed as avatar
function _isSmallEgg(av) {
    return av === 'img:red-egg' || av === 'img:gre-egg' || av === 'img:blu-egg';
}

function profileIconPath(name) {
    return name === 'economy-veteran' ? 'pictures/svg/economy-veteran.svg' : 'png/icon-png/' + name + '.png';
}

// Common avatars are free; rare, epic and animated avatars are container rewards.
const PROFILE_AVATAR_TIERS = {
    common: [
        '🎮','💥','🎲','🎯','⚙️','🔧','💀','👻','👾','🎪',
        '🎭','🎨','❌','✅','⚠️','🔴','⭐','💧','🌑','💨'
    ],
    rare: [
        '⚔️','🛡️','🔫','💣','🚀','🏹','🗡️','🪛','🔩','🔱',
        '🛸','🚁','🛩️','🪃','🪖','🎵','⏱️','🌀','🏴','🌈',
        '🔥','❄️','⚡','🌊','🌪️','🌋','☢️','🧲','🌩️','🌞',
        '🌿','🍄','🦠','🪨','🧊','🦅','🦊','🐺','🐙','🦑'
    ],
    unique: [
        '👑','🤖','🦾','😈','🦁','🐉','🕷️','🦂','🐍','🦖',
        '🦈','👿','🏆','💎','💰','🔮','🪄','🪞','🟣','🟠',
        'portrait:astronaut','portrait:pharaoh','portrait:samurai','portrait:gargoyle','portrait:knight',
        'portrait:phoenix','portrait:cyclops','portrait:boar','portrait:yeti','portrait:raven',
        'portrait:armadillo','portrait:dragon-skull','portrait:crystal-skull','portrait:raven-pirate','portrait:bat',
        'portrait:commander','portrait:laser-cannon','portrait:warlord-crown','portrait:lantern','portrait:treasure'
    ],
    animated: [
        'animated:flame', 'animated:lightning', 'animated:vortex',
        'animated:crystal', 'animated:robot', 'animated:comet',
        'animated:lion', 'animated:ghost', 'animated:snowflake',
        'animated:toxic', 'animated:dragon', 'animated:crown'
    ]
};

const AVATAR_PALETTES = {
    flame: ['#fff28a','#ff7b27','#9e293d'], lightning: ['#ecffff','#7cd3ff','#3556b2'],
    vortex: ['#eff4ff','#a972f7','#311b70'], crystal: ['#e9ffff','#53d8ef','#2445a4'],
    robot: ['#e4fbff','#7fa9b5','#30475b'], comet: ['#ecffff','#62d6f6','#3e51b7'],
    lion: ['#ffe3a1','#e29338','#79381f'], ghost: ['#fff6f8','#c6a5fa','#6450a1'],
    snowflake: ['#f4ffff','#9ce4ff','#4f83bd'], toxic: ['#f4ffbd','#9bdf58','#437d46'],
    dragon: ['#ffe16b','#df6556','#772d57'], crown: ['#fff3b1','#e4aa47','#9b542a'],
    phoenix: ['#fff39c','#ff9441','#ae3949'], tiger: ['#ffe4af','#f3a14e','#9e4f35'],
    owl: ['#d9f7ff','#81a9d3','#435d8b'], golem: ['#c9e1e8','#8298a5','#35495c'],
    serpent: ['#d8ffe7','#79dba2','#24786d'], eye: ['#f8cbff','#a66aee','#492778']
};
let avatarArtSerial = 0;

// Each illustration has its own silhouette, lighting, and moving parts.
const AVATAR_MOTION_ART = {
    flame: '<path fill="#682939" d="M33 59C13 59 5 46 10 30c2-8 10-12 10-20 5 4 8 9 8 15C40 12 34 6 39 3c3 14 17 21 18 34 1 13-9 22-24 22z"/><path fill="body" stroke="#f47743" stroke-width=".8" d="M31 56C16 56 10 46 13 33c2-7 9-10 9-17 5 5 6 10 5 15 11-7 15-17 13-22 7 9 15 17 14 28-1 12-9 19-23 19z"/><path class="av-flame" fill="#fff0a5" d="M32 53c-9 0-14-8-10-15 2-3 4-4 5-8 2 3 3 6 2 9 6-3 9-7 10-11 3 5 6 11 4 17-2 5-6 8-11 8z"/><circle class="av-rise" cx="48" cy="20" r="2.2" fill="#ffe79d"/>',
    lightning: '<path fill="#1c2a63" stroke="#4f7ed0" stroke-width="1.2" d="M37 2 7 36h22l-7 26 37-41H36z"/><path fill="body" stroke="#dbf7ff" stroke-width=".8" d="M35 6 13 32h21l-7 23 26-30H33z"/><path fill="#fff9d9" class="av-zap" d="m35 6-15 22 15-1-6 16 17-18H33z"/><g class="av-zap" fill="none" stroke="#aef6ff" stroke-width="2" stroke-linecap="round"><path d="m50 7-5 5 8 4-3 6M13 39l-5 5 6 3-4 7"/><path d="m48 43 7-4-1 8 4 2"/></g>',
    vortex: '<circle cx="32" cy="32" r="26" fill="#1f204e" stroke="#7157bf" stroke-width="1.3"/><circle cx="32" cy="32" r="21" fill="#302666"/><g class="av-spin" fill="none" stroke-linecap="round"><path d="M32 9C55 11 61 38 43 48 27 57 13 42 20 30c4-7 13-8 17-2" stroke="body" stroke-width="6"/><path d="M32 55C9 53 3 27 21 16c15-9 30 6 23 18-4 7-13 8-17 2" stroke="#60dfef" stroke-width="4"/><path d="M18 13 13 18m33 31 5-5" stroke="#f8f1ff" stroke-width="2"/></g><circle cx="32" cy="32" r="7" fill="#21194d"/><circle cx="32" cy="32" r="3.5" fill="#edfcff"/>',
    crystal: '<path fill="#193a7b" stroke="#5caaed" stroke-width="1.4" d="M32 3 54 23l-6 27-16 12-16-12-6-27z"/><path fill="body" d="m32 5 20 18-20 7-20-7z"/><path fill="#4086d6" d="m12 23 20 7v29L18 48z"/><path fill="#2450aa" d="m52 23-20 7v29l14-11z"/><path fill="#b1f8ff" d="M32 5 40 23 32 30l-8-7z"/><path fill="#77dcf8" d="m24 23 8 7-4 23-8-8z"/><path d="M32 5 12 23m20 7v28m0-28 20-7" stroke="#b6edff" fill="none" stroke-width=".9"/><path class="av-sweep" d="m19 35 22-18 3 4-23 20z" fill="#fff"/>',
    robot: '<path fill="#18283b" d="M11 23 18 14h27l8 9v26l-8 10H19L11 49z"/><path fill="body" stroke="#d4edf1" stroke-width=".8" d="M13 24 20 16h23l8 8v24l-7 9H20l-7-9z"/><path fill="#355269" d="M16 28h32v16l-5 4H21l-5-4z"/><rect x="19" y="30" width="26" height="14" rx="4" fill="#112b47"/><path d="M21 49h22m-19 3h16" stroke="#526b77" stroke-width="1.8"/><g class="av-blink" fill="#a5fff0"><rect x="23" y="34" width="6.5" height="5" rx="1.8"/><rect x="35" y="34" width="6.5" height="5" rx="1.8"/></g><path d="M31 16V9" stroke="#a5c8d6" stroke-width="3"/><circle cx="31" cy="8" r="4" fill="#d9e8ee"/><circle class="av-zap" cx="31" cy="8" r="2.5" fill="#ffdf73"/><path fill="#d5eced" d="M20 16h23l-2 4H22z"/>',
    comet: '<path class="av-trail" fill="#5149aa" d="M4 57 20 28l17-13 11 18L12 58l10-14z"/><path class="av-trail" fill="#68c8ff" d="m6 55 27-36 12 12-27 19 5-9z"/><path class="av-trail" fill="#d2fbff" d="m16 48 20-25 6 7z"/><g class="av-flight"><circle cx="41" cy="21" r="14" fill="#3346a5"/><circle cx="41" cy="21" r="12.5" fill="body"/><path d="M32 20q0-8 9-10" stroke="#f2ffff" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="m46 23 4 1-1 4-5 1z" fill="#5289cf"/></g>',
    lion: '<path fill="#43252a" d="m32 3 9 5 10-1 4 10 6 9-3 14-7 12-10 5-9 4-10-4-10-5-7-12-3-14 6-9 4-10 10 1z"/><path fill="body" d="m32 6 8 6 10-1 3 9 5 8-5 12-6 10-15 7-15-7-6-10-5-12 5-8 3-9 10 1z"/><path fill="#f6bd6b" stroke="#ba6c35" stroke-width="1.2" d="M17 22q-3-9 7-9l8 5 8-5q10 0 7 9l-2 22-13 12-13-12z"/><path fill="#fce1a4" d="M19 36q6-8 13-3 7-5 13 3v8l-13 8-13-8z"/><g class="av-blink" fill="#5b302c"><ellipse cx="24" cy="30" rx="3" ry="3.5"/><ellipse cx="40" cy="30" rx="3" ry="3.5"/></g><path fill="#6e3731" d="M27 37h10l-5 5z"/><path class="av-jaw" fill="#783d35" d="M24 43q8 6 16 0l-3 6H27z"/><path d="m26 20 6 4 6-4" stroke="#ffe6ac" fill="none" stroke-width="1.6"/>',
    ghost: '<path fill="#53418e" d="M8 59V27a24 24 0 0 1 48 0v32l-8-7-8 7-8-7-8 7-8-7z"/><path fill="body" stroke="#e0ccff" stroke-width=".8" d="M10 55V27a22 22 0 0 1 44 0v28l-7-7-8 7-7-7-7 7-8-7z"/><path fill="#f1e5ff" d="M13 31q-1-17 17-23Q17 14 17 36z"/><g class="av-blink" fill="#39274f"><ellipse cx="24" cy="29" rx="4" ry="5"/><ellipse cx="40" cy="29" rx="4" ry="5"/></g><ellipse cx="32" cy="40" rx="4" ry="5" fill="#614875"/><circle cx="19" cy="38" r="2.5" fill="#e9abd9"/><circle cx="45" cy="38" r="2.5" fill="#e9abd9"/><path class="av-rise" stroke="#d4b9ff" fill="none" stroke-width="2" d="M6 45q-7-6 1-12m51 12q7-6-1-12"/>',
    snowflake: '<g class="av-spin av-slow" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="M32 4v56M8 18l48 28M8 46l48-28M25 10l7 8 7-8M25 54l7-8 7 8M10 29l10-3V15m34 20-10 3v11M10 35l10 3v11m34-20-10-3V15" stroke="#2d5d9c" stroke-width="6"/><path d="M32 5v54M9 18l46 28M9 46l46-28M25 11l7 8 7-8M25 53l7-8 7 8M11 28l9-2V16m33 20-9 2v10M11 36l9 2v10m33-20-9-2V16" stroke="body" stroke-width="3.8"/><path d="M32 7v10m0 30v10M10 18l9 5m26 15 9 6" stroke="#efffff" stroke-width="1.5"/></g><path fill="#daffff" d="m32 26 5 3v6l-5 3-5-3v-6z"/>',
    toxic: '<path fill="#294e35" d="M32 7a22 22 0 0 1 16 37v11H16V44A22 22 0 0 1 32 7z"/><path fill="body" stroke="#d0eb79" stroke-width="1" d="M32 9a20 20 0 0 1 14 34v10H18V43A20 20 0 0 1 32 9z"/><path fill="#d7f383" d="M15 27q1-14 15-16L22 15l-4 13z"/><ellipse cx="24" cy="32" rx="5" ry="6" fill="#293c39"/><ellipse cx="40" cy="32" rx="5" ry="6" fill="#293c39"/><path fill="#293c39" d="m32 38 3.5 5h-7z"/><path d="M19 46h26m-19 0v7m6-7v7m6-7v7" fill="none" stroke="#55774d" stroke-width="2"/><g class="av-rise" fill="#a8ec6f" stroke="#e4ffb4" stroke-width=".9"><circle cx="51" cy="28" r="4"/><circle cx="11" cy="20" r="3"/></g>',
    dragon: '<path fill="#472944" d="m9 10 15 9 5-14 9 14 9-4 9 11 3 12-16 7-11 13-18-8-7-13 6-14z"/><path fill="body" stroke="#ff9975" stroke-width=".8" d="m11 13 14 8 4-13 10 14 8-4 7 10 3 10-16 5-9 13-16-8-7-11 7-14z"/><path fill="#f09672" d="m38 36 19-3v7l-16 5-9 11-16-8 12-3z"/><path fill="#d34259" d="m15 23 10 7-7 6-8 1z"/><path fill="#fff09c" d="m34 25 12 2-5 5-7-2z"/><circle cx="40" cy="28" r="1.3" fill="#54263c"/><path fill="#ffe0aa" d="m46 40 3 4 2-5m-12 4 3 3 2-4z"/><path class="av-breath" fill="#fa7647" d="m55 33 9-5-1 7 2 5-10-1z"/><path class="av-breath" fill="#ffde73" d="m55 35 7-3-1 5z"/>',
    crown: '<path fill="#693c2b" d="m8 14 15 12 9-20 9 20 15-12-7 39H15z"/><path fill="body" stroke="#f7d87a" stroke-width="1" d="m11 18 14 11 7-18 7 18 14-11-6 29H17z"/><path fill="#d38b35" d="M16 44h32v9H16z"/><path fill="#ffdb83" d="M17 45h30v3H17z"/><path fill="#ffe6ad" d="m32 11 7 18-7 7-7-7z"/><path fill="#a44584" stroke="#ffe0a0" stroke-width=".9" d="m32 31 6 7-6 7-6-7z"/><circle cx="12" cy="18" r="3" fill="#ffe69a"/><circle cx="52" cy="18" r="3" fill="#ffe69a"/><circle cx="32" cy="11" r="3" fill="#ffe69a"/><path class="av-sweep" stroke="#fff6d8" stroke-width="3" fill="none" d="m22 42 15-19"/>',
    phoenix: '<path class="av-wing-left" fill="#963d4c" d="M31 35 6 28 1 9l25 10 8 11z"/><path class="av-wing-left" fill="body" d="M31 35 10 27 4 12l11 8-3-8 17 11 5 8z"/><path class="av-wing-right" fill="#963d4c" d="m33 35 25-7 5-19-25 10-8 11z"/><path class="av-wing-right" fill="body" d="m33 35 21-8 6-15-11 8 3-8-17 11-5 8z"/><path fill="#ae4541" d="m32 10 9 10-4 20 9 17-14-6-14 6 9-17-4-20z"/><path fill="#ffdc76" d="m32 12 7 9-5 19 6 12-8-5-8 5 6-12-5-19z"/><path fill="#fff1ac" d="m35 18 10 5-9 4z"/><circle cx="35" cy="21" r="1.6" fill="#69343d"/><circle class="av-rise" cx="18" cy="44" r="2.3" fill="#ffcd77"/>',
    tiger: '<path fill="#713c36" d="M11 12 23 17l9-3 9 3 12-5 5 14-5 19-21 15-21-15-5-19z"/><path fill="body" d="M13 14 23 20l9-3 9 3 10-6 4 13-5 16-18 14-18-14-5-16z"/><path fill="#ffe1ad" d="M15 38q8-7 17-3 9-4 17 3v5L32 54 15 43z"/><path fill="#f4ae67" d="m14 18 8 5-8 5zm36 0-8 5 8 5z"/><g stroke="#643c3b" stroke-width="2.7" stroke-linecap="round"><path d="m17 25 9 4m21-4-9 4m-6-9v7m-14 6 5 2m23-2-5 2"/></g><g class="av-blink" fill="#60382e"><path d="M20 31h8v4h-8zm16 0h8v4h-8z"/></g><path d="m27 40 10 0-5 5z" fill="#713d3c"/><path class="av-jaw" fill="#844c40" d="M26 46h12l-6 6z"/>',
    owl: '<path fill="#2e426a" d="m12 10 13 8h14l13-8 6 22-6 17-20 12-20-12-6-17z"/><path fill="body" d="m14 13 11 8h14l11-8 5 19-6 15-17 11-17-11-6-15z"/><path fill="#a6c9e6" d="M12 26q6-5 13 9l7 15 7-15q7-14 13-9v15L32 57 12 41z"/><g fill="#e8faff" stroke="#7095bb" stroke-width="1"><ellipse cx="24" cy="33" rx="11" ry="12"/><ellipse cx="40" cy="33" rx="11" ry="12"/></g><g class="av-blink" fill="#344965"><circle cx="24" cy="33" r="6"/><circle cx="40" cy="33" r="6"/><circle cx="22" cy="30" r="1.6" fill="#fff"/><circle cx="38" cy="30" r="1.6" fill="#fff"/></g><path fill="#df9f63" d="m27 41 10 0-5 7z"/><path d="m26 50 6 3 6-3" stroke="#d1e6f2" fill="none" stroke-width="1.5"/>',
    golem: '<path fill="#263744" d="m11 14 22-10 21 12 9 25-16 17H17L2 39z"/><path fill="body" stroke="#a9c1c9" stroke-width=".8" d="m13 16 20-9 19 11 8 22-14 16H18L5 39z"/><path fill="#a9b9bd" d="m14 16 19-9 18 11-12 13-17-3z"/><path fill="#4d6070" d="m22 32 18 1 11 12-8 11H21L13 43z"/><path fill="#667a86" d="m5 39 8-16 9 9-9 11 8 13H18z"/><path class="av-cracks" stroke="#ff9b63" stroke-width="2.7" fill="none" stroke-linejoin="round" d="m33 9-6 12 7 9-4 10 8 9-2 6m-2-25 14-9"/><path fill="#21323f" d="m19 31 10 2v6h-11zm26 0 1 8H35v-6z"/><path fill="#ffb77a" d="m20 34 7 1v2h-7zm24 0v3h-7v-2z"/>',
    serpent: '<path fill="none" stroke="#164d4c" stroke-width="14" stroke-linecap="round" d="M43 18C12 16 6 43 32 44c12 0 16 10-5 11"/><path fill="none" stroke="body" stroke-width="10" stroke-linecap="round" d="M43 18C12 16 6 43 32 44c12 0 16 10-5 11"/><path d="M18 28q-7 11 9 14m8 5 4 2" stroke="#b6f6cf" stroke-width="2" fill="none" stroke-linecap="round"/><path fill="#194b4c" d="m32 11 16-7 12 11-2 12-15 6-11-9z"/><path fill="body" stroke="#9de9bd" stroke-width=".9" d="m34 13 14-7 10 10-2 10-13 5-9-8z"/><path fill="#92ddb0" d="m39 23 8-4 9 3v4l-13 5z"/><path fill="#253f43" d="m44 15 8-1-4 5-3-1z"/><path class="av-tongue" stroke="#ff8c9c" stroke-width="2.3" fill="none" stroke-linecap="round" d="m57 24 6 4 1-3m-1 3 1 2"/>',
    eye: '<circle cx="32" cy="32" r="27" fill="#211b49" stroke="#6e4da3" stroke-width="1.6"/><circle cx="32" cy="32" r="23" fill="body"/><circle cx="32" cy="32" r="24" fill="none" stroke="#c995f9" stroke-dasharray="1 5" stroke-width="1.4"/><path fill="#e2baff" stroke="#4e337f" stroke-width="1" d="M8 32Q32 10 56 32 32 54 8 32z"/><g class="av-look"><circle cx="32" cy="32" r="11" fill="#3c8ebc"/><circle cx="32" cy="32" r="9" fill="#6beae4"/><circle cx="32" cy="32" r="5.8" fill="#28365f"/><circle cx="35" cy="28" r="2.8" fill="#f8ffff"/><circle cx="29" cy="35" r="1.2" fill="#b6ffff"/></g><path class="av-lid" fill="#6d45b1" d="M8 32Q32 10 56 32V8H8z"/>'
};


const STATIC_AVATAR_EMOJI = {
    'new-icon:common-wrench': '🔧', 'new-icon:common-target': '🎯', 'new-icon:common-star': '🌟', 'new-icon:common-gear': '⚙️', 'new-icon:common-shield': '🛡️', 'new-icon:common-bolt': '⚡',
    'new-icon:rare-mask': '😷', 'new-icon:rare-helmet': '🪖', 'new-icon:rare-shells': '🧨', 'new-icon:rare-hawk': '🦅', 'new-icon:rare-radar': '📡', 'new-icon:rare-drone': '🛸',
    'new-icon:unique-wolf': '🐺', 'new-icon:unique-samurai': '🎎', 'new-icon:unique-scorpion': '🦂', 'new-icon:unique-pirate': '🏴‍☠️', 'new-icon:unique-bear': '🐻', 'new-icon:unique-skull': '☠️',
    'portrait:astronaut': '🧑‍🚀', 'portrait:pharaoh': '👑', 'portrait:samurai': '⚔️', 'portrait:gargoyle': '👹', 'portrait:knight': '🛡️',
    'portrait:phoenix': '🐦‍🔥', 'portrait:cyclops': '👁️', 'portrait:boar': '🐗', 'portrait:yeti': '🦍', 'portrait:raven': '🐦‍⬛',
    'portrait:armadillo': '🦔', 'portrait:dragon-skull': '🐲', 'portrait:crystal-skull': '💠', 'portrait:raven-pirate': '🦜', 'portrait:bat': '🦇',
    'portrait:commander': '🎖️', 'portrait:laser-cannon': '🔫', 'portrait:warlord-crown': '👑', 'portrait:lantern': '🏮', 'portrait:treasure': '🪙'
};

const SPECIAL_AVATAR_NAMES = ['rome', 'time', 'imit', 'tank', 'red-egg', 'gre-egg', 'blu-egg', 'gold-egg', 'fire-egg', 'chik-egg', 'eas-rabbit', 'kulich', 'economy-veteran'];
const SPECIAL_AVATAR_OFFSETS = [
    [-2.5,-9.6], [0.9,-7.7], [2.1,-8.3], [5.9,-9.9],
    [-2.1,-3.5], [0.8,-3.7], [1.9,-3.9], [4.4,-3.5],
    [-2.5,2.6], [0,3.5], [1.3,5.0], [4.1,3.2], [-1.1,7.7]
];

const NEW_PROFILE_AVATARS = {
    common: ['wrench', 'target', 'star', 'gear', 'shield', 'bolt'],
    rare: ['mask', 'helmet', 'shells', 'hawk', 'radar', 'drone'],
    unique: ['wolf', 'samurai', 'scorpion', 'pirate', 'bear', 'skull'],
    animated: ['phoenix', 'tiger', 'owl', 'golem', 'serpent', 'eye']
};
for (const [tier, names] of Object.entries(NEW_PROFILE_AVATARS)) {
    PROFILE_AVATAR_TIERS[tier].push(...names.map(name => 'new-icon:' + tier + '-' + name));
}

// Keep saved avatar identifiers stable while displaying the matching artwork.
function profileAvatarMarkup(av, size) {
    if (av && av.startsWith('league:') && window.leagueAvatarMarkup) return window.leagueAvatarMarkup(av, size);
    if (av && av.startsWith('tank-road:') && window.tankRoadAvatarMarkup) return window.tankRoadAvatarMarkup(av, size);

    if (PROFILE_AVATAR_TIERS.animated.includes(av)) {
        const name = av.replace(/^(?:animated:|new-icon:animated-)/, '');
        const paintId = 'avatar-paint-' + (++avatarArtSerial);
        const [light, middle, dark] = AVATAR_PALETTES[name];
        const gradient = `<defs><linearGradient id="${paintId}" x1="12%" y1="0%" x2="83%" y2="94%"><stop stop-color="${light}"/><stop offset=".38" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>`;
        const artwork = AVATAR_MOTION_ART[name].replace(/(fill|stroke)="body"/g, `$1="url(#${paintId})"`);
        return '<span class="profile-avatar-art profile-avatar-animated" role="img" aria-label="Анимированная иконка профиля" style="width:' + size + 'px;height:' + size + 'px"><svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + gradient + artwork + '</svg></span>';
    }
    if (PROFILE_AVATAR_TIERS.common.includes(av) || PROFILE_AVATAR_TIERS.rare.includes(av) || PROFILE_AVATAR_TIERS.unique.includes(av)) {
        return '<span class="profile-avatar-art profile-avatar-emoji" data-keep-emoji role="img" aria-label="Иконка профиля" style="width:' + size + 'px;height:' + size + 'px;font-size:' + size * .76 + 'px">' + (STATIC_AVATAR_EMOJI[av] || av) + '</span>';
    }
    if (av && av.startsWith('img:')) {
        const name = av.slice(4);
        const index = SPECIAL_AVATAR_NAMES.indexOf(name);
        if (index >= 0) {
            const [dx, dy] = SPECIAL_AVATAR_OFFSETS[index];
            const x = (index % 4) * 100 / 3;
            const y = Math.floor(index / 4) * 100 / 3;
            const scale = name === 'fire-egg' || name === 'economy-veteran' ? 1.45 : 1.9;
            return '<span class="profile-avatar-art profile-avatar-sprite" role="img" aria-label="Уникальная иконка профиля" style="width:' + size + 'px;height:' + size + 'px"><span class="profile-avatar-sprite-image profile-avatar-special-image" aria-hidden="true" style="background-position:' + x + '% ' + y + '%;transform:scale(' + scale + ') translate(' + dx + '%,' + dy + '%)"></span></span>';
        }
        const imageSize = _isSmallEgg(av) ? Math.round(size * 1.5) : size;
        return '<img class="profile-avatar-art" src="' + profileIconPath(name) + '" width="' + imageSize + '" height="' + imageSize + '" alt="Иконка профиля">';
    }
    return escapeHtml(av || '');
}

// Get the tier of a preset avatar ('common' | 'rare' | 'unique' | 'special' | null)
function _getAvatarTier(av) {
    if (av && av.startsWith('league:')) return 'special';
    if (av && av.startsWith('tank-road:')) return 'special';
    if (av && av.startsWith('img:'))              return 'special';
    if (PROFILE_AVATAR_TIERS.common.includes(av)) return 'common';
    if (PROFILE_AVATAR_TIERS.rare.includes(av))   return 'rare';
    if (PROFILE_AVATAR_TIERS.unique.includes(av)) return 'unique';
    if (PROFILE_AVATAR_TIERS.animated.includes(av)) return 'animated';
    return null; // custom avatar
}

// Read/write unlocked paid avatars for the current profile
function _getAvatarUnlocks() {
    try { return JSON.parse(localStorage.getItem('tankAvatarUnlocks') || '[]'); } catch(e) { return []; }
}
function _isAvatarUnlocked(av) {
    const tier = _getAvatarTier(av);
    if (!tier || tier === 'common') return true;
    return _getAvatarUnlocks().includes(av);
}
function _unlockAvatar(av) {
    const unlocks = _getAvatarUnlocks();
    if (!unlocks.includes(av)) {
        unlocks.push(av);
        localStorage.setItem('tankAvatarUnlocks', JSON.stringify(unlocks));
        if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
    }
}

// Get/set selected avatars per tank
function _getTankSelectedAvatars() {
    try { return JSON.parse(localStorage.getItem('tankSelectedAvatars') || '{}'); } catch(e) { return {}; }
}
function _getTankAvatar(tankType) {
    const avatars = _getTankSelectedAvatars();
    return avatars[tankType] || '🎮'; // default fallback
}
function _setTankAvatar(tankType, avatar) {
    const avatars = _getTankSelectedAvatars();
    avatars[tankType] = avatar;
    localStorage.setItem('tankSelectedAvatars', JSON.stringify(avatars));
    if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
}

const PROFILE_BACKGROUNDS = {
    default: 'Обычный', steel: 'Сталь', ice: 'Лёд',
    'plain-forest': 'Лес', 'plain-desert': 'Пустыня', 'plain-lava': 'Лава', 'plain-space': 'Космос',
    slate: 'Графит', rose: 'Роза', ocean: 'Океан', moss: 'Мох', amber: 'Янтарь', violet: 'Сирень',
    forest: 'Изумруд', desert: 'Золото', lava: 'Магма', space: 'Туманность',
    hangar: 'Броня', snowfield: 'Мороз', laboratory: 'Реактор', battlefield: 'Искры',
    city: 'Гроза', harbor: 'Прилив', canyon: 'Кристалл', arctic: 'Сияние'
};

function _getBackgroundUnlocks() {
    try { const items = JSON.parse(localStorage.getItem('tankBackgroundUnlocks') || '[]'); return Array.isArray(items) ? items : []; } catch (e) { return []; }
}
function profileBackgroundName(name, unlocks = _getBackgroundUnlocks()) {
    return name && Object.prototype.hasOwnProperty.call(PROFILE_BACKGROUNDS, name) && (name === 'default' || unlocks.includes(name)) ? name : 'default';
}

function renderProfilesList() {
    const container = document.getElementById('profilesList');
    if (!container) return;
    const list = window.getProfileList();
    container.innerHTML = '';
    list.forEach(p => {
        const row = document.createElement('div');
        row.className = 'profile-card profile-bg--' + profileBackgroundName(p.background, p.backgroundUnlocks) + (p.active ? ' profile-card--active' : '');

        // Avatar frame
        const avatar = document.createElement('div');
        avatar.dataset.keepEmoji = 'true';
        avatar.className = 'profile-card-avatar';
        const pAv = p.avatar || '🎮';
        avatar.innerHTML = profileAvatarMarkup(pAv, 48);
        row.appendChild(avatar);

        // Name + trophies
        const info = document.createElement('div');
        info.className = 'profile-card-info';
        const titleLabel = p.active ? _getTitleLabel(localStorage.getItem('playerTitle') || 'none') : '';
        const titleId = p.active ? (localStorage.getItem('playerTitle') || 'none') : 'none';
        const titleColor = (titleId && titleId !== 'none') ? _getAtmosphericTitleColor(titleId) : '#f1c40f';
        info.innerHTML = '<div class="profile-card-name" data-keep-emoji>' + escapeHtml(p.name) + '</div>' +
            (p.active ? '<span class="profile-active-label">АКТИВНЫЙ</span>' : '') +
            '<div class="profile-card-stats">' +
            (titleLabel ? '<span style="color:' + titleColor + ';font-size:11px;font-weight:700;text-shadow:0 0 6px ' + titleColor + '88;">' + (window.titleBadgeMarkup?.(titleId, 20) || '') + escapeHtml(titleLabel) + '</span>&nbsp;·&nbsp;' : '') +
            '🏆 ' + p.trophies + ' трофеев</div>';
        row.appendChild(info);

        // Buttons
        const btns = document.createElement('div');
        btns.className = 'profile-card-actions';

        if (!p.active) {
            const selBtn = document.createElement('button');
            selBtn.className = 'btn profile-card-enter';
            selBtn.textContent = 'Войти';
            selBtn.onclick = () => { if (typeof saveProgress === 'function') saveProgress(); window.switchProfile(p.idx); };
            btns.appendChild(selBtn);
        }

        // Edit button — only for active profile
        if (p.active) {
            const renBtn = document.createElement('button');
            renBtn.className = 'btn profile-card-edit';
            renBtn.textContent = 'Изменить';
            renBtn.title = 'Редактировать профиль';
            renBtn.onclick = () => openProfileEditModal('edit', p.idx);
            btns.appendChild(renBtn);
        }

        if (list.length > 1) {
            const delBtn = document.createElement('button');
            delBtn.className = 'btn profile-card-delete';
            delBtn.textContent = 'Удалить';
            delBtn.title = 'Удалить профиль';
            delBtn.onclick = () => openProfileDeleteConfirm(p.idx, p.name);
            btns.appendChild(delBtn);
        }

        row.appendChild(btns);
        container.appendChild(row);
    });
}

function escapeHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Profile edit modal ────────────────────────────────────────────────────────
let _profileEditIdx = -1;  // -1 = create mode
let _profileEditAvatar = '🎮';
let _profileEditTankType = 'normal'; // track which tank we're customizing
let _profileEditBackground = 'default';

function _buildProfileBackgroundOptions() {
    const options = document.getElementById('profileBackgroundOptions');
    if (!options) return;
    options.innerHTML = '';
    const groups = [
        { label: 'Обычные', names: ['default', ...CONTAINER_ORDINARY_BACKGROUNDS] },
        { label: 'Редкие', names: CONTAINER_RARE_BACKGROUNDS },
        { label: 'Уникальные', names: globalThis.UNIQUE_LEAGUE_BACKGROUNDS || [] }
    ];
    groups.forEach(group => {
        const available = group.names.filter(name => name === 'default' || (_profileEditIdx !== -1 && profileBackgroundName(name) === name));
        if (!available.length) return;
        const section = document.createElement('div');
        section.className = 'profile-background-group';
        const heading = document.createElement('div');
        heading.className = 'profile-background-group-title';
        heading.textContent = group.label;
        section.appendChild(heading);
        const row = document.createElement('div');
        row.className = 'profile-background-options';
        section.appendChild(row);
        options.appendChild(section);
        available.forEach(name => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'profile-background-option profile-bg--' + name;
            button.title = PROFILE_BACKGROUNDS[name];
            button.setAttribute('aria-label', button.title);
            button.setAttribute('aria-pressed', String(name === _profileEditBackground));
            button.onclick = () => { _profileEditBackground = name; _buildProfileBackgroundOptions(); };
            row.appendChild(button);
        });
    });
    const preview = document.querySelector('#profileEditModal .profile-preview');
    if (preview) preview.className = 'profile-preview profile-bg--' + _profileEditBackground;
}

function openProfileEditModal(mode, idx) {
    const modal = document.getElementById('profileEditModal');
    if (!modal) return;
    _profileEditIdx = (mode === 'edit') ? idx : -1;
    _profileEditTankType = localStorage.getItem('tankSelected') || 'normal';
    const list = window.getProfileList();
    const existing = (mode === 'edit' && list[idx]) ? list[idx] : null;

    _profileEditAvatar = existing ? (existing.avatar || '🎮') : '🎮';
    _profileEditBackground = profileBackgroundName(existing && existing.background);
    _profileEditTitleId = localStorage.getItem('playerTitle') || 'none';

    document.getElementById('profileEditTitle').textContent =
        mode === 'edit' ? 'Редактирование профиля' : 'Новый профиль';
    document.getElementById('profileSelectedTank').textContent = '🎮 Выбранный танк: ' + _profileEditTankType;
    document.getElementById('profileEditName').value = existing ? existing.name : ('Игрок ' + (list.length + 1));
    _updateEditAvatarPreview(_profileEditAvatar);
    _buildProfileBackgroundOptions();
    _buildAvatarGrid();
    const titleSection = document.getElementById('profileEditTitleSection');
    if (titleSection) titleSection.style.display = mode === 'edit' ? '' : 'none';
    if (mode === 'edit') _buildTitleSelect();
    modal.style.display = 'flex';
}

function _updateEditAvatarPreview(av) {
    _profileEditAvatar = av;
    // Also set the avatar for the current tank
    _setTankAvatar(_profileEditTankType, av);
    const el = document.getElementById('profileEditAvatarPreview');
    if (el) {
        const tier = _getAvatarTier(av);
        el.innerHTML = profileAvatarMarkup(av, 56);
        // Background color reflects tier
        const bg = tier === 'rare'    ? 'linear-gradient(135deg,#1a5c35,#27ae60)'
                 : tier === 'unique'  ? 'linear-gradient(135deg,#4a1a7c,#7d3c98)'
                 : tier === 'animated' ? 'linear-gradient(135deg,#17445a,#188d9b)'
                 : tier === 'special' ? 'linear-gradient(135deg,#7c4a1a,#c8791f)'
                 :                     'linear-gradient(135deg,#1a3a5c,#2c5282)';
        el.style.background = bg;
    }
    // Highlight selected in grid
    const btns = document.querySelectorAll('.profile-avatar-opt');
    btns.forEach(b => {
        b.style.outline = (b.dataset.av === av) ? '3px solid #2ecc71' : 'none';
    });
}

function _buildAvatarGrid() {
    const grid = document.getElementById('profileAvatarGrid');
    if (!grid) return;
    grid.innerHTML = '';
    // Tier visual config
    const tierCfg = {
        common: { bg: 'rgba(100,100,100,0.28)', border: 'rgba(180,180,180,0.35)', label: 'Обычные · бесплатно',    labelColor: '#aaa' },
        rare:   { bg: 'rgba(46,204,113,0.15)',  border: 'rgba(46,204,113,0.45)',  label: 'Редкие · из ящиков',        labelColor: '#2ecc71' },
        unique: { bg: 'rgba(155,89,182,0.2)',   border: 'rgba(155,89,182,0.55)',  label: 'Эпические · из ящиков',    labelColor: '#9b59b6' },
        animated: { bg: 'rgba(34,167,190,0.16)', border: 'rgba(70,210,225,0.6)', label: 'Анимированные · из ящиков', labelColor: '#53d6e7' }
    };

    ['common', 'rare', 'unique', 'animated'].forEach(tier => {
        const available = PROFILE_AVATAR_TIERS[tier].filter(av => tier === 'common' || (_profileEditIdx !== -1 && _isAvatarUnlocked(av)));
        if (!available.length) return;
        
        // Section header
        const cfg = tierCfg[tier];
        const hdr = document.createElement('div');
        hdr.style.cssText = 'width:100%;font-size:11px;color:' + cfg.labelColor + ';text-align:left;padding:2px 2px 4px;letter-spacing:0.03em;font-weight:600;';
        hdr.textContent = cfg.label;
        grid.appendChild(hdr);

        // Row of avatars
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-bottom:8px;';
        available.forEach(av => {
            const isSelected = (av === _profileEditAvatar);
            const btn = document.createElement('button');
            btn.className = 'profile-avatar-opt';
            btn.dataset.av = av;
            btn.style.cssText = 'position:relative;box-sizing:border-box;padding:0;width:40px;height:40px;background:' + cfg.bg + ';border:1px solid ' + cfg.border + ';border-radius:4px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background 0.15s;outline:' + (isSelected ? '3px solid #2ecc71' : 'none') + ';overflow:hidden;';
            btn.innerHTML = profileAvatarMarkup(av, 36);
            btn.onclick = () => _updateEditAvatarPreview(av);
            row.appendChild(btn);
        });
        grid.appendChild(row);
    });

    if (_profileEditIdx !== -1) {
        const specialIcons = [
            ..._getAvatarUnlocks().filter(av => av.startsWith('tank-road:') || av.startsWith('league:')),
            ..._getUnlockedSpecialIcons().map(name => 'img:' + name)
        ];
        if (!specialIcons.length) return;
        const heading = document.createElement('div');
        heading.className = 'tank-road-avatar-heading';
        heading.textContent = 'Уникальные';
        grid.appendChild(heading);
        const row = document.createElement('div');
        row.className = 'tank-road-avatar-grid';
        for (const av of new Set(specialIcons)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'profile-avatar-opt tank-road-avatar-option';
            button.dataset.av = av;
            if (av === 'img:economy-veteran') button.title = 'Ветеран экономики';
            button.innerHTML = profileAvatarMarkup(av, 40);
            button.style.outline = av === _profileEditAvatar ? '3px solid #2ecc71' : 'none';
            button.onclick = () => _updateEditAvatarPreview(av);
            row.appendChild(button);
        }
        grid.appendChild(row);
    }
}

// Build the title selection section inside profile edit modal
function _buildTitleSelect() {
    const section = document.getElementById('profileEditTitleSection');
    if (!section) return;
    section.innerHTML = '';

    _autoUnlockExistingTitles();
    if (window.syncTankRoadProgress) window.syncTankRoadProgress();
    const unlocked = _getUnlockedTitles();
    const current = localStorage.getItem('playerTitle') || 'none';

    // Header label showing current title (or locked hint)
    const currentLabel = (current !== 'none' && _getAtmosphericTitle(current))
        ? '«' + _getAtmosphericTitle(current) + '»'
        : (unlocked.length === 0 ? '🔒 Нет званий' : 'Без звания');
    const currentColor = (current !== 'none') ? _getAtmosphericTitleColor(current) : '#888';

    // Collapsible header
    const hdr = document.createElement('div');
    hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-top:1px solid rgba(241,196,15,0.22);border-radius:8px;cursor:pointer;user-select:none;background:rgba(0,0,0,0.18);margin-bottom:2px;';
    hdr.innerHTML =
        '<span style="font-size:12px;color:#f1c40f;font-weight:700;letter-spacing:0.04em;">👑 Звание</span>' +
        '<span id="titleCurrentLabel" style="font-size:12px;font-weight:700;color:' + currentColor + ';margin-left:8px;flex:1;text-align:right;padding-right:6px;">' + escapeHtml(currentLabel) + '</span>' +
        '<span id="titleChevron" style="font-size:11px;color:#888;">▼</span>';
    section.appendChild(hdr);

    // Collapsible body (starts closed)
    const body = document.createElement('div');
    body.id = 'titleSelectBody';
    body.style.cssText = 'display:none;margin-top:4px;';
    section.appendChild(body);

    // Toggle on header click
    let _open = false;
    hdr.onclick = () => {
        _open = !_open;
        body.style.display = _open ? 'block' : 'none';
        document.getElementById('titleChevron').textContent = _open ? '▲' : '▼';
    };

    if (unlocked.length === 0) {
        // No titles unlocked — locked hint inside body
        const hint = document.createElement('div');
        hint.style.cssText = 'padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);font-size:12px;color:#666;background:rgba(0,0,0,0.2);margin-bottom:4px;';
        hint.textContent = '🔒 Наберите 8000 🏆 на любом танке, чтобы получить уникальное звание';
        body.appendChild(hint);
        return;
    }

    // "Без звания" option
    const noneSelected = (current === 'none' || !current);
    const noneOpt = document.createElement('div');
    noneOpt.dataset.titleId = 'none';
    noneOpt.style.cssText = 'padding:8px 12px;border-radius:8px;border:2px solid ' + (noneSelected ? '#f1c40f' : 'rgba(255,255,255,0.1)') + ';cursor:pointer;margin-bottom:6px;font-size:13px;color:' + (noneSelected ? '#f1c40f' : '#888') + ';background:' + (noneSelected ? 'rgba(241,196,15,0.1)' : 'transparent') + ';transition:all 0.15s;';
    noneOpt.textContent = '— Без звания';
    noneOpt.onclick = () => _selectTitle('none');
    body.appendChild(noneOpt);

    // One card per unlocked title
    unlocked.forEach(tt => {
        const titleName = _getAtmosphericTitle(tt);
        if (!titleName) return;
        const titleColor = _getAtmosphericTitleColor(tt);
        const roadTitle = window.getTankRoadTitle?.(tt);
        const titleTank = roadTitle ? roadTitle.tank : tt;
        const tankDisplayName = (window.tankDescriptions && window.tankDescriptions[titleTank])
            ? window.tankDescriptions[titleTank].name : (window.mechDescriptions?.[titleTank]?.name || titleTank);
        const isSelected = (current === tt);
        const opt = document.createElement('div');
        opt.dataset.titleId = tt;
        opt.className = 'profile-title-option';
        opt.style.cssText = 'padding:8px 12px;border-radius:8px;border:2px solid ' + (isSelected ? titleColor : 'rgba(255,255,255,0.12)') + ';cursor:pointer;margin-bottom:6px;background:' + (isSelected ? titleColor + '22' : 'rgba(255,255,255,0.03)') + ';transition:all 0.15s;';
        const titleSource = COSMETIC_SHOP_TITLES[tt] ? 'Косметический магазин'
            : roadTitle ? 'Дорога мастерства · «' + escapeHtml(tankDisplayName) + '»'
                : 'Получено за 8000 🏆 на «' + escapeHtml(tankDisplayName) + '»';
        opt.innerHTML = (window.titleBadgeMarkup?.(tt, 42) || '') + '<div><div class="profile-title-name" style="font-size:14px;font-weight:700;color:' + (isSelected ? titleColor : '#fff') + ';text-shadow:' + (isSelected ? '0 0 8px ' + titleColor + '88' : 'none') + ';">«' + escapeHtml(titleName) + '»</div>' +
            '<div style="font-size:11px;color:#888;margin-top:2px;">' + titleSource + '</div></div>';
        opt.onclick = () => _selectTitle(tt);
        body.appendChild(opt);
    });
}
window._buildTitleSelect = _buildTitleSelect;

// Handle title selection in profile edit
let _profileEditTitleId = 'none';
function _selectTitle(titleId) {
    _profileEditTitleId = titleId;
    const section = document.getElementById('profileEditTitleSection');
    if (!section) return;
    // Update cards inside the collapsible body
    section.querySelectorAll('[data-title-id]').forEach(el => {
        const elId = el.dataset.titleId;
        const selected = (elId === titleId);
        const titleColor = (elId !== 'none') ? _getAtmosphericTitleColor(elId) : '#f1c40f';
        el.style.borderColor = selected ? titleColor : (elId === 'none' ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.12)');
        el.style.background = selected ? titleColor + '22' : (elId === 'none' ? 'transparent' : 'rgba(255,255,255,0.03)');
        if (elId === 'none') {
            el.style.color = selected ? '#f1c40f' : '#888';
        } else {
            const titleDiv = el.querySelector('.profile-title-name');
            if (titleDiv) {
                titleDiv.style.color = selected ? titleColor : '#fff';
                titleDiv.style.textShadow = selected ? '0 0 8px ' + titleColor + '88' : 'none';
            }
        }
    });
    // Update header label to reflect new selection
    const lbl = document.getElementById('titleCurrentLabel');
    if (lbl) {
        const newLabel = (titleId !== 'none' && _getAtmosphericTitle(titleId))
            ? '«' + _getAtmosphericTitle(titleId) + '»'
            : 'Без звания';
        const newColor = (titleId !== 'none') ? _getAtmosphericTitleColor(titleId) : '#888';
        lbl.textContent = newLabel;
        lbl.style.color = newColor;
    }
}
window._selectTitle = _selectTitle;

function openProfilesModal() {
    const modal = document.getElementById('profilesModal');
    if (!modal) return;
    renderProfilesList();
    modal.style.display = 'flex';
}

const profilesBtn = document.getElementById('profilesBtn');
if (profilesBtn) profilesBtn.addEventListener('click', openProfilesModal);

const profilesCloseBtn = document.getElementById('profilesCloseBtn');
if (profilesCloseBtn) profilesCloseBtn.addEventListener('click', () => {
    const modal = document.getElementById('profilesModal');
    if (modal) modal.style.display = 'none';
});

const profileCreateBtn = document.getElementById('profileCreateBtn');
if (profileCreateBtn) profileCreateBtn.addEventListener('click', () => openProfileEditModal('create', -1));

// Edit modal: Save
const profileEditSave = document.getElementById('profileEditSave');
if (profileEditSave) profileEditSave.addEventListener('click', () => {
    const nameVal = (document.getElementById('profileEditName').value || '').trim();
    if (!nameVal) { document.getElementById('profileEditName').focus(); return; }
    const finalAvatar = _profileEditAvatar;

    if (_profileEditIdx === -1) {
        // Create mode
        if (typeof saveProgress === 'function') saveProgress();
        window.createProfile(nameVal, finalAvatar, _profileEditBackground);
    } else {
        // Edit mode
        try { localStorage.setItem('playerTitle', _profileEditTitleId || 'none'); } catch(e) {}
        if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
        window.editProfile(_profileEditIdx, nameVal, finalAvatar, _profileEditBackground);
        document.getElementById('profileEditModal').style.display = 'none';
        renderProfilesList();
        // Update header name if editing active profile
        const nameEl = document.getElementById('activeProfileName');
        if (nameEl) nameEl.innerHTML = profileAvatarMarkup(finalAvatar, 38) + '<span>' + escapeHtml(window.getActiveProfileName ? window.getActiveProfileName() : '') + '</span>';
    }
});

// Edit modal: Cancel
const profileEditCancel = document.getElementById('profileEditCancel');
if (profileEditCancel) profileEditCancel.addEventListener('click', () => {
    document.getElementById('profileEditModal').style.display = 'none';
});

// Avatar buy panel
// ── Mobile modal close buttons (X) ─────────────────────────────────────────────
function _initMobileCloseButtons() {
    const excludeModals = ['mainMenu', 'mapEditorModal', 'containerFlowModal'];
    const closeActions = {
        tankDetailModal: 'tankDetailClose', meSettingsModal: 'meSettingsClose',
        meConfirmOverlay: 'meConfirmNo'
    };
    const modals = document.querySelectorAll('.modal-overlay');
    
    modals.forEach(modal => {
        // Skip excluded modals
        if (excludeModals.includes(modal.id)) return;
        
        // Find the inner box (either .modal-box or .container-flow-box)
        const modalBox = modal.querySelector('.modal-box, .container-flow-box');
        if (!modalBox) return;
        
        // Check if close button already exists
        if (modalBox.querySelector('.modal-close-btn')) return;
        
        // Create close button
        const closeBtn = document.createElement('button');
        closeBtn.className = 'modal-close-btn';
        closeBtn.innerHTML = '×';
        closeBtn.setAttribute('type', 'button');
        closeBtn.setAttribute('aria-label', 'Закрыть');
        
        // Add click handler to close modal
        closeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const action = modal.querySelector('[data-dialog-close]') || document.getElementById(closeActions[modal.id]);
            if (action) action.click();
            else modal.style.display = 'none';
        });
        
        // Prepend to modal-box
        modalBox.insertBefore(closeBtn, modalBox.firstChild);
    });
    
    // Update visibility based on mobile mode
    _updateMobileCloseButtons();
}

function _updateMobileCloseButtons() {
    const isMobile = !!window.deviceModeMobile || !!window.matchMedia?.('(pointer: coarse)').matches;
    const modals = document.querySelectorAll('.modal-overlay');
    
    modals.forEach(modal => {
        if (modal.id === 'mainMenu' || modal.classList.contains('compact-dialog')) return;
        
        const closeBtn = modal.querySelector('.modal-close-btn');
        const cancelBtn = modal.querySelector('[id*="Cancel"], [id*="Close"], .btn-secondary');
        
        // containerFlowModal: always hide close button
        if (modal.id === 'containerFlowModal') {
            if (closeBtn) closeBtn.style.display = 'none';
            return;
        }
        
        if (isMobile) {
            // Show close button (X), hide cancel button
            if (closeBtn) closeBtn.style.display = 'flex';
            if (cancelBtn) {
                cancelBtn.style.display = 'none';
            }
        } else {
            // Hide close button (X), show cancel button
            if (closeBtn) closeBtn.style.display = 'none';
            if (cancelBtn) cancelBtn.style.display = '';
        }
    });
}

function _updateMapEditorMobileCloseBtn() {
    const isMobile = !!window.deviceModeMobile || !!window.matchMedia?.('(pointer: coarse)').matches;
    const mobileBtn = document.getElementById('meCloseBtnMobile');
    const desktopBtn = document.getElementById('meCloseBtn');
    if (mobileBtn) mobileBtn.style.display = isMobile ? '' : 'none';
    if (desktopBtn) desktopBtn.style.display = isMobile ? 'none' : '';
}

document.addEventListener('DOMContentLoaded', () => {
    _initMobileCloseButtons();
    _updateMapEditorMobileCloseBtn();
    document.getElementById('meCloseBtnMobile')?.addEventListener('click', () => {
        const mapEditorModal = document.getElementById('mapEditorModal');
        if (mapEditorModal) mapEditorModal.style.display = 'none';
    });
});

// Update on mobile mode toggle
const originalSetModeMobile = (function() {
    return function(val) {
        window.deviceModeMobile = val;
        _updateMobileCloseButtons();
    };
})();

// Hook into settings modal close logic
(function() {
    const chkMobile = document.getElementById('settingMobile');
    if (chkMobile) {
        const origChange = chkMobile.onchange;
        chkMobile.onchange = function(e) {
            if (origChange) origChange.call(this, e);
            _updateMobileCloseButtons();
            _updateMapEditorMobileCloseBtn();
        };
    }
})();

// ── Delete confirmation modal ─────────────────────────────────────────────────
let _profileDeleteTargetIdx = -1;

function openProfileDeleteConfirm(idx, name) {
    _profileDeleteTargetIdx = idx;
    const msg = document.getElementById('profileDeleteMsg');
    if (msg) msg.textContent = 'Вы уверены, что хотите удалить профиль «' + name + '»?';
    const modal = document.getElementById('profileDeleteModal');
    if (modal) modal.style.display = 'flex';
}

const profileDeleteConfirmBtn = document.getElementById('profileDeleteConfirmBtn');
if (profileDeleteConfirmBtn) profileDeleteConfirmBtn.addEventListener('click', () => {
    document.getElementById('profileDeleteModal').style.display = 'none';
    if (_profileDeleteTargetIdx >= 0) {
        window.deleteProfile(_profileDeleteTargetIdx);
        _profileDeleteTargetIdx = -1;
    }
});

const profileDeleteCancelBtn = document.getElementById('profileDeleteCancelBtn');
if (profileDeleteCancelBtn) profileDeleteCancelBtn.addEventListener('click', () => {
    document.getElementById('profileDeleteModal').style.display = 'none';
    _profileDeleteTargetIdx = -1;
});

// Show active profile name + avatar in main menu header
(function _showActiveProfileName() {
    const header = document.querySelector('.menu-header');
    if (!header) return;
    const nameEl = document.createElement('div');
    nameEl.id = 'activeProfileName';
    nameEl.title = 'Сменить профиль';
    nameEl.onclick = openProfilesModal;
    const profiles = _profilesLoad() || [];
    const idx = _getActiveIdx();
    const prof = profiles[idx];
    const av = (prof && prof.avatar) || '🎮';
    const nm = (prof && prof.name) || 'Игрок';
    nameEl.innerHTML = profileAvatarMarkup(av, 38) + '<span>' + escapeHtml(nm) + '</span>';
    header.appendChild(nameEl);
})();
// ─────────────────────────────────────────────────────────────────────────────
