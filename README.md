# dotfiles

Source of truth for my macOS and Linux development environment. Homebrew installs
packages; GNU Stow links their configuration into `$HOME`.

This records package choices and configuration, not a byte-for-byte machine image.
Homebrew installs current releases. Neovim plugins are pinned in `lazy-lock.json`.
Accounts, credentials, personal notes, and project-specific runtimes are separate.

## Platforms and prerequisites

- **macOS, Apple Silicon:** Homebrew at `/opt/homebrew`.
- **macOS, Intel:** Homebrew at `/usr/local`.
- **Linux:** Homebrew normally at `/home/linuxbrew/.linuxbrew`. The CLI setup is
  shared; macOS applications are excluded. UniFi Endpoint Desktop is installed
  separately on supported x86_64 Linux systems. Debian/Ubuntu prerequisites are below.
- **Windows:** not supported. WSL is not separately validated.

These are the intended targets, not a claim that every change has been tested on
fresh installations of each OS.

Before cloning:

```bash
# macOS: install Command Line Tools, then wait for installation to finish.
xcode-select --install
```

```bash
# Debian/Ubuntu: Homebrew and Git prerequisites.
sudo apt-get update
sudo apt-get install -y build-essential procps curl file git
```

Other Linux distributions need equivalent build tools. Use a normal user account,
not root, with sudo access and internet access. Homebrew installation runs
non-interactively; resolve any sudo or developer-tool prerequisites it reports.
The shell configuration expects the `en_US.UTF-8` locale to be available.

## Install

```bash
git clone https://github.com/bensincs/dotfile.git "$HOME/dotfiles"
cd "$HOME/dotfiles"
./bootstrap.sh
```

The repository may live elsewhere: bootstrap explicitly targets `$HOME`.
It performs these steps:

1. Find or install Homebrew and load its environment.
2. Trust the Brewfile's third-party taps and install/update its dependencies.
3. Create real directories for Pi and Copilot runtime state.
4. Check **all** Stow packages for conflicts before changing links.
5. Install the stable Rust toolchain if missing, build the Rust CLI tools from
   source, and install their executables into `~/.local/bin/`.
6. Link the Stow packages to `$HOME`.
7. Install Azure CLI with `uv tool` if `az` is missing (macOS and Linux).
8. Install the Rex CLI with its official installer if `rex` is missing (Linux only).
9. Restore the Neovim plugin versions from `lazy-lock.json`.
10. Set up Tailscale: open the macOS app if disconnected or start the Linux system
    service. Connecting on Linux is manual.
11. Install official UniFi Endpoint Desktop on supported x86_64 Linux systems if
    its native package is not already installed (sudo required).

Rerunning bootstrap reapplies configuration and may upgrade packages. It does not
back up or overwrite conflicting dotfiles, change your login shell, or install
every language runtime. Tailscale setup may prompt for sudo, macOS permissions,
and browser sign-in; other service sign-ins remain manual. Neovim installs language
servers and Treesitter parsers on demand; those downloads are not all completed
by bootstrap.

### Rex

On Linux, bootstrap installs the Rex CLI when `rex` is missing using:

```bash
curl -fsSL https://pkgs.superlogical.com/rex/install.sh | sh
```

On both platforms, bootstrap then runs `rex terminfo setup`. It installs Rex's
`xterm-rex` terminal type in `~/.terminfo`, writes an ssh guard to
`~/.config/rex/ssh_config` (generated per machine and gitignored), and adds one `Include`
line to the top of `~/.ssh/config` so ssh sends `xterm-256color` to hosts
without `xterm-rex`. Check with `rex terminfo status`.

The macOS client configuration in `rex/` is not stowed on Linux.

#### Terminal client (macOS)

Install Rex Beta manually; it is not installed by the Brewfile. Bootstrap stows
`rex/` alongside Kitty on macOS and leaves Kitty unchanged. To link just Rex:

```bash
stow --target="$HOME" --simulate --verbose rex
stow --target="$HOME" rex
rex config reload
```

In Rex's command palette, run **Apply Kitty Style**. This imports the
repo-managed Solarized Dark palette and sets JetBrainsMono Nerd Font Mono at
13 pt, 8 pt padding, a left sidebar, a steady bar cursor, and copy-on-selection.
Install the font from the Brewfile if it is missing. Text color remapping,
contrast adjustment, and Display P3 are disabled to preserve application colors.

Appearance settings are stored by Rex, not loaded automatically from `init.lua`.
Run **Apply Kitty Style** again after changing the theme or style action.
Alternatively, with Rex's Remote Control explicitly enabled, run
`rex do kitty_style` (use `-C CLIENT` before `do` if several apps are connected).
No account state or application preferences are committed.

Rex uses Ctrl+A as a leader: then V splits right, H splits below, T opens a
new tab, X closes the focused pane, P opens the command palette, N opens the
notes pad as a popup (Ctrl+N appends the clipboard first), W opens the
worktree manager (`wt ui`), A picks an Azure subscription (`azctx`),
K switches kubectl context, M opens `btm`
system monitoring, and arrow keys
focus the pane in that direction. Ctrl+A twice sends a literal Ctrl+A to the
terminal. Cmd pane/tab management shortcuts are disabled.

Shell editing, clipboard, and font-size shortcuts still match Kitty. Cmd+0–9
send the same explicit CSI-u sequences for Pi model shortcuts, replacing Rex's
default tab-selection and font-reset bindings. Rex does not document equivalents
for Kitty's exact 95% opacity, blur radius, per-tab colors, or window geometry;
those remain under Rex's own UI behavior. The macOS client style is not applied
to Linux servers.

### Shared agent skills

The `agents/` Stow package links the entire `.agents/` directory on macOS and
Linux. Skills live at `~/.agents/skills/`, shared by Pi and other agents that
support this location. This includes the former Pi-only skills and Rex's official
skill. The Rex skill reads its guide from the installed Rex CLI; no separate
skill installation is needed, but the CLI must be installed before using it.
The shared `wt` skill documents worktree layout, CLI safety checks, and Rex tab
behavior. Pi's global instructions require it before worktree changes and direct
agents to use `wt` rather than arbitrary directories or raw Git mutations.

Back up an existing `~/.agents/` directory before linking, following the recovery
instructions below. When migrating from the old Pi-only layout, remove only the
old Stow-owned `~/.pi/agent/skills` symlink, never a real skills directory.

```bash
stow --target="$HOME" --simulate --verbose agents
stow --target="$HOME" agents
```

Run `/reload` in Pi to discover the shared skills. Changes under `~/.agents/`
now land in this repo; review them before committing.

The `narrated-demo` skill requires Node.js 22+ and FFmpeg. Its own setup script
installs the pinned Excalidraw CLI and recording dependencies into
`~/.cache/narrated-demo`, not globally. After updating an existing runtime, run
`~/.agents/skills/narrated-demo/scripts/setup.sh --runtime-only`; this does not
change Azure resources. Full-screen sketches render offline, and local image/video
clips can be reused under narration. See the skill for Azure Speech setup.

### Rust CLI tools

`tools/` is a Cargo workspace, not a Stow package. It currently contains the
Rust `kctx` and `azctx` context pickers and the `wt` worktree CLI/TUI. Bootstrap remains Bash;
`n` and `diffwatch` are executable Bash scripts stowed into `~/.local/bin/`.
Bootstrap calls `scripts/install-rust-tools.sh` after Brew Bundle and the Stow
conflict check, before linking the updated shell configuration.

The installer locates Rustup without loading interactive shell configuration,
installs the stable toolchain with the minimal profile only when missing, and
builds with `rustup run stable cargo build --release --locked --workspace`.
It preserves an existing default toolchain and does not update an already
installed stable toolchain. Initial toolchain/crate downloads require internet.
Later bootstrap runs rebuild changed sources using Cargo's cache.

- Executables: `~/.local/bin/azctx`, `~/.local/bin/kctx`, and `~/.local/bin/wt`
  (ordinary files, not Stow links).
- Build artifacts: `~/.cache/dotfiles/rust-target/`; `XDG_CACHE_HOME` is respected.
- Installation fingerprints: `~/.local/state/dotfiles/rust-tools/`;
  `XDG_STATE_HOME` is respected.
- Git contains source, manifests and `Cargo.lock`, never compiled executables.
  Local `tools/target/` builds are gitignored too.

Successful builds replace managed executables atomically. A failed build leaves
the old executable intact. The installer refuses unrelated existing executables,
symlinks, or binaries modified since installation; back up the reported file
outside the repository before rerunning. Do not delete installation fingerprints
while keeping the binaries: without them the installer cannot prove ownership.
`~/.local` and `~/.local/bin` must be real directories, not Stow-folded links.

To rebuild/install just these tools without running package or account setup:

```bash
./scripts/install-rust-tools.sh
```

Zsh finds `wt`, `kctx`, `azctx`, `n`, and `diffwatch` through the existing `~/.local/bin`
PATH entry. None has a shell function or alias wrapper. The Rex Ctrl+A, K popup
uses `~/.local/bin/kctx` directly, and the notes popup uses `~/.local/bin/n`.
When stowing Zsh without bootstrap on a fresh home, create `~/.local/bin` first
so Stow links the scripts individually rather than folding that directory.
The binary still calls the existing `kubectl` CLI; it does not use a new
Kubernetes client or change your account setup. Outside a full bootstrap,
rebuild/install before loading the updated shell configuration.

Outside Rex, `wt new`, `wt go`, and `wt ui` print the selected path; they do not
change the calling shell's directory. To change directory explicitly, use
`cd "$(wt go NAME)"` outside Rex. Old shells retain removed functions until you
start a new shell or run `unfunction wt kctx n diffwatch 2>/dev/null`.
The CLI and TUI share Git parsing and safety checks: removal refuses the main
checkout, the current directory, dirty worktrees, unpushed commits, and failed
status checks. Git performs the final removal without `--force`. Status loading
uses eight background workers; old refresh results are ignored. The Rex Ctrl+A,
W popup invokes `~/.local/bin/wt ui` directly. Rex window IDs are resolved fresh;
ambiguous labels are refused and the invoking window is never closed.

### Existing dotfiles and recovery

Stow refuses to replace ordinary files, directories with conflicting contents, or
links owned by another checkout. Bootstrap prints the conflicting paths and exits
before linking any packages. Homebrew installation and state-directory creation
may already have happened. A later Rust build failure also stops before linking;
previously installed executables remain available.

Review and move **only the reported conflicts** outside this repository. For
example, if an existing `.zshrc` conflicts:

```bash
backup="$HOME/dotfiles-backup/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup"
mv "$HOME/.zshrc" "$backup/.zshrc"
./bootstrap.sh
```

Keep the backup until you have migrated any settings you need. Do not use
`stow --adopt`: it can replace the repository's files with machine-local content,
including secrets. For links owned by an older checkout, unstow from that checkout
first rather than deleting the checkout while its links are still active.

To undo the Zsh links and restore that backup:

```bash
cd "$HOME/dotfiles"
stow --target="$HOME" --delete zsh
mv "$backup/.zshrc" "$HOME/.zshrc"
```

Unstowing removes links, not Homebrew packages or application state. Moving the
checkout also breaks its links: unstow before moving it, then restow afterward.

## Finish setting up the machine

### Shell and local settings

Load Homebrew in the calling shell first (bootstrap runs in a child process),
then start Zsh. This also makes a newly installed Linux Zsh discoverable:

```bash
if ! command -v brew >/dev/null 2>&1; then
  for brew_bin in /opt/homebrew/bin/brew /usr/local/bin/brew /home/linuxbrew/.linuxbrew/bin/brew; do
    if [ -x "$brew_bin" ]; then eval "$("$brew_bin" shellenv)"; break; fi
  done
else
  eval "$(brew shellenv)"
fi
exec zsh -l
```

Linux installs Zsh through Homebrew; macOS uses the included Zsh. Bootstrap does
not change the account's default shell. To make the currently selected Zsh the
login shell, register its path if necessary, then use `chsh`:

```bash
zsh_path="$(command -v zsh)"
/usr/bin/grep -qxF "$zsh_path" /etc/shells || printf '%s\n' "$zsh_path" | sudo tee -a /etc/shells
chsh -s "$zsh_path"
```

Log out and back in for the account change to take effect. On managed machines,
follow the administrator's shell policy instead.

Machine-specific settings and secrets belong in these files, **not this repo**:

- `~/.zshenv.local`: environment needed by interactive and non-interactive Zsh.
- `~/.zshrc.local`: interactive-only overrides.

Both are sourced last in their respective startup files and are gitignored.
Per-project `.me/` and `.local/` directories are also globally ignored. Already
tracked files remain tracked; these rules only hide untracked content.
Create private files before adding values:

```bash
(umask 077; touch "$HOME/.zshenv.local" "$HOME/.zshrc.local")
chmod 600 "$HOME/.zshenv.local" "$HOME/.zshrc.local"
nvim "$HOME/.zshenv.local"
```

The shared PATH preserves inherited entries and adds Homebrew, `~/.local/bin`,
Cargo tools, asdf shims, and Homebrew rustup proxies. Shell history is stored in
`~/.zsh_history`. Git uses Neovim as its editor on both platforms. VS Code Insiders
is installed on macOS, where `code` aliases `code-insiders` when available. On
Linux it is optional: install it using Microsoft's instructions if wanted.

### Runtimes

Homebrew Node runs global CLI tools. Use fnm for project Node versions:

```bash
fnm install --lts --use
fnm default "$(fnm current)"
```

Project `.node-version` / `.nvmrc` files take precedence when switching directories.
Bootstrap installs stable for the Rust CLI tools. To also make it your default
for projects and add development components:

```bash
rustup default stable
rustup component add clippy rustfmt rust-analyzer
```

The rustup proxies come before Homebrew's own `rust`, which other formulae need to
build, so `cargo` uses the toolchain that a project's `rust-toolchain.toml` names.
`protobuf` supplies `protoc` for crates that compile protobuf definitions.

For Python projects use `uv sync` and `uv run`; uv manages their environments.
For asdf projects, install the project's required plugins, then run `asdf install`
from the directory containing `.tool-versions`. No global asdf runtimes or plugins
are selected by this repository.

The SDKMAN loader is optional. Bootstrap does not install SDKMAN or any JVM SDKs;
if needed, install it following <https://sdkman.io/install> and record project
requirements separately.

### Tailscale: private access between devices

Run `./bootstrap.sh` on each device. The Brewfile selects the platform's package,
and bootstrap handles startup. Connecting and signing in on Linux is a manual step.

- **macOS (currently requires macOS 13+):** installs the official app and opens it
  if disconnected. Approve the VPN/network extension permissions and sign in.
  Enable launch at login in the app. Do not also install the Homebrew
  `tailscale` formula. If the App Store version is already installed, follow
  [Tailscale's migration guidance](https://tailscale.com/kb/1065/macos-variants)
  before running bootstrap instead of installing a second copy.
- **Linux (systemd required):** installs the CLI/daemon and uses sudo to start
  Homebrew's persistent system service. Bootstrap waits for the daemon but does
  not run `tailscale up`. Connect manually with `sudo tailscale up` and open the
  printed login URL to finish sign-in. Do not also run a separate distro-managed
  `tailscaled` service.

Reruns leave an existing connection and its Tailscale preferences unchanged.
Device identity, keys, and service state stay local, outside Git; no Stow package
or committed authentication key is needed.

Repeat sign-in on every Mac and Linux device you want to reach. Approve devices
in the [admin console](https://login.tailscale.com/admin/machines) if your tailnet
requires it. Enable MagicDNS in the console's DNS settings to use device names.

Once connected, on either platform:

```bash
tailscale status
tailscale ip -4
# Replace home-linux with the destination's name from tailscale status.
tailscale ping home-linux
ssh your-linux-user@home-linux
```

Tailscale provides a private network, not an SSH server. For incoming SSH, enable
**System Settings → General → Sharing → Remote Login** on macOS, or install and
enable your distribution's OpenSSH server on Linux. Normal SSH users, keys, and
host-key checks still apply; Tailscale SSH is not enabled by these steps.
Other services (web apps, Screen Sharing, etc.) must also be enabled and listening
on an address reachable over Tailscale, not just `127.0.0.1`.

Both devices must be online, awake, and connected to Tailscale. Tailnet access
rules and host firewalls must allow the connection. Devices on the same tailnet
are not necessarily all authorized to access each other. No router port
forwarding, exit node, or subnet router is needed for direct access between
enrolled devices.

### UniFi Endpoint Desktop (Linux)

Bootstrap calls `scripts/install-unifi-endpoint.sh` on Linux. It downloads the
latest stable official [UniFi Endpoint Desktop](https://www.ui.com/download/app/endpoint-desktop)
package over HTTPS using Ubiquiti's release redirect endpoint, then installs with
`sudo apt-get install -y` (DEB) or `sudo dnf install -y` / `sudo yum install -y`
(RPM), allowing the native package manager to resolve dependencies. It requires
`curl`, sudo access, and working distro repositories; dependency or download
failures stop bootstrap. It does not add repositories or refresh package indexes.

Only Linux x86_64 is supported. Other operating systems, architectures, and systems
without these package managers are explicitly skipped. Distribution/version
compatibility still depends on the vendor package and available dependencies.
macOS setup is unchanged. An installed `unifi-endpoint` package is skipped, not
upgraded; a removed DEB with only configuration files remaining is not skipped.

The helper does not explicitly start/stop services, change network settings, or
enroll devices. **The vendor package's installation scripts may install/start
background components and make system changes.** Review the vendor requirements
before running bootstrap. Open the desktop app in a graphical Linux session and
complete sign-in/enrollment manually. Installing on a headless/SSH-only host does
not provide a usable desktop GUI or complete enrollment.

To run only this installer (it downloads and installs, not a dry run):

```bash
./scripts/install-unifi-endpoint.sh
```

### Accounts and authentication

These are manual, per-machine steps. Do not copy their tokens into the repo.

- **GitHub:** run `gh auth login`, then `gh auth status`. Shared Git credentials
  use `gh` from PATH. Avoid replacing them with machine-specific absolute paths;
  commands such as `gh auth setup-git` may rewrite the symlinked `.gitconfig`.
- **Azure:** bootstrap installs Azure CLI through `uv tool` on macOS and Linux
  when `az` is missing; existing installations are reused. Run `az login`, then
  `az account set --subscription "Subscription Name"` if needed.
- **Cloudflare:** run `wrangler login` when using Wrangler.
- **Pi:** start `pi`, then use `/login` for the configured GitHub Copilot provider.
  Model defaults and Cmd+digit bindings live in `pi/.pi/agent/`; available models
  depend on the account. Use `/model` if a configured model is unavailable.
- **Work IQ:** complete Microsoft's first-run EULA/consent and sign-in flow; see
  <https://github.com/microsoft/work-iq>. Its MCP entry is in Pi's `mcp.json`.

Copilot CLI and Claude Code are installed as macOS casks. On Linux they are
optional, separate installs; Pi is installed on both platforms.

Restore SSH keys, signing keys, Kubernetes credentials, notes, and other personal
files from their separate secure backups as needed. This repo does not provision
a Docker daemon, cloud resources, VS Code extensions, or per-project `.envrc` files.

## Configuration layout

Tool configuration directories are Stow packages. Their contents mirror their
location in `$HOME`; for example, `git/.gitconfig` becomes `~/.gitconfig`.
`tools/` contains source code and `scripts/` contains build/install helpers;
neither is stowed.

| Path | Purpose |
| --- | --- |
| `bootstrap.sh` | Installation order and active Stow packages |
| `Brewfile` | Homebrew, macOS cask, and global npm dependencies |
| `agents/` | Shared agent skills, including Rex and vendored Cloudflare references |
| `bottom/` | Compact graph layout (`btm -C ~/.config/bottom/graphs.toml`) |
| `copilot/` | Copilot CLI preferences |
| `diffnav/` | Diff viewer layout and theme |
| `git/` | Identity, GitHub credentials, Delta, global ignores |
| `kitty/` | macOS terminal, font, palette, Cmd+digit escape sequences |
| `nvim/` | Editor, pinned plugins, LSP, Treesitter, notes pad |
| `pi/` | Pi instructions, MCP servers, package, and model shortcuts |
| `rex/` | macOS Rex shortcuts, Kitty palette, Apply Kitty Style action |
| `starship/` | Prompt configuration |
| `zsh/` | Shell startup files and executable `n`/`diffwatch` scripts |
| `tools/` | Rust CLI workspace and committed dependency lockfile |
| `scripts/` | Rust source-build and native UniFi Endpoint installation helpers |

Bootstrap stows every tool package except Kitty and Rex on Linux. The Cloudflare
skills under `agents/.agents/skills/cloudflare-skills/` are vendored reference
material with their own `LICENSE`; do not edit them as part of routine machine setup. Application-written settings are symlinked too: inspect
`git diff` after using tools that update their own configuration.

## Daily commands

- `ll`, `lt`, `la`: eza listings; `cat`: bat; `grep`: ripgrep.
- `rex` has tab completion, cached in `~/.cache/zsh/completions` and regenerated
  when Rex updates. The shell reports its directory to the terminal (OSC 7), so
  Rex tab titles and new tabs and splits follow it.
- `z` / `cd`: zoxide navigation. `gs`, `gp`: Git status and pull. `k`: kubectl.
- `azctx`: Rust Azure subscription picker built automatically by bootstrap;
  Ctrl+A then A in Rex opens it as a popup. Type to filter subscription names,
  subscription IDs, or tenant IDs; Up/Down selects a row, Enter opens the
  confirmation screen, Y confirms, and Esc cancels/clears/quits. The current
  subscription is marked `*` in green. Ctrl+R refreshes subscriptions from Azure.
  It uses the existing `az` login and only lists enabled subscriptions in the
  current cloud. It never signs in or changes clouds automatically. Confirming
  runs `az account set --subscription ID`, changing the Azure CLI default in
  the current configuration directory (`AZURE_CONFIG_DIR` is respected).
- `kctx`: Rust context picker built automatically by bootstrap; switch kubectl context from a list; type to filter (characters in
  order, so `c2qa` finds `aks-cortex2-qa-…`), Enter switches, Esc clears or quits.
  In Rex, Ctrl+A then K opens it as a popup.
- `wt`: Rust CLI/TUI built automatically by bootstrap; git worktrees at `~/worktrees/<repo>/<branch>` (override with `WT_ROOT`).
  `wt new <branch> [base]` creates one from the fresh default branch (or an
  existing local/remote branch); `wt go <name>` opens it; `wt ls` shows each
  worktree's uncommitted and unpushed counts; `wt rm <name>` removes only clean,
  fully pushed worktrees and deletes the branch if merged; `wt prune` forgets
  worktrees whose folders are gone. Inside Rex, `new` and `go` open a background
  tab named `wt:<repo>/<worktree>` (`wt:<repo>/<branch>` for the main checkout)
  without taking focus (`wt go --focus` switches to it), and `rm` closes it;
  outside Rex they print the selected path. `wt ui` (Rex: Ctrl+A, then W) is a popup for the focused
  pane's repo, or every repo under `~/worktrees` outside one: Enter opens and
  switches, Backspace removes (same safety checks), N creates, R refreshes,
  Q or Esc closes. Never delete a worktree folder with `rm -rf`.
- `diffwatch`: watch changes from the commit at launch, including later commits,
  without changing your staging area.
- `n`: open `~/notes/dump.md`; `n some text` or `command | n`: append. Override
  with `NOTES_FILE`. Ctrl+Q closes the pad; Ctrl+E toggles its file tree.
  `n --clip` appends the clipboard first (macOS `pbpaste` only). In Rex, Ctrl+A
  then N opens the pad as a floating popup (also **Open Notes Pad** in the
  palette); Ctrl+A then Ctrl+N appends the clipboard first.
- Kitty and Rex Cmd+digit select configured Pi model shortcuts; edit
  `pi/.pi/agent/model-shortcuts.json`, then `/reload` in Pi.
- Pi: `/skill:fluent-ui redesign this screen` converts an existing UI to real
  Fluent UI components. It requires Stagehand task checks, Playwright assertions
  and screenshots, and visual inspection before calling the result verified.
  Reuse configured browser tools or project-local SDKs; Stagehand needs authorized
  model access. Run `/reload` to discover a newly added skill.

## Verify and maintain

From the repository root:

```bash
# Isolated UniFi Endpoint installer regression tests (no installation or network).
python3 -m unittest discover -s tests -p 'test_install_unifi_endpoint.py'

# Confirm dependency installation and interactive shell setup on this machine.
brew bundle check --file=Brewfile
zsh -ic 'command -v gh nvim pi az; print -r -- "History: $HISTFILE"'

# Review machine-written changes before committing.
git status --short
git diff
```

To update packages and reapply configuration, run `./bootstrap.sh` again. To preview
or remove one package, explicitly target the home directory:

```bash
stow --target="$HOME" --simulate --verbose zsh
stow --target="$HOME" --restow zsh
stow --target="$HOME" --delete zsh
```

Before removing packages, inspect `brew bundle cleanup --file=Brewfile` without
`--force`. Unlisted packages may still be needed by other work.

When adding a tool, update `Brewfile`, add a package mirroring its home-directory
layout if needed, add it to `STOW_PACKAGES` in `bootstrap.sh`, document its setup
and platform limits here, and run the checks above.
