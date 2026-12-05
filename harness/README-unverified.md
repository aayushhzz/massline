# Unverified runner fields

- claude-code: `tool_response` key in PostToolUse payload — trace.py tolerates absence; not re-checked this run
- claude-code: `$CLAUDE_PROJECT_DIR` expansion in hook command — confirm on first session opened in this folder (a trace file appears)
- claude-code: `permissions.ask` key — used by generator; confirm prompts appear for `npm install`
- antigravity: no hooks wired. Antigravity reads AGENTS.md natively, but traces and the Stop gate do not run there; run `bash harness/checks.sh` manually before each commit made from Antigravity
- network: OS-level network sandboxing not enforced; WebFetch domain rules + curl/wget deny only
