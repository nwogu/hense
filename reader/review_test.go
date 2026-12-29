package reader

import (
	"app/database/migrations"
	"context"
	"fmt"
	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
	"go.laravel.com/schedule"
	"go.laravel.com/web"
	"io"
	"net/http"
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

type inspectorStub struct {
	body      string
	status    int
	canonical string
	calls     int
}

func (s *inspectorStub) RoundTrip(req *http.Request) (*http.Response, error) {
	s.calls++
	if req.URL.Path != "/check" && req.URL.Path != "/preview" {
		return nil, fmt.Errorf("unexpected inspector request")
	}
	h := http.Header{}
	h.Set("X-Source", s.canonical)
	return &http.Response{StatusCode: s.status, Header: h, Body: io.NopCloser(strings.NewReader(s.body))}, nil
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
	stub := &inspectorStub{"true", 200, long, 0}
	old := http.DefaultClient
	http.DefaultClient = &http.Client{Transport: stub}
	defer func() { http.DefaultClient = old }()
	for _, u := range []string{short, long} {
		if _, e := inspect(ctx, u, "check"); e != nil {
			t.Fatal(e)
		}
	}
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
			id, existing, e := savePost(ctx, account, u, []byte(`[{"role":"user","text":"fixed"}]`), Form{URL: u + "?view=a%2Bb&lang=en#turn-2", Description: u, Models: []string{}})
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
	if id, existing, err := savePost(ctx, account, publicSource(base+"?lang=fr"), []byte("[]"), Form{URL: base + "?lang=fr", Models: []string{}}); err != nil || !existing || id != a.id {
		t.Fatal(id, existing, err)
	}
	query("INSERT INTO posts(handle,source_url,description,preview) VALUES('local',$1,'second','[]')", long)
	stub.canonical = long + "other"
	if _, e := inspect(ctx, short, "check"); e == nil {
		t.Fatal("different destination accepted")
	}
	var destination string
	if e := d.QueryRowContext(ctx, "SELECT canonical FROM sources WHERE url=$1", short).Scan(&destination); e != nil || destination != long {
		t.Fatal("alias changed", e)
	}
	stub.canonical = ""
	for _, step := range []struct {
		status int
		body   string
	}{{422, ""}, {200, "false"}, {429, ""}} {
		stub.status, stub.body = step.status, step.body
		if _, e := inspect(ctx, base, "check"); e == nil {
			t.Fatal("accepted unavailable chat", step)
		}
		var visible bool
		if e := d.QueryRowContext(ctx, "SELECT count(*)=2 AND bool_and(available) FROM sources").Scan(&visible); e != nil || !visible {
			t.Fatal("a later submission hid a published chat", step, e)
		}
	}
	stub.status, stub.body = 200, "false"
	if _, e := inspect(ctx, base, "preview"); e == nil {
		t.Fatal("accepted a draft for a missing chat")
	}
	var visible bool
	if e := d.QueryRowContext(ctx, "SELECT available FROM sources WHERE url=$1", base).Scan(&visible); e != nil || !visible {
		t.Fatal("draft check hid an existing preview", e)
	}
	query("UPDATE sources SET checked_at=now()-interval '2 days'")
	before := stub.calls
	query("INSERT INTO sources(url,checked_at) VALUES('orphan',now()-interval '3 days')")
	if e := cleanup(ctx); e != nil {
		t.Fatal(e)
	}
	if stub.calls != before {
		t.Fatal("cleanup contacted the provider")
	}
	var ok bool
	if e := d.QueryRowContext(ctx, "SELECT (preview->0->>'text')='fixed' AND NOT EXISTS(SELECT FROM sources WHERE url='orphan') FROM posts WHERE owner=$1", owner).Scan(&ok); e != nil || !ok {
		t.Fatal(e)
	}
	query("UPDATE sources SET available=false WHERE url=$1", base)
	stub.status, stub.body = 200, "true"
	if _, err := inspect(ctx, base, "check"); err != hiddenSource || stub.calls != before {
		t.Fatal("previously hidden source should stay private", err)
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
		_, _, e := savePost(ctx, a, source, []byte("[]"), Form{URL: source, Models: []string{}})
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
