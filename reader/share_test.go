package reader

import (
	"bytes"
	"database/sql"
	"errors"
	"image/png"
	"strings"
	"testing"

	"github.com/google/uuid"
	"go.laravel.com/db"
)

func TestCardPNG(t *testing.T) {
	for _, c := range []shareCard{{Kind: "home"}, exploreCard("Codex"), profileCard(Account{Name: "Gabriel", Handle: "gc_nwogu", Bio: "Building small tools with AI to solve everyday problems."}), postCard(Post{Handle: "gc_nwogu", Name: "Gabriel", Provider: "Codex", Description: "Automatic subtitles for every episode"}), postCard(Post{Handle: "developer", Description: strings.Repeat("x", 2000)})} {
		data, err := c.png()
		if err != nil {
			t.Fatal(err)
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width != 1200 || cfg.Height != 630 || len(data) > 180000 {
			t.Fatalf("invalid %s image %v %d", c.Kind, err, len(data))
		}
		cached, err := c.png()
		if err != nil || !bytes.Equal(cached, data) {
			t.Fatal("cache mismatch")
		}
		t.Log(c.Kind, len(data))
	}
}
func BenchmarkColdCard(b *testing.B) {
	c := postCard(Post{Handle: "gc_nwogu", Name: "Gabriel", Provider: "Codex", Description: "Automatic subtitles for every episode"})
	for b.Loop() {
		if _, err := c.render(); err != nil {
			b.Fatal(err)
		}
	}
}
func BenchmarkCachedCard(b *testing.B) {
	c := shareCard{Kind: "home"}
	c.png()
	for b.Loop() {
		c.png()
	}
}
func TestCardVisibility(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	id := uuid.NewString()
	source := "https://chatgpt.com/share/" + id
	run := func(query string, args ...any) {
		if _, err := d.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	run("INSERT INTO users(identity,email,handle,name,bio) VALUES($1,'qa@example.test','tester','Alice','Old bio')", id)
	run("INSERT INTO sources(url) VALUES($1)", source)
	run("INSERT INTO posts(id,owner,source_url,description) VALUES($1,$1,$2,'A public caption')", id, source)
	c, err := publicCard(ctx, "post", id)
	if err != nil || c.Tool != "ChatGPT" || c.Text != "A public caption" {
		t.Fatal(c, err)
	}
	c.png()
	profile, err := publicCard(ctx, "profile", "tester")
	if err != nil {
		t.Fatal(err)
	}
	run("UPDATE users SET bio='New bio' WHERE identity=$1", id)
	changed, err := publicCard(ctx, "profile", "tester")
	if err != nil || changed.version() == profile.version() {
		t.Fatal("stale profile")
	}
	run("UPDATE posts SET removed=true WHERE id=$1", id)
	if _, err := publicCard(ctx, "post", id); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("removed post exposed", err)
	}
	run("UPDATE posts SET removed=false WHERE id=$1", id)
	run("UPDATE users SET suspended=true WHERE identity=$1", id)
	for kind, key := range map[string]string{"post": id, "profile": "tester"} {
		if _, err := publicCard(ctx, kind, key); !errors.Is(err, sql.ErrNoRows) {
			t.Fatal("suspended user exposed", err)
		}
	}
}
