# Rare answer games (POC)

Four daily party games where the rarest *real* answer wins. One static Cloudflare Worker serves all four;
the first part of the host name picks the game. No database, no Worker code, no paid services.
Every page is `noindex` (meta tag, `X-Robots-Tag` header and `robots.txt`) while these are tests.

| Subdomain | Game | Hook | Why now |
|---|---|---|---|
| pair.fandom-trivia.com | Rare Pair 💞 | Play 5 love prompts, send the link to one person, see how many rare answers you share | Valentine's Day, Feb 14 |
| lunar.fandom-trivia.com | Lucky Rare 冷门红包 🧧 | Lunar New Year prompts in English and Chinese; answers accepted in either language | Year of the Goat starts Feb 6, 2027 |
| emoji.fandom-trivia.com | Emoji Outlier 🫥 | Answer each prompt with one emoji; it must fit, and rarer scores more | Any language, share card is pure emoji |
| longshot.fandom-trivia.com | Long Shot 2027 🎯 | New Year answers, then guess what share of players said the same; good guesses earn a bonus | New Year resolutions, January |

Locally any game opens with `?t=pair`, `?t=lunar`, `?t=emoji` or `?t=longshot`; an unknown host shows a chooser.

## Run
```bash
npm install
npm test          # scoring, matching, theme data, challenge links
npm run e2e       # plays all four games in jsdom, including a Rare Pair link sent and answered
npm run dev       # http://localhost:8800/?t=pair
```

## Deploy
Needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for the account that holds fandom-trivia.com.
```bash
npm run deploy    # creates the four custom domains on first deploy
```

## How scoring works
- Answers live in `public/themes/*.js`, one `|`-separated list per prompt, **most common first**.
  `Name~中文=alias;alias` adds a Chinese name and other spellings. Anything not on the list is refused.
- Shares are **estimates from list position** (a long-tail curve), not measured data. Points: 10% → 40, 1% → 80, 0.3% or rarer → 100.
- Long Shot adds up to 50 per round for guessing your own share (exact 50, 10x off 25, 100x off 0).
- Rare Pair uses the Duo Sync scoring: a shared answer is worth more the rarer it is.
- Rare Pair links carry only prompt and answer ids plus an optional first name (letters, digits and spaces, 20 characters).
- Nothing is sent to a server; progress and streaks are in `localStorage`.

## Next, if a game takes off
Count real answers (a D1 table like `apps/duo`) so shares become measured, and add more prompts so the daily draw stops repeating.
