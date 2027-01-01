package migrations

import "go.laravel.com/db"

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_sessions_table", Run: createSessionsTable},
	{Name: "0001_01_01_000002_create_cache_table", Run: createCacheTable},
	{Name: "0001_01_01_000003_create_jobs_table", Run: createJobsTable},
	{Name: "2026_12_28_000001_create_reader", Run: createReader},
	{Name: "2026_12_28_000002_passwordless", Run: removeStarterPasswords},
	{Name: "2026_12_28_000003_social", Run: createSocial},
	{Name: "2026_12_28_000004_backup_keys", Run: backupKeys},
	{Name: "2026_12_28_000005_review", Run: reviewChanges},
	{Name: "2026_12_29_000001_discussions", Run: discussions},
	{Name: "2026_12_30_000001_safety", Run: safety},
	{Name: "2026_12_30_000002_operations", Run: operations},
	{Name: "2026_12_30_000003_public_profiles", Run: publicProfiles},
	{Name: "2026_12_30_000004_original_url", Run: originalURL},
	{Name: "2026_12_30_000005_chat_links", Run: chatLinks},
	{Name: "2027_01_01_000001_chat_access", Run: chatAccess},
}
