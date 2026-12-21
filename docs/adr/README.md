# Architecture Decision Records

MADR-style, one file per decision, numbered `NNNN-slug.md`. Never edit an accepted ADR's decision: supersede it with a new one and update the status.

| # | Title | Status |
|---|---|---|
| [0001](0001-monorepo-layout.md) | Monorepo layout | accepted |
| [0002](0002-expo-frontend.md) | Expo frontend | accepted |
| [0003](0003-axum-backend.md) | Axum backend | accepted |
| [0004](0004-postgres-sqlx.md) | PostgreSQL with sqlx | accepted |
| [0005](0005-testing-strategy.md) | Testing strategy | accepted |
| [0006](0006-moon-github-actions-docker.md) | moon, GitHub Actions, Docker | accepted |
| [0007](0007-rest-openapi.md) | REST + OpenAPI | accepted |
| [0008](0008-authentication.md) | Authentication | superseded by 0014 |
| [0009](0009-deployment.md) | Deployment | proposed |
| [0010](0010-test-layout.md) | Root tests/ by type | superseded by 0011 |
| [0011](0011-tests-beside-source.md) | Tests beside source | accepted |
| [0012](0012-integration-and-e2e-tests.md) | Integration and e2e tests | accepted |
| [0013](0013-ci-via-moon-template.md) | CI via moon template | accepted |
| [0014](0014-supabase-auth.md) | Supabase Auth for sign-in | accepted |
| [0015](0015-tilt-for-local-dev.md) | Tilt for local dev | accepted |
| [0016](0016-session-results-jsonb-per-game-crates.md) | Session Results as JSONB, one crate per Game | accepted |
| [0017](0017-game-data-in-json-files.md) | Game data in a JSON file per Game crate | accepted |
| [0018](0018-server-driven-game-forms.md) | Game forms and Result text described by the backend | accepted |
| [0019](0019-symmetric-friends-without-consent.md) | Friends are symmetric and need no acceptance | accepted |
| [0020](0020-live-updates-websocket-listen-notify.md) | Live updates: WebSocket signals, sent by the database with NOTIFY | accepted |
| [0021](0021-groups-linked-players-and-surviving-sessions.md) | Groups: Players linked to members, renamed in place, and Sessions that outlive their recorder | accepted |
| [0022](0022-stats-from-the-form-and-self-linking.md) | Stats computed on the server from each Game's form, and Players linked to their recorder outside Groups | accepted |
