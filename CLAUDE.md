# Fuel Log

Phone-first fuel log: plain HTML, CSS and JavaScript, no build step. Features and structure are in `README.md`.

- Tests: `node --test`. Run them after every change.
- Calculations go in `js/core.js`, with a test.
- New English text needs its Malay translation in `js/i18n.js`.
- Changing the app means bumping the version in `sw.js`, `index.html` and `js/app.js`.
- Pushing to `main` publishes the site. Ask before pushing.
- `index.html` has a Content Security Policy: no inline scripts.
