---
name: wt
description: Use the wt CLI for Git worktree creation, listing, navigation, removal, and pruning. Load before managing worktrees; do not create them in arbitrary directories or bypass wt with raw Git commands.
---

# Git worktrees

## Rules

- Use `wt` for worktree management. Do not create worktrees unless requested.
- Run commands from the intended repository or one of its worktrees. Run `wt ls` before creating or removing a worktree; reuse an existing worktree for the requested branch when appropriate.
- Default root: `~/worktrees`; respect an existing `WT_ROOT`. Do not override it to pick an arbitrary location.
- Layout: `<root>/<main-checkout-folder>/<branch-with-slashes-replaced-by-hyphens>`. For example, `feature/login` becomes `~/worktrees/<repo>/feature-login`.
- Never run `git worktree add` or `git worktree remove` directly, manually move a worktree, or delete its directory unless explicitly instructed to bypass `wt`.
- If `wt` is unavailable or refuses an operation, report the problem. Do not silently fall back to raw Git, another worktree manager, force flags, or a different location.
- Use `wt --help` for the installed CLI's syntax; do not assume flags from other tools named `wt` exist.

## Commands

- `wt ls`: list this repository's worktrees, branches, and uncommitted/unpushed counts.
- `wt new <branch> [base]`: create and open a worktree. Existing local branches are reused; an existing `origin/<branch>` is tracked when no base is supplied. For a new branch without an explicit base, `wt` fetches the default branch identified by `origin/HEAD`; if fetching fails it warns and uses the local remote-tracking ref. If `origin/HEAD` is unavailable, it uses `HEAD`. Supply `[base]` only when requested or required by the task, not by guessing a default branch name.
- `wt go <name>`: open an existing worktree in Rex, or print its path outside Rex. Names can be a branch or folder name; resolve ambiguity rather than guessing.
- `wt go --focus <name>`: also focus the Rex tab. Use only when requested.
- `wt rm <name>`: remove a clean, fully pushed worktree. Run from outside the target worktree. It refuses the main checkout, the current working directory or its ancestors, dirty worktrees, unpushed commits, and failed status checks. It attempts to delete the branch with Git's merged-branch safety check; otherwise it keeps the branch.
- `wt prune`: forget Git worktree records whose directories are already missing. It is not a way to delete existing worktrees.
- `wt ui [dir]`: interactive manager. Prefer noninteractive commands for agent work.

Do not commit, stash, push, discard changes, or force-delete a retained branch just to satisfy removal checks without permission.

## Paths and Rex

- Outside Rex, `wt new` and `wt go` print the selected path; they do not change the calling shell's directory. To switch explicitly outside Rex: `cd "$(wt go NAME)"`.
- Inside Rex, `wt new` and `wt go` open or reuse a background tab named `wt:<repo>/<worktree>`; the main checkout uses its branch in the label. They do not print a path for command substitution or change the agent's working directory. Do not use `cd "$(wt go NAME)"` inside Rex.
- Use read-only `git worktree list --porcelain` when an exact path is needed; do not infer it from a tab title. Run subsequent file operations and commands in the selected worktree explicitly.
- `wt rm` can close the matching Rex tab. Ask before removing a worktree whose tab contains another agent, and never close your own agent pane. Read the `rex` skill before any direct Rex operations.
