package reader

import (
	"fmt"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

func TestBudgetIP(t *testing.T) {
	for _, tc := range []struct {
		proxy               bool
		peer, visitor, want string
	}{
		{false, "104.16.0.5", "203.0.113.1", "192.0.2.1"},
		{true, "203.0.113.7", "203.0.113.1", "203.0.113.7"},
		{true, "104.16.0.5", "203.0.113.1", "203.0.113.1"},
		{true, "2606:4700::1", "2001:db8::2", "2001:db8::2"},
		{true, "104.16.0.5", "::ffff:203.0.113.1", "203.0.113.1"},
		{true, "104.16.0.5", "bad, 203.0.113.1", "104.16.0.5"},
		{true, "104.16.0.5", "", "104.16.0.5"},
		{true, "", "203.0.113.1", "192.0.2.1"},
	} {
		t.Setenv("HENSE_BEHIND_CADDY", fmt.Sprint(tc.proxy))
		r := httptest.NewRequest("POST", "/", nil)
		r.RemoteAddr = "192.0.2.1:1234"
		r.Header.Set("X-Hense-IP", tc.peer)
		r.Header.Set("CF-Connecting-IP", tc.visitor)
		r.Header.Set("X-Forwarded-For", "198.51.100.4")
		if got := budgetIP(web.NewRequest(r)); got != tc.want {
			t.Errorf("%+v: %s", tc, got)
		}
	}
}

func TestSeparateCloudflareBudgets(t *testing.T) {
	ctx := testDB(t)
	t.Setenv("HENSE_BEHIND_CADDY", "true")
	send := func(visitor string, i int) bool {
		r := httptest.NewRequest("POST", "/", nil).WithContext(ctx)
		r.Header.Set("X-Hense-IP", "104.16.0.5")
		r.Header.Set("CF-Connecting-IP", visitor)
		return budget(web.NewRequest(r), fmt.Sprintf("test%d@example.test", i), "send")
	}
	for i := range 50 {
		if !send("203.0.113.1", i) {
			t.Fatal(i)
		}
	}
	if send("203.0.113.1", 50) || !send("203.0.113.2", 50) {
		t.Fatal("visitor limits shared or bypassed")
	}
}

func TestDeleteAccount(t *testing.T) {
	ctx := testDB(t)
	d := db.From(ctx)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, e := d.ExecContext(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	a := &Account{ID: uuid.NewString(), Revision: uuid.NewString()}
	other, post, reply, file := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec(`INSERT INTO users(identity,revision,email,name) VALUES($1,$2,'test@example.test','A'),($3,gen_random_uuid(),'other@example.test','B')`, a.ID, a.Revision, other)
	exec(`INSERT INTO sources(url) VALUES('demo:Test')`)
	exec(`INSERT INTO posts(owner,id,source_url,description,preview) VALUES($1,$2,'demo:Test','B','[]'),($3,gen_random_uuid(),'demo:Test','A','[]')`, other, post, a.ID)
	exec(`INSERT INTO replies(id,author,post,body) VALUES($1,$2,$3,'my reply')`, reply, a.ID, post)
	exec(`INSERT INTO replies(id,parent,author,post,body) VALUES(gen_random_uuid(),$1,$2,$3,'keep this')`, reply, other, post)
	exec(`INSERT INTO replies(id,author,post,body) SELECT gen_random_uuid(),$2,id,'thread' FROM posts WHERE owner=$1`, a.ID, other)
	ancestor, middle, leaf := uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec(`INSERT INTO replies(id,author,post,body,parent) VALUES
 ($1,$2,$3,'ancestor',NULL),($4,$5,$3,'removed',$1),($6,$5,$3,'also removed',$4),
 (gen_random_uuid(),$2,$3,'nested survivor',$6)`, ancestor, other, post, middle, a.ID, leaf)
	exec(`INSERT INTO media(id,owner,ext) VALUES($1,$2,'jpg')`, file, a.ID)
	exec(`INSERT INTO passkeys(account,id,credential) VALUES($1,'example','{}')`, a.ID)
	exec(`INSERT INTO previews(owner,url,messages) VALUES($1,'test','[]')`, a.ID)
	exec(`INSERT INTO challenges(session_id,purpose,payload) VALUES('s','register',jsonb_build_object('ID',$1::text))`, a.ID)
	exec(`INSERT INTO codes(email,session_id,digest,purpose) VALUES('test@example.test','s','x','recover')`)
	exec(`INSERT INTO follows VALUES($1,$2)`, other, a.ID)
	exec(`INSERT INTO likes VALUES($1,$2)`, a.ID, post)
	if deleteAccount(ctx, &Account{ID: a.ID, Revision: uuid.NewString()}) == nil {
		t.Fatal("accepted revoked session")
	}
	exec(`UPDATE users SET moderator=true WHERE identity=$1`, a.ID)
	if deleteAccount(ctx, a) == nil {
		t.Fatal("deleted moderator")
	}
	exec(`UPDATE users SET moderator=false WHERE identity=$1`, a.ID)
	if err := deleteAccount(ctx, a); err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"media", "likes", "follows", "previews", "codes", "challenges", "passkeys"} {
		var n int
		if err := d.QueryRowContext(ctx, "SELECT count(*) FROM "+table).Scan(&n); err != nil || n != 0 {
			t.Errorf("%s: %d %v", table, n, err)
		}
	}
	var ok bool
	if err := d.QueryRowContext(ctx, `SELECT (SELECT count(*) FROM users)=1 AND (SELECT count(*) FROM posts)=1 AND
 (SELECT count(*) FROM replies)=3 AND EXISTS(SELECT FROM replies WHERE body='nested survivor' AND parent=$3) AND EXISTS(SELECT FROM visible_replies(NULL,$1) WHERE parent IS NULL AND body='keep this')
 AND EXISTS(SELECT FROM discarded_files WHERE name=$2)`, post, file+".jpg", ancestor).Scan(&ok); err != nil || !ok {
		t.Fatal("unexpected deletion result", err)
	}
}
