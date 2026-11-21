---
description: Implement a task with autonomous validation and bounded independent review
argument-hint: "<task and acceptance criteria>"
---
Implement this task: $ARGUMENTS

Identify the acceptance criteria and integration needs; do not omit requirements. Implement and run proportionate targeted automated checks. Verify real user interactions, API behavior, or persistence as applicable and available. For substantial work, have a fresh read-only reviewer examine the original requirements and changed files for missing functionality, bugs, regressions, security, and tests. Fix actionable findings and re-run affected checks; re-review when warranted, with a maximum of three review/fix rounds. Use background agents only for independent work, and collect necessary results before finishing.

Do not ask about routine decisions. Escalate genuine ambiguity, sensitive or destructive actions, missing access, and unresolved blockers. Never read sensitive information, create project-level AGENTS.md files, or commit without explicit authorization. Report what was implemented, what was actually verified, review findings and fixes, and anything incomplete or unverified. Do not call incomplete work complete.
