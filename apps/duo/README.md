# Duo Sync (双人同频)

Two strangers scan one code, answer seven taste questions and get a sync score based on how rare their shared answers are. The result page gives three things to keep talking about.
Live: https://duo.fandom-trivia.com. It is a separate Cloudflare Worker; the main Vercel site is not touched. Tracking: the `[Epic] Duo Sync` issue.

## Run
```bash
npm install
npm run db:local
npm run dev          # http://localhost:8799
npm test             # bank and scoring
npm run e2e          # two clients play a full game (needs dev running)
node test/bot.js 1234   # play against a bot: open a game in the browser first
```

## Deploy
Needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for the account that holds fandom-trivia.com.
```bash
npm run db:remote
npm run deploy
npm run stats        # the four one-week lines
```

## Editing the answers
`src/bank.js`: one `|`-separated list per question, most common first; `Name=alias;alias` adds spellings.
Shares are estimates from the list position until a question has 200 real answers.
Reordering or inserting answers changes their ids, so after launch only append.
