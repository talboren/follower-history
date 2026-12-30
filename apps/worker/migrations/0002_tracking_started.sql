-- Tracking starts at an account's first live reading. It used to be stamped when that
-- reading was saved, a moment later, so the reading looked like an earlier count.
-- A saved reading is never more than seconds old, and earlier counts are at least hours
-- old, so one minute tells them apart. Running this again changes nothing.
UPDATE accounts SET tracking_started_at = first.at
FROM (
  SELECT a.id, MIN(o.at) AS at
  FROM accounts a JOIN observations o ON o.account_id = a.id
  WHERE o.at < a.tracking_started_at
    AND o.at >= strftime('%Y-%m-%dT%H:%M:%fZ', a.tracking_started_at, '-1 minute')
  GROUP BY a.id
) AS first
WHERE accounts.id = first.id;
