# Life Grid

"Guess my four": pick a home, ride, dinner and day off, send the covered card, friends guess each square.
Live at https://lifegrid.fandom-trivia.com. Self-contained Cloudflare Worker + D1; merging to main does **not** deploy it.

```
npm install && npm run db:local && npm run dev   # http://localhost:8798
npm test          # game rules
npm run e2e       # full loop against a running server (BASE_URL=... for production)
npm run db:remote && npm run deploy
npm run stats     # share rate, opens per shared card, K
```

Decision line after one week: K >= 0.5 continue, K < 0.3 stop, not before 300 finished cards.

Illustrations in `public/img/` were generated with Codex (gpt-6-luna) image generation: one 3x2 sheet per square, then sliced.
`src/options.js` shares are estimates. Options are stored by index, so never reorder them.
