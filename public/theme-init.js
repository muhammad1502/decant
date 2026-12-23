// Runs before the first paint so dark mode never flashes white. It is a file, not inline, to satisfy the content policy.
(function () {
  var dark = matchMedia('(prefers-color-scheme: dark)').matches
  try { var saved = localStorage.getItem('theme-mode'); if (saved) dark = saved === 'dark' } catch (e) {}
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  if (dark) document.querySelector('meta[name=theme-color]').content = '#0e1513'
})()
