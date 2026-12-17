(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    let choice = null;
    try {
      choice = localStorage.getItem('clickflowTheme');
    } catch {}
    document.documentElement.classList.toggle('dark', choice === 'dark' || (choice !== 'light' && system.matches));
    globalThis.chrome?.storage?.local.set({ clickflowTheme: choice ?? 'system' });
  };
  apply();
  system.addEventListener('change', apply);
  addEventListener('storage', (event) => {
    if (event.key === null || event.key === 'clickflowTheme') apply();
  });
})();
