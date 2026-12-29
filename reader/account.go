package reader

import (
	"context"

	"go.laravel.com/db"
)

// Only called after a one-use, deletion-specific passkey check.
func deleteAccount(ctx context.Context, a *Account) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		d := db.From(ctx)
		var email string
		if err := d.QueryRowContext(ctx, `SELECT email FROM users WHERE identity=$1 AND revision=$2
 AND NOT suspended AND NOT moderator FOR UPDATE`, a.ID, a.Revision).Scan(&email); err != nil {
			return err
		}
		if _, err := d.ExecContext(ctx, "DELETE FROM codes WHERE email=$1", email); err != nil {
			return err
		}
		for _, q := range []string{
			`DELETE FROM challenges WHERE payload->>'ID'=$1::text`,
			`DELETE FROM previews WHERE owner=$1`,
			// Post deletion cascades to its thread. Preserve other people's replies on surviving posts.
			`DELETE FROM posts WHERE owner=$1`,
			`UPDATE replies SET parent=NULL WHERE author<>$1 AND parent IN (SELECT id FROM replies WHERE author=$1)`,
			`DELETE FROM replies WHERE author=$1`,
			// The existing cleanup job retries storage failures. Files stop being served at commit.
			`WITH files AS (DELETE FROM media WHERE owner=$1 RETURNING id::text||'.'||ext AS name)
 INSERT INTO discarded_files(name) SELECT name FROM files ON CONFLICT DO NOTHING`,
			// Passkeys, reads, reports and social links cascade. All session revisions become invalid.
			`DELETE FROM users WHERE identity=$1`,
		} {
			if _, err := d.ExecContext(ctx, q, a.ID); err != nil {
				return err
			}
		}
		return nil
	})
}
