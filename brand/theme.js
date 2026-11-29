// Applies the saved appearance before first paint (same preference as the app).
try {
  var r = document.documentElement, s = localStorage.getItem('spill.scheme') || 'system';
  if (s === 'dark' || (s === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) r.dataset.dark = '';
} catch (e) {}
