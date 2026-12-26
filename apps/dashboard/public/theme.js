// Runs before the first paint so a saved theme never flashes. A file, not inline: the CSP blocks inline scripts.
try {
  const theme = localStorage.getItem('fs_theme');
  if (theme) document.documentElement.dataset.theme = theme;
} catch { /* storage blocked: follow the system */ }
