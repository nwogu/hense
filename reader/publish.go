package reader

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

var handlePattern = regexp.MustCompile("^[a-z0-9_]{3,24}$")

var tooManyPosts = errors.New("You can publish up to 5 posts in 10 minutes. Try again shortly.")
var removedPost = errors.New("This post was removed by moderation. Your draft is still saved.")
var staleAccount = errors.New("Your session changed. Sign in again before publishing.")
var hiddenSource = errors.New("This link was previously hidden on Hense. Use a new public share link.")

type Form struct {
	Enabled                                                     bool
	Target, Reply, Parent, Body                                 string
	Handle, Name, Bio, Avatar, URL, Description, Media, Alt, ID string
	Models                                                      []string
}

func Write(r *web.Request) *web.Response {
	a := current(r)
	var f Form
	if json.NewDecoder(r.Body).Decode(&f) != nil {
		return fail("Check your fields.")
	}
	action := r.PathValue("action")
	if a == nil {
		return web.Abort(401)
	}
	d := db.From(r)
	if action == "profile" {
		f.Handle = strings.ToLower(strings.TrimSpace(f.Handle))
		f.Name = strings.TrimSpace(f.Name)
		if !handlePattern.MatchString(f.Handle) || f.Handle == "local" || f.Name == "" || utf8.RuneCountInString(f.Name) > 60 || utf8.RuneCountInString(f.Bio) > 240 {
			return fail("Enter a name and a handle with 3–24 letters, numbers or underscores.")
		}
		if f.Avatar != "" && !owns(r, a.ID, f.Avatar, true) {
			return fail("Choose a valid photo.")
		}
		_, e := d.ExecContext(r, "UPDATE users SET handle=$1,name=$2,bio=$3,avatar=$4,updated_at=now() WHERE identity=$5", f.Handle, f.Name, f.Bio, f.Avatar, a.ID)
		if e != nil {
			return fail("That handle is unavailable. Try another.")
		}
		return web.JSON(M{"handle": f.Handle})
	}
	if a.Handle == "" {
		return fail("Finish setting up your profile first.")
	}
	switch action {
	case "report", "review":
		return safety(r, a, action, f)
	case "block", "like", "follow", "reply":
		return social(r, a, action, f)
	case "publish":
		if len(f.Models) > 3 {
			return fail("Choose up to 3 model tags.")
		}
		if utf8.RuneCountInString(f.Description) > 2000 || utf8.RuneCountInString(f.Alt) > 300 {
			return fail("Check the post length and tags.")
		}
		if f.Models == nil {
			f.Models = []string{}
		}
		allowed := map[string]bool{}
		for _, m := range Models {
			allowed[m] = true
		}
		for _, m := range f.Models {
			if !allowed[m] {
				return fail("Choose a model from the list.")
			}
			delete(allowed, m)
		}
		source := publicSource(f.URL)
		if source == "" {
			return fail("Paste a supported public conversation link.")
		}
		if f.Media != "" && !owns(r, a.ID, f.Media, false) {
			return fail("Select the attachment again.")
		}
		id, existing, e := savePost(r, a, source, f)
		if e == tooManyPosts {
			return fail(e.Error()).WithStatus(429)
		}
		if e == removedPost || e == staleAccount || e == hiddenSource {
			return fail(e.Error())
		}
		if e != nil {
			return problem(e)
		}
		return web.JSON(M{"id": id, "existing": existing})
	case "delete":
		result, e := d.ExecContext(r, "DELETE FROM posts WHERE owner=$1 AND id::text=$2", a.ID, f.ID)
		if e != nil {
			return problem(e)
		}
		if n, _ := result.RowsAffected(); n == 0 {
			return web.Abort(404)
		}
		return web.JSON(M{})
	}
	return web.Abort(404)
}
func owns(r *web.Request, owner, id string, photo bool) bool {
	var ext string
	return db.From(r).QueryRowContext(r, "UPDATE media SET created=now() WHERE owner=$1 AND id::text=$2 RETURNING ext", owner, id).Scan(&ext) == nil && (!photo || ext == "jpg")
}
func Media(r *web.Request) *web.Response {
	id := r.PathValue("id")
	var ext string
	owner := ""
	if a := current(r); a != nil {
		owner = a.ID
	}
	if db.From(r).QueryRowContext(r, `SELECT ext FROM media WHERE id::text=$1 AND (owner::text=$2 OR EXISTS(SELECT FROM visible_posts(nullif($2,'')::uuid) WHERE media_id=$1) OR EXISTS(SELECT FROM users WHERE avatar=$1 AND NOT suspended AND NOT EXISTS(SELECT FROM blocks WHERE member=nullif($2,'')::uuid AND target=identity)))`, id, owner).Scan(&ext) != nil {
		return web.Abort(404)
	}
	return readMedia(r, id+"."+ext, r.Method, r.Header.Get("Range")).WithHeader("Cache-Control", "private, no-store").WithHeader("X-Content-Type-Options", "nosniff")
}
func Upload(r *web.Request) *web.Response {
	a := current(r)
	if a == nil {
		return web.Abort(401)
	}
	req, err := http.NewRequestWithContext(r, "POST", "http://media:8070/", r.Body)
	if err != nil {
		return problem(err)
	}
	res, e := http.DefaultClient.Do(req)
	if e != nil {
		return fail("Upload interrupted. Try again.")
	}
	defer res.Body.Close()
	if res.StatusCode == 422 || res.StatusCode == 429 {
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 160))
		return fail(strings.TrimSpace(string(msg)))
	}
	ext := res.Header.Get("X-Format")
	id := uuid.NewString()
	if res.StatusCode != 200 || !uploadName.MatchString(id+"."+ext) || res.ContentLength <= 0 || res.ContentLength > 50<<20 {
		return fail("Upload failed. Try again.")
	}
	name := id + "." + ext
	if e = storeMedia(r, name, res.Body, res.ContentLength); e != nil {
		return fail("Upload incomplete. Try again.")
	}
	if _, e = db.From(r).ExecContext(r, "INSERT INTO media(id,owner,ext) VALUES($1,$2,$3)", id, a.ID, ext); e != nil {
		removeMedia(context.WithoutCancel(r), name)
		return problem(e)
	}
	return web.JSON(M{"id": id, "video": ext != "jpg"})
}

func savePost(r context.Context, account *Account, source string, f Form) (id string, existing bool, err error) {

	owner := account.ID
	models, _ := json.Marshal(f.Models)
	err = db.Transaction(r, func(ctx context.Context) error {
		tx := db.From(ctx)
		var active bool
		if e := tx.QueryRowContext(ctx, "SELECT revision=$2 AND NOT suspended FROM users WHERE identity=$1 FOR UPDATE", owner, account.Revision).Scan(&active); e != nil {
			return e
		}
		if !active {
			return staleAccount
		}
		if _, e := tx.ExecContext(ctx, "INSERT INTO sources(url) VALUES($1) ON CONFLICT DO NOTHING", source); e != nil {
			return e
		}
		var visible bool
		if err := tx.QueryRowContext(ctx, "SELECT available FROM sources WHERE url=$1 FOR UPDATE", source).Scan(&visible); err != nil {
			return err
		}
		if !visible {
			return hiddenSource
		}
		lookup := func() error { var e error; id, e = duplicate(ctx, owner, source); return e }
		if err := lookup(); err == nil {
			existing = true
			return nil
		} else if err != sql.ErrNoRows {
			return err
		}
		// The account lock serializes new posts. Reuse the ten-minute event window
		// so deleting a post cannot reset the limit. Duplicate retries skip it.
		bucket := codeHash("publish", owner)
		var recent int
		if e := tx.QueryRowContext(ctx, "SELECT count(*) FROM auth_events WHERE bucket=$1 AND stamp>clock_timestamp()-interval '10 minutes'", bucket).Scan(&recent); e != nil {
			return e
		}
		if recent >= 5 {
			return tooManyPosts
		}
		err := tx.QueryRowContext(ctx, `INSERT INTO posts(owner,source_url,description,models,media_id,alt,original_url)
 SELECT identity,$2,$3,$4,$5,$6,NULLIF($7,$2) FROM users WHERE identity=$1
 ON CONFLICT(owner,source_url) DO NOTHING RETURNING id`, owner, source, strings.TrimSpace(f.Description), string(models), f.Media, f.Alt, f.URL).Scan(&id)
		if err == sql.ErrNoRows {
			existing = true
			return lookup()
		}
		if err == nil {
			_, err = tx.ExecContext(ctx, "INSERT INTO auth_events(bucket) VALUES($1)", bucket)
		}
		return err
	})
	return
}

func duplicate(ctx context.Context, owner, source string) (string, error) {
	var id string
	var removed bool
	err := db.From(ctx).QueryRowContext(ctx, `SELECT p.id,p.removed FROM posts p JOIN sources s ON s.url=p.source_url WHERE p.owner=$1 AND coalesce(s.canonical,s.url)=(SELECT coalesce(canonical,url) FROM sources WHERE url=$2) ORDER BY p.removed DESC LIMIT 1`, owner, source).Scan(&id, &removed)
	if removed {
		return "", removedPost
	}
	return id, err
}
