package reader

import (
	"context"
	"go.laravel.com/console"
	"go.laravel.com/db"
)

// A rollback can recreate copies after the migration has already run.
// Run before serving traffic until legacy schemas have been retired.
type ClearLegacyChats struct{}

func (ClearLegacyChats) Name() string { return "chats:clear-legacy" }
func (ClearLegacyChats) Description() string {
	return "Remove legacy conversation copies and guest totals"
}
func (ClearLegacyChats) Run(ctx context.Context, _ *console.Console) error {
	_, err := db.From(ctx).ExecContext(ctx, `DO $$
 BEGIN
 IF to_regclass('previews') IS NOT NULL THEN
 UPDATE posts SET preview='[]' WHERE preview<>'[]';
 DELETE FROM previews;
 DELETE FROM guest_reads;
 END IF;
 END $$`)
	return err
}
