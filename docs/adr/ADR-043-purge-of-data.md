# ADR-043: Purge of data

- Status: Accepted (30 December 2026)
- Source: Architect
- Replaces / changes: REQ-064, permission "no delete"

## Decision
Owner may permanently purge a whole trip only after typing its name, an automatic backup, and a record in a separate purge_log. Individual approved financial rows are never hard-deleted.

## Rationale
You will create test trips and want to remove them. Keeps the no-silent-delete rule for real data.
