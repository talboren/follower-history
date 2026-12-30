# Security

Please do not open a public issue for a security problem.

[Report it privately on GitHub](https://github.com/talboren/follower-history/security/advisories/new).
Say what an attacker could do and how to reproduce it. We will answer there, and credit you
if you wish.

Only the latest version on `main` gets fixes.

Of particular interest:

- Spending past the daily read budget, or using up another visitor's share
- Getting at a credential, such as the X API key
- Running code through a username, display name or link
- Seeing an account that was removed or withdrawn

Please test on your own copy. `pnpm dev` runs everything locally with sample data.

To have an X account removed from the site, use "Remove an account" in its footer
or email me@tal.bo.
