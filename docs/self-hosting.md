# Self-hosting

Start with a [local installation](../README.md#run-locally). The production files describe Hense’s own deployment. Adapt them before hosting another instance.

## Before going public

- Choose a stable HTTPS domain before users register passkeys. Replace the host in the [proxy](../deploy/Caddyfile), [Compose override](../compose.production.yaml), [public metadata](../reader/share.go), email templates and sender. Search for `hense.social` across the project, including tests and the release script.
- Generate fresh app and database secrets. Keep them outside version control. Verify your sender domain and configure Resend. Leave Mailpit local.
- Keep PostgreSQL, the upload service and object storage private. Only trust forwarding headers from your reverse proxy.
- Review mounted paths, service users and file permissions. Make a backup, restore it into a separate database and check the recovered data before relying on it.
- Run a release from a reviewed commit. Check the homepage, signup, passkey login, a sample post and media delivery. Configure your own deployment credentials and host keys if using automation.

## Hense deployment reference

A push to main triggers the Production workflow. GitHub Actions uses a dedicated SSH key with a forced command. The server checks that the requested commit matches main, builds a fresh release, runs TypeScript and Go checks, and starts the Docker services. GitHub has no database, email or application keys. The workflow can also be run manually on main.

- The VPS has a public clone in `/opt/hense`. Its private `.env` supplies APP_KEY, DB_PASSWORD and RESEND_API_KEY. Keep these out of Git. The sender is hello@hense.social.
- The server copy of `deploy/release` is installed as `/usr/local/sbin/hense-release`. Install changes to this trusted entry point separately as an administrator. The Actions public key is restricted to that command. Configure HENSE_HOST as a repository variable and HENSE_KNOWN_HOSTS and HENSE_DEPLOY_KEY as Actions secrets.
- Caddy terminates HTTPS. Compose combines compose.yaml and compose.production.yaml with project name hense. Mailpit is excluded. Postgres uses a named volume. The additional compose.storage.yaml file enables private media storage in production. Keep the environment and recovery credentials separate from the repository.
- Check `/opt/hense-current` for the live release and `docker ps` for container status. A failed app health check attempts to restart the preceding release. This does not undo migrations. Keep schema changes backward compatible. Revert a bad commit on main to redeploy.

## Media and database recovery

Production uses a private gateway for the media/ prefix of the Nuremberg bucket hense-production-media. Only the gateway mounts /etc/hense/rclone.conf. The web service checks access before streaming files, including partial video reads. The gateway has no published ports. Local development keeps its filesystem storage. The production flag /etc/hense/storage-enabled requires a working gateway on deployment. Copy existing uploads before enabling it on a populated system.

The VPS uses restic and systemd. The trusted administrator installs deploy/backup and deploy/verify-restore as /usr/local/sbin/hense-backup and /usr/local/sbin/hense-verify-restore, plus the service and timer under /etc/systemd/system. The configure-storage script accepts the access and secret keys on separate lines via private stdin. It tests S3 before installing root-only configuration. Restore the original /etc/hense/restic-password on a replacement server before accessing existing backups. Keep an independent recovery copy in a secure place.

At 02:15 UTC the timer creates a PostgreSQL custom-format dump. Encrypted snapshots are retained for seven days locally and 14 daily, eight weekly and six monthly snapshots under database/ in the bucket. This covers PostgreSQL only. Media and environment secrets are separate. Check the latest job with `journalctl -u hense-backup`. Run `systemctl start hense-backup` for an extra backup. Use `hense-verify-restore` for the latest remote snapshot or `hense-verify-restore --local` for the local copy. Both use a temporary isolated database and leave production untouched.

For disaster recovery, source /etc/hense/restic.env as root and run `restic snapshots`, then `restic restore SNAPSHOT_ID --target /path/to/private-directory`. Use pg_restore with --exit-on-error against a new empty PostgreSQL database owned by hense. Verify it before redirecting the app.

## Upgrading to compact links

Before deploying, install the matching [release script](../deploy/release) on the host. The old script expects services and tests that have been removed. Back up the database first. After migrations and before serving requests, the web container clears saved conversation excerpts, temporary copies and daily guest totals. Reverting the application cannot restore their contents. This runs again after a rollback so older drafts cannot block account deletion. The empty schema remains for the prior release. Once all consumers are upgraded and rollback to that release is retired, run [the one-time cleanup](../deploy/retire-previews.sql) as the database owner. Do not restore an older application against that schema.
