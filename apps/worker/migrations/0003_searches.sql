-- When someone last searched for the account, for the list on the homepage. It says nothing
-- about who did. NULL until then, so no account that is already stored appears in the list.
ALTER TABLE accounts ADD COLUMN searched_at TEXT;

CREATE INDEX accounts_searched ON accounts (fixture, searched_at) WHERE searched_at IS NOT NULL;
