// Runs before the first paint so dark mode never flashes white. It is a file, not inline, to satisfy the content policy.
(function () {
  var dark = matchMedia('(prefers-color-scheme: dark)').matches
  try { var saved = localStorage.getItem('theme-mode'); if (saved) dark = saved === 'dark' } catch (e) {}
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  // The Android app, or the site installed on a home screen, should feel like an app and not like a page.
  if (window.DecantAndroid || matchMedia('(display-mode: standalone)').matches) document.documentElement.dataset.app = ''
  var app = 'app' in document.documentElement.dataset
  // Weak phones. The style and the screen changes read this.
  if (navigator.deviceMemory <= 4) document.documentElement.dataset.light = ''
  // Chrome 98 is the oldest that has all it needs. Say so instead of showing a broken app.
  if (!window.structuredClone) {
    document.documentElement.dataset.old = ''
    document.addEventListener('DOMContentLoaded', function () {
      document.getElementById('old').hidden = false
      if (!window.DecantAndroid) return
      document.getElementById('old-why').textContent = 'It uses a part of Android called “Android System WebView”, and the one on this phone is too old. The update is free and takes a minute.'
      document.getElementById('old-get').hidden = false
    })
  }
  // The same colors as --bar in app.css, which is not loaded yet.
  document.querySelector('meta[name=theme-color]').content = app ? (dark ? '#070c0b' : '#f2f7f5') : dark ? '#0e1513' : '#f8fbfa'
})()
