package migrations

import (
	"context"
	_ "embed"
	"go.laravel.com/db"
	"strings"
)

//go:embed reader.sql
var readerSchema string

func createReader(ctx context.Context) error {
	for statement := range strings.SplitSeq(readerSchema, ";") {
		if strings.TrimSpace(statement) == "" {
			continue
		}
		if _, err := db.From(ctx).ExecContext(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}
func removeStarterPasswords(ctx context.Context) error {
	_, err := db.From(ctx).ExecContext(ctx, "ALTER TABLE users DROP COLUMN IF EXISTS password, DROP COLUMN IF EXISTS remember_token")
	return err
}

//go:embed social.sql
var socialSchema string

func createSocial(ctx context.Context) error {
	for statement := range strings.SplitSeq(socialSchema, ";") {
		if strings.TrimSpace(statement) == "" {
			continue
		}
		if _, err := db.From(ctx).ExecContext(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

func backupKeys(ctx context.Context) error {
	_, err := db.From(ctx).ExecContext(ctx, "ALTER TABLE passkeys DROP CONSTRAINT passkeys_account_key, ADD COLUMN added timestamptz NOT NULL DEFAULT now(), ADD COLUMN public_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid()")
	return err
}

func reviewChanges(ctx context.Context) error {
	for _, sql := range []string{
		"ALTER TABLE passkeys ADD COLUMN label text NOT NULL DEFAULT ''",
		"ALTER TABLE posts DROP CONSTRAINT posts_preview_check, ADD CONSTRAINT posts_preview_check CHECK(jsonb_typeof(preview)='array' AND jsonb_array_length(preview)<=4), DROP CONSTRAINT posts_handle_source_url_key, ALTER COLUMN handle DROP NOT NULL, ADD UNIQUE(owner,source_url)",
		"CREATE UNIQUE INDEX local_posts_unique ON posts(handle,source_url) WHERE owner IS NULL",
		"UPDATE posts SET handle=NULL WHERE owner IS NOT NULL",
		"ALTER TABLE posts ADD CONSTRAINT post_author CHECK ((owner IS NULL) <> (handle IS NULL))",
		"ALTER TABLE sources ADD COLUMN observed_at timestamptz NOT NULL DEFAULT '-infinity'",
	} {
		if _, err := db.From(ctx).ExecContext(ctx, sql); err != nil {
			return err
		}
	}
	return nil
}

func discussions(ctx context.Context) error {
	for _, sql := range []string{
		`CREATE TABLE likes (member uuid REFERENCES users(identity) ON DELETE CASCADE, post uuid REFERENCES posts ON DELETE CASCADE, PRIMARY KEY(member,post))`,
		"CREATE INDEX likes_post ON likes(post)",
		`CREATE TABLE follows (member uuid REFERENCES users(identity) ON DELETE CASCADE, target uuid REFERENCES users(identity) ON DELETE CASCADE, PRIMARY KEY(member,target), CHECK(member<>target))`,
		`CREATE TABLE replies (id uuid PRIMARY KEY, post uuid NOT NULL REFERENCES posts ON DELETE CASCADE, parent uuid, author uuid NOT NULL REFERENCES users(identity), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1600), created timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(post,id), FOREIGN KEY(post,parent) REFERENCES replies(post,id), CHECK(id<>parent))`,
		"CREATE INDEX replies_thread ON replies(post,created,id)",
	} {
		if _, err := db.From(ctx).ExecContext(ctx, sql); err != nil {
			return err
		}
	}
	return nil
}

func safety(ctx context.Context) error {
	for _, q := range []string{
		"ALTER TABLE sources ADD COLUMN canonical text, ADD COLUMN retry_at timestamptz, ADD COLUMN priority boolean DEFAULT false",
		"CREATE INDEX source_group ON sources(coalesce(canonical,url))",
		"CREATE INDEX post_source ON posts(source_url)",
		"CREATE TABLE auth_events (bucket text NOT NULL, stamp timestamptz DEFAULT clock_timestamp())",
		"CREATE INDEX auth_limits ON auth_events(bucket,stamp)",
		"CREATE TABLE discarded_files (name text PRIMARY KEY)",
		"CREATE TABLE blocks(member uuid REFERENCES users(identity) ON DELETE CASCADE,target uuid REFERENCES users(identity) ON DELETE CASCADE, PRIMARY KEY(member,target), CHECK(member<>target))",
		"CREATE TABLE reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter uuid REFERENCES users(identity) ON DELETE CASCADE, post uuid REFERENCES posts ON DELETE CASCADE, target uuid REFERENCES users(identity) ON DELETE CASCADE, reason text NOT NULL, created timestamptz DEFAULT now(), decision text, reviewer uuid, reviewed timestamptz, CHECK(num_nonnulls(post,target)=1))",
		"ALTER TABLE users ADD COLUMN suspended boolean NOT NULL DEFAULT false, ADD COLUMN moderator boolean NOT NULL DEFAULT false",
		"ALTER TABLE posts ADD COLUMN removed boolean NOT NULL DEFAULT false",
		"CREATE TABLE reads(member uuid REFERENCES users(identity) ON DELETE CASCADE,day date DEFAULT current_date, PRIMARY KEY(member,day))",
		`CREATE FUNCTION visible_posts(viewer uuid) RETURNS SETOF posts LANGUAGE sql STABLE AS $$
 SELECT p.* FROM posts p WHERE NOT removed AND NOT EXISTS(SELECT FROM users WHERE identity=p.owner AND suspended)
 AND NOT EXISTS(SELECT FROM blocks WHERE member=viewer AND target=p.owner) $$`,
		`CREATE FUNCTION visible_replies(viewer uuid,thread uuid) RETURNS SETOF replies LANGUAGE sql STABLE AS $$
 WITH RECURSIVE tree AS (
 SELECT c.* FROM replies c JOIN users u ON u.identity=c.author WHERE c.post=thread AND c.parent IS NULL AND NOT u.suspended
 AND NOT EXISTS(SELECT FROM blocks WHERE member=viewer AND target=c.author)
 UNION ALL SELECT c.* FROM tree t JOIN replies c ON c.parent=t.id AND c.post=thread JOIN users u ON u.identity=c.author
 WHERE NOT u.suspended AND NOT EXISTS(SELECT FROM blocks WHERE member=viewer AND target=c.author))
 SELECT * FROM tree $$`,
		"CREATE INDEX reply_parent ON replies(parent)",
		"CREATE TABLE guest_reads(day date PRIMARY KEY DEFAULT current_date, opens bigint DEFAULT 1)",
	} {
		if _, e := db.From(ctx).ExecContext(ctx, q); e != nil {
			return e
		}
	}
	return nil
}

func operations(ctx context.Context) error {
	for _, q := range []string{
		"ALTER TABLE sources ADD COLUMN failures integer NOT NULL DEFAULT 0",
		"CREATE TABLE moderation_log(report uuid PRIMARY KEY,reviewer uuid NOT NULL,subject uuid NOT NULL,decision text NOT NULL,reviewed timestamptz NOT NULL DEFAULT now())",
		"INSERT INTO moderation_log SELECT id,reviewer,coalesce(post,target),decision,reviewed FROM reports WHERE reviewed IS NOT NULL",
	} {
		if _, e := db.From(ctx).ExecContext(ctx, q); e != nil {
			return e
		}
	}
	return nil
}

func publicProfiles(ctx context.Context) error {
	_, e := db.From(ctx).ExecContext(ctx, "ALTER TABLE users ADD COLUMN profile_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()")
	return e
}

func originalURL(ctx context.Context) error {
	_, err := db.From(ctx).ExecContext(ctx, "ALTER TABLE posts ADD COLUMN original_url text")
	return err
}

// Keep the empty legacy schema until the previous release can no longer be rolled back.
func chatLinks(ctx context.Context) error {
	_, err := db.From(ctx).ExecContext(ctx, "ALTER TABLE posts ALTER COLUMN preview SET DEFAULT '[]'::jsonb")
	return err
}

func chatAccess(ctx context.Context) error {
	_, err := db.From(ctx).ExecContext(ctx, `CREATE TABLE chat_access (
		id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
		singleton boolean UNIQUE NOT NULL DEFAULT true CHECK (singleton),
		allow_guests boolean NOT NULL DEFAULT true
	)`)
	if err != nil {
		return err
	}
	_, err = db.From(ctx).ExecContext(ctx, "INSERT INTO chat_access DEFAULT VALUES")
	return err
}
