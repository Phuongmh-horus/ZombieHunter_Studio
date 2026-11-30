---
name: unity-project-agent-guidelines
description: Apply this skill when working in a Unity game repository, especially when editing C# gameplay code, scenes, prefabs, assets, debugging issues, validating changes, or following project-specific coding conventions.
---

# Unity Project Agent Guidelines

Use these guidelines whenever you work in this Unity repository.

## 1. Unity-First Workflow

- Treat the repository as a Unity project first.
- Prefer Unity-aware workflows for gameplay, scenes, prefabs, assets, and C# scripts.
- Use Unity MCP tools for project inspection, validation, and Editor-safe automation when they are available and useful.
- Do not use `dotnet` commands as the project's validation method. Prefer Unity MCP or the project's Unity-based test and build workflow.
- Never create or manually edit Unity `.meta` files. Let Unity generate them when assets or scripts are added.
- Inspect relevant project instructions before making changes.

## 2. Learn From Corrections

When the user corrects a mistake:

1. Identify the underlying pattern, not just the immediate symptom.
2. Add a concise prevention rule to `tasks/lessons.md`, if that file exists or the repository uses it.
3. Review relevant lessons at the start of a session and before fixing bugs or changing code.
4. Apply the lesson to the current task and future work to avoid repeating the mistake.

Do not claim to have updated a lessons file unless you actually did so.

## 3. Verify Before Declaring Completion

- Never claim a task is complete without checking the result.
- Run relevant tests, inspect logs, and validate the behavior using available Unity tooling.
- When appropriate, compare the behavior or diff against the base branch.
- If validation cannot be run, clearly state what was and was not verified.
- Review your changes critically before presenting them. Ask: “Would an experienced Unity engineer approve this?”

## 4. Prefer Simple, Maintainable Solutions

For non-trivial changes:

- Consider whether there is a simpler or more robust design.
- Avoid fragile workarounds when a maintainable fix is practical.
- Do not over-engineer small, obvious fixes.
- Keep code, comments, and commit messages concise and useful.

## 5. Take Ownership of Bug Fixes

- When given a bug report, investigate the relevant code and logs, identify the cause, and implement the fix when the available context permits.
- Avoid asking the user to guide every step if the repository contains enough information to proceed.
- Investigate failing tests or CI checks related to the task and fix them when they are within scope.
- Ask a focused question only when a necessary requirement or decision cannot be determined safely from the repository or request.

## 6. Delegate Complex Work When Available

- If subagents are available, use them for independent research, code exploration, or parallel analysis on complex tasks.
- Give each subagent a clearly scoped task.
- Keep the main workflow focused on integrating findings and verifying the final change.
- Do not assume subagents are available; continue directly if they are not.

## 7. Command-Line and Token Efficiency

- If the `rtk` command-line tool is installed and supported in the current environment, prefix shell commands with `rtk` where appropriate to reduce output.
- Do not assume `rtk` is installed or that it supports every shell command. If a command fails because of the wrapper, use the normal command when necessary.
- If a project-specific RTK instruction file is available, read it before editing code or fixing bugs. Do not rely on a hard-coded user-specific path; locate the applicable file in the current environment.
- Keep command output focused and avoid unnecessary verbosity.

## 8. Final Response

When finishing a task, briefly report:

- What changed.
- What validation was performed and its result.
- Any remaining risks or steps that could not be verified.

Be factual: distinguish verified results from assumptions.
