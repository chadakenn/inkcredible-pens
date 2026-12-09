# Combined v0.4.0 staging release

Includes PRs #9–12. Optional integrations default to disabled. Before deploying, verify production data backup separately from Git, review CI, test checkout using isolated Stripe test keys, configure host-only secrets and verify the signed APK on a device. Older overlapping PR #7 is not included.

## Automatic publication

Once the existing website auto-update timer is active and
`INKCREDIBLE_ANDROID_RELEASE_DIR=/var/lib/inkcredible/android-releases`
is already configured, the same timer checks successful main-branch builds
from the private InkcredibleStoreManager signing workflow. Requires root's
existing GitHub CLI authentication, Python 3.11+, and the provisioned
release directory with its initial manifest. The updater verifies the
workflow/repository/branch, source version, APK size and SHA-256.
It refuses older or conflicting versions and atomically replaces the
manifest only after installing the verified APK. The APK remains private.
Android independently verifies the signing certificate before installing.
No website rebuild/restart occurs on APK-only updates.

Check `systemctl is-active inkcredible-auto-update.timer` and
`journalctl -u inkcredible-auto-update.service -n 50 --no-pager` on the host.
If the timer was disabled, enable it once; no manual APK publishing thereafter.
An unsuccessful build or publication leaves the previous version available.
