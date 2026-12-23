// Exclusive league cosmetics never enter container or shop reward pools.
(() => {
    const backgrounds = [];
    const rules = [];
    const retiredCosmetics = [
        { id: 7, name: 'Титановая Лига', color: '#b7b0df' },
        { id: 8, name: 'Лига Легенд', color: '#f38b56' },
        { id: 9, name: 'Мифическая Лига', color: '#d787ed' }
    ];
    for (const league of [...TROPHY_LEAGUES, ...retiredCosmetics]) {
        if (!league.id) continue;
        const id = 'league-' + league.id;
        backgrounds.push(id);
        PROFILE_BACKGROUNDS[id] = league.name;
        const art = window.leagueBackgroundImage(league.id);
        rules.push(`.profile-bg--${id}{--unique-league-color:${league.color};--league-background:url("${art}")}`);
    }
    window.UNIQUE_LEAGUE_BACKGROUNDS = backgrounds;
    const style = document.createElement('style');
    style.textContent = rules.join('\n');
    document.head.appendChild(style);
    window.claimLeagueCosmetics = leagueId => {
        const league = TROPHY_LEAGUES.find(item => item.id === leagueId);
        if (!league?.id || trophies < league.base) return;
        _unlockAvatar('league:' + leagueId);
        const unlocks = _getBackgroundUnlocks();
        const id = 'league-' + leagueId;
        if (!unlocks.includes(id)) unlocks.push(id);
        gameStorage.setItem('tankBackgroundUnlocks', JSON.stringify(unlocks));
        window.showProgressionRewards([
            { title: 'УНИКАЛЬНАЯ ИКОНКА', label: league.name, leagueColor: league.color, art: window.leagueAvatarMarkup('league:' + leagueId, 150) },
            { title: 'УНИКАЛЬНЫЙ ФОН', label: league.name, leagueColor: league.color, background: true, art: `<div class="profile-background-option profile-bg--${id} unique-league-reveal"></div>` }
        ]);
    };
    // Older profiles already claimed one alpha at 10000; queue the two missing ones.
    window.applyLeagueCompensation = function() {
        if (gameStorage.getItem('megareAlphaRewardV2') !== 'true') {
            const index = trophyRoadRewards.findIndex(reward => reward.trophies === 10000 && reward.level === 'alpha');
            if (claimedRewards.includes(index)) {
                const leagueColor = TROPHY_LEAGUES.find(league => league.base === 10000).color;
                containerQueue.push({ type: 'alpha', leagueColor }, { type: 'alpha', leagueColor });
                gameStorage.setItem('pendingFreeContainers', JSON.stringify(containerQueue));
            }
            gameStorage.setItem('megareAlphaRewardV2', 'true');
            saveProgress();
        }
    };
    window.applyLeagueCompensation();
})();
