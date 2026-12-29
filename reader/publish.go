package reader

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/web"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var handlePattern = regexp.MustCompile("^[a-z0-9_]{3,24}$")

var removedPost = errors.New("This post was removed by moderation. Your draft is still saved.")
var staleAccount = errors.New("Your session changed. Sign in again before publishing.")
var hiddenSource = errors.New("This link was previously hidden on Hense. Use a new public share link.")
var busyReader = errors.New("reader busy")

func inspect(r context.Context, source, mode string) (json.RawMessage, error) {
	ctx, cancel := context.WithTimeout(r, 40*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", "http://inspector:8080/"+mode+"?url="+url.QueryEscape(source), nil)
	var known string
	var available bool
	if err := db.From(r).QueryRowContext(r, "SELECT coalesce(canonical,''),available FROM sources WHERE url=$1", source).Scan(&known, &available); err == nil && !available {
		return nil, hiddenSource
	} else if err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	if known != "" {
		req.Header.Set("X-Expected-Source", known)
	}
	res, e := http.DefaultClient.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode == 429 {
		return nil, busyReader
	}
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("share unavailable")
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, 128<<10))
	if e != nil || !json.Valid(b) {
		return nil, fmt.Errorf("invalid response")
	}
	if string(b) == "false" {
		return nil, fmt.Errorf("unavailable source")
	}
	if (mode == "preview" && b[0] != '[') || (mode == "check" && string(b) != "true") {
		return nil, fmt.Errorf("unexpected response")
	}
	canonical := res.Header.Get("X-Source")
	if canonical != "" && (providerName(canonical) == "" || providerName(canonical) != providerName(source)) {
		return nil, fmt.Errorf("unexpected provider")
	}
	// Verify this submission only. Never change the visibility of earlier posts.
	result, e := db.From(r).ExecContext(r, `INSERT INTO sources(url,canonical) VALUES($1,nullif($2,''))
 ON CONFLICT(url) DO UPDATE SET canonical=coalesce(sources.canonical,excluded.canonical),checked_at=now()
 WHERE sources.available AND (sources.canonical IS NULL OR excluded.canonical IS NULL OR sources.canonical=excluded.canonical)`, source, canonical)
	if e != nil {
		return nil, e
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return nil, fmt.Errorf("source hidden or destination changed")
	}
	return b, nil
}

type Form struct {
	Enabled                                                              bool
	Target, Reply, Parent, Body                                          string
	Handle, Name, Bio, Avatar, URL, Description, Media, Alt, Preview, ID string
	Models                                                               []string
}

func Write(r *web.Request) *web.Response {
	a := current(r)
	var f Form
	if json.NewDecoder(r.Body).Decode(&f) != nil {
		return fail("Check your fields.")
	}
	action := r.PathValue("action")
	if action == "read" {
		return recordRead(r, a, f)
	}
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
	case "preview":
		source := publicSource(f.URL)
		if source == "" {
			return fail("Paste a supported public conversation link.")
		}
		b, e := inspect(r, source, "preview")
		if e != nil {
			if e == hiddenSource {
				return fail(e.Error())
			}
			if e == busyReader {
				return fail("All readers are busy. Try again shortly.")
			}
			if providerName(source) == "Claude" {
				return fail("Hense couldn’t read this Claude chat while signed out. A verification screen may be blocking the preview.")
			}
			return fail("Could not verify this chat. Check that the link opens while signed out and try again.")
		}
		var id string
		if e = d.QueryRowContext(r, "INSERT INTO previews(owner,url,messages) VALUES($1,$2,$3) RETURNING id", a.ID, f.URL, string(b)).Scan(&id); e != nil {
			return problem(e)
		}
		return web.JSON(M{"id": id, "messages": b})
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
		var original string
		var messages []byte
		if source == "" || d.QueryRowContext(r, "SELECT url,messages FROM previews WHERE owner=$1 AND id::text=$2 AND created>now()-interval '30 minutes'", a.ID, f.Preview).Scan(&original, &messages) != nil || original != f.URL {
			return web.JSON(M{"error": "Check the conversation again before publishing.", "expired": true}).WithStatus(422)
		}
		if f.Media != "" && !owns(r, a.ID, f.Media, false) {
			return fail("Select the attachment again.")
		}
		if found, err := duplicate(r, a.ID, source); err == removedPost {
			return fail(err.Error())
		} else if err == nil {
			return web.JSON(M{"id": found, "existing": true})
		}
		check, e := inspect(r, source, "check")
		if e == hiddenSource {
			return fail(e.Error())
		}
		if e == busyReader {
			return fail("All readers are busy. Try publishing again shortly.")
		}
		if e != nil || string(check) != "true" {
			return fail("We couldn’t confirm public access. Check the original and retry.")
		}
		id, existing, e := savePost(r, a, source, messages, f)
		if e == removedPost || e == staleAccount {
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

func savePost(r context.Context, account *Account, source string, messages []byte, f Form) (id string, existing bool, err error) {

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
		var visible bool
		if err := tx.QueryRowContext(ctx, "SELECT available FROM sources WHERE url=$1 FOR UPDATE", source).Scan(&visible); err != nil || !visible {
			return fmt.Errorf("source no longer public")
		}
		lookup := func() error { var e error; id, e = duplicate(ctx, owner, source); return e }
		if err := lookup(); err == nil {
			existing = true
			return nil
		} else if err != sql.ErrNoRows {
			return err
		}
		err := tx.QueryRowContext(ctx, `INSERT INTO posts(owner,source_url,description,preview,models,media_id,alt,original_url)
 SELECT identity,$2,$3,$4,$5,$6,$7,NULLIF($8,$2) FROM users WHERE identity=$1
 ON CONFLICT(owner,source_url) DO NOTHING RETURNING id`, owner, source, strings.TrimSpace(f.Description), string(messages), string(models), f.Media, f.Alt, f.URL).Scan(&id)
		if err == sql.ErrNoRows {
			existing = true
			return lookup()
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
