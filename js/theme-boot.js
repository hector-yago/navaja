// Aplica el tema guardado antes de pintar, para evitar parpadeos.
try {
  const theme = localStorage.getItem('navaja-theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch (error) {
  console.warn(error);
}
