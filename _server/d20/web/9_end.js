
// =====================================================================================================  START
let rsT = 0;
addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (S.screen === 'table' && TB && TB.st && !Combat.active()) { TB.lastArt = ''; Scene.set($('#artcv'), TB.st.art); } }, 250); });
addEventListener('pointerdown', () => ac(), { once: true });
window.D20 = { S, get TB() { return TB; }, Dice, Combat, api, renderBottom, openTable, workshop: heroWorkshop };   // a test hook for checking the page in a headless browser
boot();
</script>
</body>
</html>
