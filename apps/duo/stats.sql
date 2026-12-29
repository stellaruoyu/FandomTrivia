-- The four one-week lines. "starter" = the player who opened the room, "joiner" = the one who scanned.
SELECT
  COUNT(DISTINCT CASE WHEN name='created' THEN room || ':' || at END) AS games_opened,
  ROUND(1.0 * SUM(name='joined') / NULLIF(SUM(name='created'),0), 2) AS second_player_joined,
  ROUND(1.0 * SUM(name='finished') / NULLIF(SUM(name='joined'),0), 2) AS finished_after_join,
  ROUND(1.0 * (SELECT COUNT(DISTINCT player || room) FROM events WHERE name IN ('replay','share'))
        / NULLIF(2 * SUM(name='finished'),0), 2) AS replay_or_share,
  ROUND((1.0 * SUM(name='created') / NULLIF(COUNT(DISTINCT CASE WHEN name='created' THEN player END),0))
        * (1.0 * SUM(name='joined' AND is_return=0) / NULLIF(SUM(name='created'),0)), 2) AS k
FROM events;
