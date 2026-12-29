package reader

import (
	"app/database/migrations"
	"context"

	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
	"go.laravel.com/schedule"
	"go.laravel.com/web"

	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

func testDB(t *testing.T) context.Context {
	dsn := os.Getenv("HENSE_TEST_DATABASE")
	if dsn == "" {
		t.Skip("run npm run test:db against local Docker")
	}
	if !strings.Contains(dsn, "@127.0.0.1:55439/hense?sslmode=disable") {
		t.Fatal("expected local database")
	}
	open := func(url string) *db.DB {
		conn, e := db.Open(db.Config{URL: url}, postgres.Driver)
		if e != nil {
			t.Fatal(e)
		}
		t.Cleanup(func() { conn.Close() })
		return conn
	}
	base := open(dsn)
	name := "qa_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, e := base.ExecContext(t.Context(), "CREATE SCHEMA "+name); e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() {
		if _, e := base.ExecContext(context.Background(), "DROP SCHEMA "+name+" CASCADE"); e != nil {
			t.Error(e)
		}
	})
	ctx := open(dsn + "&search_path=" + name).Context(t.Context())
	var current string
	if db.From(ctx).QueryRowContext(ctx, "SELECT current_schema()").Scan(&current) != nil || current != name {
		t.Fatal("test schema not selected")
	}
	for _, m := range migrations.All {
		if e := m.Run(ctx); e != nil {
			t.Fatal(e)
		}
	}
	return ctx
}

func TestEmailBudget(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	makeRequest := func() *web.Request { return web.NewRequest(httptest.NewRequest("POST", "/", nil).WithContext(ctx)) }
	insert := func() {
		if _, e := d.ExecContext(ctx, "INSERT INTO codes(email,session_id,digest,purpose) VALUES('qa','browser','right','join') ON CONFLICT(email) DO UPDATE SET attempts=0,digest='new'"); e != nil {
			t.Fatal(e)
		}
	}
	insert()
	var wg sync.WaitGroup
	for range 12 {
		wg.Go(func() { consumeCode(makeRequest(), "qa", "browser", "wrong") })
	}
	wg.Wait()
	var n int
	if e := d.QueryRowContext(ctx, "SELECT attempts FROM codes").Scan(&n); e != nil || n != 5 {
		t.Fatal(n, e)
	}
	if p, _ := consumeCode(makeRequest(), "qa", "browser", "right"); p != "" {
		t.Fatal("sixth attempt")
	}
	insert()
	if p, _ := consumeCode(makeRequest(), "qa", "browser", "right"); p != "" {
		t.Fatal("old code accepted")
	}
	var accepted, budgets atomic.Int32
	for range 20 {
		wg.Go(func() {
			if p, _ := consumeCode(makeRequest(), "qa", "browser", "new"); p == "join" {
				accepted.Add(1)
			}
			if budget(makeRequest(), "qa", "verify") {
				budgets.Add(1)
			}
		})
	}
	wg.Wait()
	if accepted.Load() != 1 || budgets.Load() != 15 {
		t.Fatal(accepted.Load(), budgets.Load())
	}
	for i := range 6 {
		if budget(makeRequest(), "qa", "send") != (i < 5) {
			t.Fatal(i)
		}
	}
}

func TestOnlyDailyCleanupScheduled(t *testing.T) {
	s := schedule.New(schedule.Config{})
	Schedule(context.Background(), s)
	if jobs := s.Tasks(); len(jobs) != 1 || jobs[0].Name != "remove-expired-drafts" {
		t.Fatalf("unexpected scheduled tasks: %v", jobs)
	}
}

func TestSourceAndPublication(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	query := func(q string, args ...any) {
		if _, e := d.ExecContext(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	short, long := "https://share.gemini.google/QAtest123", "https://gemini.google.com/share/test12345"
	// An existing alias is still respected, even though new links are never resolved remotely.
	query("INSERT INTO sources(url,canonical) VALUES($1,$2)", short, long)
	owner := uuid.NewString()
	query("INSERT INTO users(identity,email,name) VALUES($1,'qa','Test')", owner)
	account := &Account{ID: owner}
	if e := d.QueryRowContext(ctx, "SELECT revision FROM users WHERE identity=$1", owner).Scan(&account.Revision); e != nil {
		t.Fatal(e)
	}
	type outcome struct {
		id       string
		existing bool
		e        error
	}
	results := make(chan outcome, 2)
	for _, u := range []string{short, long} {
		go func() {
			id, existing, e := savePost(ctx, account, u, Form{URL: u + "?view=a%2Bb&lang=en#turn-2", Description: u, Models: []string{}})
			results <- outcome{id, existing, e}
		}()
	}
	a, b := <-results, <-results
	if a.e != nil || b.e != nil || a.id != b.id || a.existing == b.existing {
		t.Fatal(a, b)
	}
	var saved, base string
	if err := d.QueryRowContext(ctx, "SELECT original_url,source_url FROM posts WHERE id=$1", a.id).Scan(&saved, &base); err != nil || saved != base+"?view=a%2Bb&lang=en#turn-2" {
		t.Fatal(saved, base, err)
	}
	if id, existing, err := savePost(ctx, account, publicSource(base+"?lang=fr"), Form{URL: base + "?lang=fr", Models: []string{}}); err != nil || !existing || id != a.id {
		t.Fatal(id, existing, err)
	}
	query("INSERT INTO sources(url,checked_at) VALUES('orphan',now()-interval '3 days')")
	if err := cleanup(ctx); err != nil {
		t.Fatal(err)
	}
	var kept bool
	if err := d.QueryRowContext(ctx, "SELECT EXISTS(SELECT FROM posts WHERE id=$1) AND NOT EXISTS(SELECT FROM sources WHERE url='orphan')", a.id).Scan(&kept); err != nil || !kept {
		t.Fatal(err)
	}
	query("UPDATE sources SET available=false WHERE url=$1", base)
	if _, _, err := savePost(ctx, account, base, Form{URL: base}); err != hiddenSource {
		t.Fatal(err)
	}
}

func TestCleanupRetriesFailedRemovals(t *testing.T) {
	ctx := testDB(t)
	t.Chdir(t.TempDir())
	d := db.From(ctx)
	id := uuid.NewString()
	path := "storage/uploads/" + id + ".jpg"
	if e := os.MkdirAll(path, 0700); e != nil {
		t.Fatal(e)
	}
	if e := os.WriteFile(path+"/busy", []byte("busy"), 0600); e != nil {
		t.Fatal(e)
	}
	if _, e := d.ExecContext(ctx, "INSERT INTO media(id,ext,created) VALUES($1,'jpg',now()-interval '8 days')", id); e != nil {
		t.Fatal(e)
	}
	if cleanup(ctx) == nil {
		t.Fatal("expected removal failure")
	}
	check := func(expected int) {
		var n int
		if e := d.QueryRowContext(ctx, "SELECT count(*) FROM discarded_files").Scan(&n); e != nil || n != expected {
			t.Fatal(n, e)
		}
	}
	check(1)
	if e := os.Remove(path + "/busy"); e != nil {
		t.Fatal(e)
	}
	if e := cleanup(ctx); e != nil {
		t.Fatal(e)
	}
	check(0)
}

func TestPublishChecksSessionAndModeration(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	a := &Account{}
	if err := d.QueryRowContext(ctx, "INSERT INTO users(name,email) VALUES('member','m@test') RETURNING identity,revision").Scan(&a.ID, &a.Revision); err != nil {
		t.Fatal(err)
	}
	const source = "https://share.gemini.google/QAtest123"
	if _, e := d.ExecContext(ctx, "INSERT INTO sources(url) VALUES($1)", source); e != nil {
		t.Fatal(e)
	}
	save := func() error {
		_, _, e := savePost(ctx, a, source, Form{URL: source, Models: []string{}})
		return e
	}
	if _, e := d.ExecContext(ctx, "UPDATE users SET revision=gen_random_uuid()"); e != nil {
		t.Fatal(e)
	}
	if err := save(); err != staleAccount {
		t.Fatal("recovered account", err)
	}
	if err := d.QueryRowContext(ctx, "UPDATE users SET suspended=true RETURNING revision").Scan(&a.Revision); err != nil {
		t.Fatal(err)
	}
	if err := save(); err != staleAccount {
		t.Fatal("suspended account", err)
	}
	if _, e := d.ExecContext(ctx, "UPDATE users SET suspended=false"); e != nil {
		t.Fatal(e)
	}
	if e := save(); e != nil {
		t.Fatal(e)
	}
	if _, e := d.ExecContext(ctx, "UPDATE posts SET removed=true"); e != nil {
		t.Fatal(e)
	}
	if id, e := duplicate(ctx, a.ID, source); e != removedPost || id != "" {
		t.Fatal("hidden duplicate returned a link", e, id)
	}
	if e := save(); e != removedPost {
		t.Fatal("transaction failed to catch moderated duplicate", e)
	}
}
func TestRelationshipFollowsIdentity(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	var member string
	if e := d.QueryRowContext(ctx, "INSERT INTO users(email,name,handle) VALUES('a@test','A','alice') RETURNING identity").Scan(&member); e != nil {
		t.Fatal(e)
	}
	f := Form{Handle: "bob", Enabled: true}
	if e := d.QueryRowContext(ctx, "INSERT INTO users(email,name,handle) VALUES('b@test','B','bob') RETURNING profile_id").Scan(&f.Target); e != nil {
		t.Fatal(e)
	}
	if _, e := d.ExecContext(ctx, "UPDATE users SET handle='renamed' WHERE handle='bob'"); e != nil {
		t.Fatal(e)
	}
	if _, e := d.ExecContext(ctx, "INSERT INTO users(email,name,handle) VALUES('c@test','C','bob')"); e != nil {
		t.Fatal(e)
	}
	for _, action := range []string{"block", "follow"} {
		if e := relationship(ctx, member, action, f); e == nil {
			t.Fatal("old handle accepted", action)
		}
	}
	f.Handle = "renamed"
	var wg sync.WaitGroup
	wg.Go(func() {
		if e := relationship(ctx, member, "block", f); e != nil {
			t.Error(e)
		}
	})
	wg.Go(func() { _ = relationship(ctx, member, "follow", f) })
	wg.Wait()
	var ok bool
	if e := d.QueryRowContext(ctx, "SELECT EXISTS(SELECT FROM blocks) AND NOT EXISTS(SELECT FROM follows)").Scan(&ok); e != nil || !ok {
		t.Fatal("follow survived block", e)
	}
}

func TestPublishAfterLegacySchemaRetirement(t *testing.T) {
	ctx := testDB(t)
	sql, err := os.ReadFile("../deploy/retire-previews.sql")
	if err != nil {
		t.Fatal(err)
	}
	d := db.From(ctx)
	for _, statement := range strings.Split(string(sql), ";") {
		statement = strings.TrimSpace(statement)
		if statement == "" || statement == "COMMIT" || strings.HasSuffix(statement, "BEGIN") {
			continue
		}
		if _, err := d.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	if err := (ClearLegacyChats{}).Run(ctx, nil); err != nil {
		t.Fatal(err)
	}
	a := &Account{}
	if err := d.QueryRowContext(ctx, "INSERT INTO users(name,email) VALUES('member','m@test') RETURNING identity,revision").Scan(&a.ID, &a.Revision); err != nil {
		t.Fatal(err)
	}
	const link = "https://cursor.com/s/example"
	if _, _, err := savePost(ctx, a, link, Form{URL: link, Models: []string{}}); err != nil {
		t.Fatal(err)
	}
	if err := cleanup(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestRollbackCleanup(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	a := &Account{}
	if err := d.QueryRowContext(ctx, "INSERT INTO users(name,email) VALUES('member','m@test') RETURNING identity,revision").Scan(&a.ID, &a.Revision); err != nil {
		t.Fatal(err)
	}
	const link = "https://cursor.com/s/example"
	if _, _, err := savePost(ctx, a, link, Form{URL: link, Models: []string{}}); err != nil {
		t.Fatal(err)
	}
	// The prior version can write another draft after an application rollback.
	for range 2 {
		for _, q := range []string{
			"INSERT INTO previews(owner,url,messages) SELECT identity,'test','[]' FROM users",
			"UPDATE posts SET preview='[{}]'",
			"INSERT INTO guest_reads DEFAULT VALUES",
		} {
			if _, err := d.ExecContext(ctx, q); err != nil {
				t.Fatal(err)
			}
		}
		if err := (ClearLegacyChats{}).Run(ctx, nil); err != nil {
			t.Fatal(err)
		}
		var cleared bool
		if err := d.QueryRowContext(ctx, "SELECT NOT EXISTS(SELECT FROM previews) AND NOT EXISTS(SELECT FROM guest_reads) AND EXISTS(SELECT FROM posts WHERE preview='[]')").Scan(&cleared); err != nil || !cleared {
			t.Fatal(cleared, err)
		}
	}
	if err := deleteAccount(ctx, a); err != nil {
		t.Fatal(err)
	}
}

func TestPublishingBudget(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	member := func() *Account {
		a := &Account{}
		if err := d.QueryRowContext(ctx, "INSERT INTO users(name,email) VALUES('member',$1) RETURNING identity,revision", uuid.NewString()+"@test").Scan(&a.ID, &a.Revision); err != nil {
			t.Fatal(err)
		}
		return a
	}
	a := member()
	post := func(a *Account, slug string) (bool, error) {
		link := "https://cursor.com/s/" + slug
		_, existing, err := savePost(ctx, a, link, Form{URL: link, Models: []string{}})
		return existing, err
	}
	for _, slug := range []string{"first", "second", "third", "fourth"} {
		if _, err := post(a, slug); err != nil {
			t.Fatal(err)
		}
	}
	results := make(chan error, 2)
	for _, slug := range []string{"fifth", "sixth"} {
		go func() { _, err := post(a, slug); results <- err }()
	}
	x, y := <-results, <-results
	if !(x == nil && y == tooManyPosts || y == nil && x == tooManyPosts) {
		t.Fatal(x, y)
	}
	if existing, err := post(a, "first"); !existing || err != nil {
		t.Fatal(existing, err)
	}
	if _, err := post(member(), "seventh"); err != nil {
		t.Fatal(err)
	}
	if _, err := d.ExecContext(ctx, "DELETE FROM posts WHERE owner=$1", a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := post(a, "eighth"); err != tooManyPosts {
		t.Fatal(err)
	}
	if _, err := d.ExecContext(ctx, "UPDATE auth_events SET stamp=now()-interval '11 minutes'"); err != nil {
		t.Fatal(err)
	}
	if _, err := post(a, "eighth"); err != nil {
		t.Fatal(err)
	}
}
