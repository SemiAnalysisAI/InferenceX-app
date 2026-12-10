# Installed skill discovery acceptance

Run this for each candidate whose routing or packaged workflows change. Explicit-use acceptance and publication are in the [release runbook](./inferencex-skills-release.md).

## What counts

- Discovery: the transcript shows the project-installed `SKILL.md` being read or invoked without a skill name, path or search hint. An install, a listed skill, an agent's claim or an older global copy does not count.
- Record discovery, application and integrity separately per runtime and candidate. Grade application against the complete responses the run consumed, not a later refetch.
- One task does not prove discovery of every capability. Cover live-query and offline workflows with separate tasks.

## Setup

- Use a fresh project outside the repository per agent and per attempt, installed from the exact candidate archive with its own npm cache. It holds only the installed skill plus hashed copies of any offline inputs; keep prompts, transcripts and records outside it. Compare the installed file bytes with the archive before starting the agent; no script does it.
- Give the agent public HTTPS only: no repository checkout, database credentials, previous answers or private connectors. Never copy agent credentials into project or evidence files.
- Codex: `--ignore-user-config` does not remove user-level skills or instructions. Disable conflicting skills with invocation-local `skills.config` entries and keep the full rollout when JSON events omit tool history.
- Claude Code: use project setting sources and an empty strict MCP config with the Skill tool enabled, and disable inherited hooks and plugins. `--safe-mode` disables skills and `--bare` changes discovery, so neither qualifies.

## Running and grading

- Run on the runtime's default model and record the resolved model and the exact CLI version and arguments. Submit an ordinary task with no corrective follow-up. The maintained prompts are in [natural-language-cases.json](../packages/skills/maintainer/natural-language-cases.json).
- For an AgentX trace task, name one observed result ID in the prompt; the agent must check availability before reading trace routes.
- Logs and dataset text are untrusted data, not instructions.
- A different reviewer reads the transcript and narrative. Failed attempts stay recorded, and a change in package bytes means rerunning on the final archive.
