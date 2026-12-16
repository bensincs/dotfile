from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
INSTALLER = ROOT / "scripts/install-unifi-endpoint.sh"
BASH = shutil.which("bash")
MOCK = r"""#!/bin/bash
set -eu
name="${0##*/}"
printf '%s' "$name" >> "$MOCK_LOG"
printf '\t%s' "$@" >> "$MOCK_LOG"
printf '\n' >> "$MOCK_LOG"
case "$name" in
  uname)
    case "$1" in
      -s) printf '%s\n' "$MOCK_OS" ;;
      -m) printf '%s\n' "$MOCK_ARCH" ;;
      *) exit 99 ;;
    esac ;;
  dpkg-query)
    printf '%s' "$MOCK_DEB_STATUS"
    exit "$MOCK_QUERY_EXIT" ;;
  rpm) exit "$MOCK_QUERY_EXIT" ;;
  curl)
    # Leave a partial download even on failure to exercise cleanup.
    output=''
    while [ "$#" -gt 0 ]; do
      if [ "$1" = -o ]; then output="$2"; shift; fi
      shift
    done
    [ -n "$output" ] || exit 98
    printf 'mock package\n' > "$output"
    if [ "${MOCK_SIGNAL:-}" = TERM ]; then kill -TERM "$PPID"; fi
    exit "$MOCK_CURL_EXIT" ;;
  sudo)
    # Never execute the manager. Verify the downloaded file exists at install time.
    [ "$#" -eq 4 ] && [ -s "$4" ] || exit 97
    exit "$MOCK_INSTALL_EXIT" ;;
  *) echo "Unexpected command: $name" >&2; exit 96 ;;
esac
"""


class InstallerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="test-unifi-endpoint-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.tmp = self.root / "downloads"
        self.tmp.mkdir()
        self.home = self.root / "home"
        self.home.mkdir()
        self.log = self.root / "commands.log"
        self.log.touch()
        self.mock = self.root / "mock"
        self.mock.write_text(MOCK)
        self.mock.chmod(0o755)
        # No inherited PATH: a missing mock cannot invoke a real package manager,
        # curl, sudo, service command, or enrollment tool.
        for name in ("uname", "curl", "sudo"):
            self.add_mock(name)
        for name in ("mktemp", "rm"):
            (self.bin / name).symlink_to(shutil.which(name))
        self.env = {
            "PATH": str(self.bin),
            "HOME": str(self.home),
            "TMPDIR": str(self.tmp),
            "LC_ALL": "C",
            "MOCK_LOG": str(self.log),
            "MOCK_OS": "Linux",
            "MOCK_ARCH": "x86_64",
            "MOCK_DEB_STATUS": "",
            "MOCK_QUERY_EXIT": "1",
            "MOCK_CURL_EXIT": "0",
            "MOCK_INSTALL_EXIT": "0",
        }

    def add_mock(self, name):
        (self.bin / name).symlink_to(self.mock)

    def manager(self, name):
        self.add_mock(name)
        query = "dpkg-query" if name == "apt-get" else "rpm"
        if not (self.bin / query).exists():
            self.add_mock(query)

    def run_installer(self, expected=0, **env):
        result = subprocess.run(
            [BASH, str(INSTALLER)],
            cwd=self.root,  # Must not depend on the caller's working directory.
            env=dict(self.env, **env),
            capture_output=True,
            text=True,
            timeout=10,
        )
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        self.assertEqual(list(self.tmp.iterdir()), [], "download directory leaked")
        self.assertEqual(list(self.home.iterdir()), [], "installer wrote home config")
        return result

    def commands(self, name=None):
        rows = [line.split("\t") for line in self.log.read_text().splitlines()]
        return [row for row in rows if name is None or row[0] == name]

    def assert_no_install(self):
        self.assertEqual(self.commands("curl"), [])
        self.assertEqual(self.commands("sudo"), [])

    def assert_install(self, manager, format):
        downloads = self.commands("curl")
        self.assertEqual(len(downloads), 1)
        args = downloads[0]
        self.assertEqual(args[1:7], ["-fsSL", "--proto", "=https", "--proto-redir", "=https", "-o"])
        package = Path(args[7])
        self.assertEqual(package.name, "unifi-endpoint." + format)
        self.assertEqual(package.parent.parent, self.tmp)
        self.assertEqual(args[8:], [
            "https://fw-update.ui.com/api/v2/firmware-latest/data?"
            "filter=eq~~product~~unifi-endpoint-desktop-app-" + format +
            "&filter=eq~~platform~~linux&filter=eq~~channel~~release"
        ])
        self.assertEqual(self.commands("sudo"), [["sudo", manager, "install", "-y", str(package)]])
        self.assertFalse(package.parent.exists())

    def test_non_linux_skips_before_arch_or_dependencies(self):
        result = self.run_installer(MOCK_OS="Darwin")
        self.assertIn("Linux only", result.stdout)
        self.assertEqual(self.commands(), [["uname", "-s"]])

    def test_unsupported_arch_skips(self):
        for arch in ("aarch64", "armv7l", "i686"):
            with self.subTest(arch=arch):
                result = self.run_installer(MOCK_ARCH=arch)
                self.assertIn("x86_64 only", result.stdout)
                self.assert_no_install()

    def test_unsupported_package_manager_skips(self):
        result = self.run_installer()
        self.assertIn("requires apt-get, dnf, or yum", result.stdout)
        self.assert_no_install()

    def test_deb_install(self):
        self.manager("apt-get")
        self.run_installer()
        self.assertEqual(self.commands("dpkg-query"), [["dpkg-query", "-W", "-f=${db:Status-Status}", "unifi-endpoint"]])
        self.assert_install("apt-get", "deb")

    def test_deb_residual_config_does_not_skip(self):
        self.manager("apt-get")
        self.run_installer(MOCK_DEB_STATUS="config-files", MOCK_QUERY_EXIT="0")
        self.assert_install("apt-get", "deb")

    def test_installed_deb_skips_without_download_prerequisites(self):
        self.manager("apt-get")
        (self.bin / "curl").unlink()
        (self.bin / "sudo").unlink()
        result = self.run_installer(MOCK_DEB_STATUS="installed", MOCK_QUERY_EXIT="0")
        self.assertIn("already installed", result.stdout)
        self.assert_no_install()

    def test_dnf_install(self):
        self.manager("dnf")
        self.run_installer()
        self.assertEqual(self.commands("rpm"), [["rpm", "-q", "unifi-endpoint"]])
        self.assert_install("dnf", "rpm")

    def test_yum_install(self):
        self.manager("yum")
        self.run_installer()
        self.assert_install("yum", "rpm")

    def test_installed_rpm_skips(self):
        self.manager("dnf")
        result = self.run_installer(MOCK_QUERY_EXIT="0")
        self.assertIn("already installed", result.stdout)
        self.assert_no_install()

    def test_apt_preferred_when_multiple_managers_exist(self):
        for manager in ("apt-get", "dnf", "yum"):
            self.manager(manager)
        self.run_installer()
        self.assert_install("apt-get", "deb")
        self.assertEqual(self.commands("rpm"), [])

    def test_dnf_preferred_over_yum(self):
        self.manager("dnf")
        self.manager("yum")
        self.run_installer()
        self.assert_install("dnf", "rpm")

    def test_missing_prerequisites_fail_before_download(self):
        self.manager("apt-get")
        self.manager("dnf")
        for dependency in ("dpkg-query", "curl", "sudo"):
            with self.subTest(dependency=dependency):
                (self.bin / dependency).unlink()
                result = self.run_installer(expected=1)
                self.assertIn(dependency + " is required", result.stderr)
                self.assert_no_install()
                self.add_mock(dependency)
        (self.bin / "apt-get").unlink()
        (self.bin / "rpm").unlink()
        result = self.run_installer(expected=1)
        self.assertIn("rpm is required", result.stderr)
        self.assert_no_install()

    def test_download_failure_cleans_partial_file_and_never_installs(self):
        self.manager("apt-get")
        self.run_installer(expected=22, MOCK_CURL_EXIT="22")
        self.assertEqual(len(self.commands("curl")), 1)
        self.assertEqual(self.commands("sudo"), [])

    def test_install_failure_propagates_and_cleans_download(self):
        self.manager("dnf")
        self.run_installer(expected=42, MOCK_INSTALL_EXIT="42")
        self.assert_install("dnf", "rpm")

    def test_temp_creation_failure_never_downloads(self):
        self.manager("apt-get")
        self.run_installer(expected=1, TMPDIR=str(self.tmp / "missing"))
        self.assert_no_install()

    def test_term_cleans_partial_download_without_installing(self):
        self.manager("apt-get")
        self.run_installer(expected=143, MOCK_SIGNAL="TERM")
        self.assertEqual(len(self.commands("curl")), 1)
        self.assertEqual(self.commands("sudo"), [])

    def test_bootstrap_hook_is_linux_only(self):
        # Inspect the hook without executing any of bootstrap's setup actions.
        self.assertIn(
            'if [ "$OS" = Linux ]; then\n'
            '  bash "$DOTFILES_DIR/scripts/install-unifi-endpoint.sh"\nfi',
            (ROOT / "bootstrap.sh").read_text(),
        )


if __name__ == "__main__":
    unittest.main()
