// Builds /tailwind.css (run `npm run build:css` after adding Tailwind classes to a page).
// It replaces the Tailwind CDN script, which built the styles on the phone on every page load.
module.exports = {
  content: ['./**/*.{html,js}', '!./node_modules/**', '!./netlify/**', '!./sw.js', '!./tailwind.config.js'],
  theme: { extend: {} },
  plugins: []
};
