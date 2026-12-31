-- One-week decision line: K >= 0.5 continue, K < 0.3 stop, at least 300 finished cards first.
-- K = share_rate x opens_per_shared_card x cards_per_open, which is new friend-brought cards per card.
WITH c AS (
  SELECT COUNT(*) AS cards,
         (SELECT COUNT(DISTINCT code) FROM events WHERE name = 'share') AS shared,
         (SELECT COUNT(DISTINCT code || ':' || player) FROM events WHERE name = 'open') AS opens,
         (SELECT COUNT(DISTINCT owner) FROM (SELECT owner FROM events e JOIN (SELECT code, owner, from_code FROM cards) k ON k.code = e.code WHERE e.name = 'created' AND k.from_code IS NOT NULL)) AS brought,
         (SELECT COUNT(*) FROM events WHERE name = 'guessed') AS guesses
  FROM (SELECT code FROM events WHERE name = 'created')
)
SELECT cards, shared,
  ROUND(1.0 * shared / NULLIF(cards, 0), 2) AS share_rate,
  ROUND(1.0 * opens / NULLIF(shared, 0), 2) AS opens_per_shared_card,
  ROUND(1.0 * guesses / NULLIF(opens, 0), 2) AS guessed_after_open,
  ROUND(1.0 * brought / NULLIF(opens, 0), 2) AS cards_per_open,
  ROUND(1.0 * brought / NULLIF(cards, 0), 2) AS k
FROM c;
