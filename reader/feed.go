package reader

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"github.com/google/uuid"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/web"
	"log"
	"os"
	"strconv"
	"strings"
	"time"
)

type Post struct {
	Demo        bool   `json:"demo,omitempty"`
	PublicID    string `json:"publicId"`
	Available   bool   `json:"available"`
	Likes       int    `json:"likes"`
	Replies     int    `json:"replies"`
	Liked       bool   `json:"liked"`
	Following   bool   `json:"following"`
	Provider    string `json:"provider"`
	published   time.Time
	Bio         string          `json:"bio"`
	Name        string          `json:"name"`
	Avatar      string          `json:"avatar"`
	Media       string          `json:"media"`
	Video       bool            `json:"video"`
	Alt         string          `json:"alt"`
	Models      json.RawMessage `json:"models"`
	Owner       bool            `json:"owner"`
	ID          string          `json:"id"`
	Handle      string          `json:"handle"`
	Description string          `json:"description"`
	Source      string          `json:"source"`
	Date        string          `json:"date"`
}

// Resolve the provider locally. Never serialize the raw source URL.
const feed = `SELECT p.published_at,p.id,coalesce(u.handle,p.handle),p.description,coalesce(u.profile_id::text,''),s.available,

to_char(p.published_at AT TIME ZONE 'UTC','Mon DD'),coalesce(u.name,''),coalesce(u.avatar,''),p.media_id,coalesce(m.ext!='jpg',false),p.alt,p.models,coalesce(p.owner::text=$4,false),coalesce(u.bio,''),
(SELECT count(*) FROM likes WHERE post=p.id),(SELECT count(*) FROM visible_replies(nullif($4,'')::uuid,p.id)),
EXISTS(SELECT FROM likes WHERE post=p.id AND member=nullif($4,'')::uuid),
EXISTS(SELECT FROM follows WHERE target=p.owner AND member=nullif($4,'')::uuid),s.url
FROM visible_posts(nullif($4,'')::uuid) p JOIN sources s ON s.url=p.source_url
LEFT JOIN users u ON p.owner=u.identity LEFT JOIN media m ON m.id::text=p.media_id
WHERE ($9='' OR s.url ~ $9) AND ($3='' OR coalesce(u.handle,p.handle)=$3) AND ($1='' OR p.id::text=$1) AND
($2='' OR ($8<>'' AND s.url ~ $8) OR strpos(lower(coalesce(u.name,'')||' '||coalesce(u.handle,p.handle)||' '||p.description),lower($2))>0)
AND ($7<>'/following' OR EXISTS(SELECT FROM follows WHERE target=p.owner AND member=nullif($4,'')::uuid))
AND ($7<>'/likes' OR EXISTS(SELECT FROM likes WHERE post=p.id AND member=nullif($4,'')::uuid))
AND ($5::timestamptz IS NULL OR (p.published_at,p.id)<($5,$6::uuid)) ORDER BY p.published_at DESC,p.id DESC LIMIT $10`

func Show(r *web.Request) *web.Response {
	if strings.HasPrefix(r.Host, "127.0.0.1:") {
		return web.Redirect(os.Getenv("APP_URL") + r.URL.RequestURI())
	}
	me := current(r)
	owner := ""
	if me != nil {
		owner = me.ID
	}
	if me == nil && (r.URL.Path == "/following" || r.URL.Path == "/likes") {
		return web.Redirect("/")
	}
	if isList(r.URL.Path) {
		shareHead(r, nil, nil, "")
		return listPage(r, me)
	}
	profileFollowing := false
	handle := r.PathValue("handle")
	var profile *Account
	if handle != "" {
		profile = &Account{Handle: handle}
		if handle != "local" && db.From(r).QueryRowContext(r, "SELECT profile_id,name,bio,avatar,EXISTS(SELECT FROM follows WHERE target=users.identity AND member=nullif($2,'')::uuid) FROM users WHERE handle=$1 AND NOT suspended AND NOT EXISTS(SELECT FROM blocks WHERE member=nullif($2,'')::uuid AND target=identity)", handle, owner).Scan(&profile.PublicID, &profile.Name, &profile.Bio, &profile.Avatar, &profileFollowing) != nil {
			return web.Abort(404)
		}
	}
	id := r.PathValue("id")
	q, tool := "", ""
	if r.URL.Path == "/explore" {
		q = strings.TrimSpace(r.URL.Query().Get("q"))
		tool = r.URL.Query().Get("tool")
		if tool != "" && providerSearch(tool) == "" {
			return web.Abort(400)
		}
	}
	if len(q) > 256 {
		return web.Abort(400)
	}
	var before any
	var cursor any
	after := r.URL.Query().Get("after")
	if after != "" {
		stamp, key, _ := strings.Cut(after, "_")
		t, e := time.Parse(time.RFC3339Nano, stamp)
		if e != nil || uuid.Validate(key) != nil {
			return web.Abort(400)
		}
		before = t
		cursor = key
	}
	term := strings.TrimPrefix(q, "@")
	people := []Account{}
	if term != "" {
		rows, e := db.From(r).QueryContext(r, `SELECT handle,name,bio,avatar FROM users WHERE handle IS NOT NULL AND NOT suspended AND NOT EXISTS(SELECT FROM blocks WHERE member=nullif($2,'')::uuid AND target=identity) AND (strpos(handle,lower($1))>0 OR strpos(lower(name),lower($1))>0) ORDER BY (handle=lower($1)) DESC,handle LIMIT 8`, term, owner)
		if e != nil {
			return problem(e)
		}
		for rows.Next() {
			var a Account
			if rows.Scan(&a.Handle, &a.Name, &a.Bio, &a.Avatar) != nil {
				rows.Close()
				return web.Abort(503)
			}
			people = append(people, a)
		}
		rows.Close()
	}
	limit := 25
	if n, e := strconv.Atoi(r.Header.Get("X-Restore-Posts")); e == nil && n > 25 && n <= 250 {
		limit = n
	}
	canOpen := me != nil || guestChats(r)
	rows, err := db.From(r).QueryContext(r, feed, id, term, handle, owner, before, cursor, r.URL.Path, providerSearch(term), providerSearch(tool), limit+1)
	if err != nil {
		log.Print(err)
		return web.Abort(503)
	}
	defer rows.Close()
	posts := []Post{}
	for rows.Next() {
		var p Post
		if err := rows.Scan(&p.published, &p.ID, &p.Handle, &p.Description, &p.PublicID, &p.Available, &p.Date, &p.Name, &p.Avatar, &p.Media, &p.Video, &p.Alt, &p.Models, &p.Owner, &p.Bio, &p.Likes, &p.Replies, &p.Liked, &p.Following, &p.Provider); err != nil {
			log.Print(err)
			return web.Abort(500)
		}
		if os.Getenv("APP_ENV") == "local" && strings.HasPrefix(p.Provider, "demo:") {
			p.Demo = true
			p.Provider = strings.TrimPrefix(p.Provider, "demo:")
		} else {
			p.Provider = providerName(p.Provider)
		}
		if !p.Demo && p.Available && canOpen && p.Provider != "" {
			p.Source = "/original/" + p.ID
		}
		posts = append(posts, p)
	}
	if rows.Err() != nil {
		return web.Abort(503)
	}
	if id != "" && len(posts) == 0 {
		return web.Abort(404)
	}
	next := ""
	if len(posts) > limit {
		posts = posts[:limit]
		last := posts[limit-1]
		next = last.published.UTC().Format(time.RFC3339Nano) + "_" + last.ID
	}
	shareHead(r, profile, posts, tool)
	var page any = posts
	if after != "" {
		page = inertia.Merge(posts)
	}
	return inertia.Render("Feed", inertia.Props{"people": people, "tool": tool, "profileFollowing": profileFollowing, "posts": page, "next": next, "draftKey": draftKey(owner), "query": q, "path": r.URL.Path, "me": me, "profile": profile, "csrf": r.Session().Token()}).WithHeader("Cache-Control", "private, no-store")
}

func draftKey(owner string) string {
	if owner == "" {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte("draft:"+owner)))
}

// A missing setting never enables guest access.
func guestChats(r *web.Request) bool {
	var enabled bool
	return db.From(r).QueryRowContext(r, "SELECT allow_guests FROM chat_access").Scan(&enabled) == nil && enabled
}

func Original(r *web.Request) *web.Response {
	me := current(r)
	var viewer any
	if me != nil {
		viewer = me.ID
	} else if !guestChats(r) {
		return web.Abort(401)
	}
	var other bool
	var dest, source string
	err := db.From(r).QueryRowContext(r, `SELECT coalesce(p.original_url,s.url),s.url,p.owner IS DISTINCT FROM $1::uuid FROM visible_posts($1) p JOIN sources s ON s.url=p.source_url WHERE p.id::text=$2 AND s.available`, viewer, r.PathValue("id")).Scan(&dest, &source, &other)
	if clean := publicSource(dest); err != nil || clean == "" || clean != publicSource(source) {
		return web.Abort(404)
	}
	if me != nil && other && r.Method == "GET" && r.Header.Get("Sec-Purpose") == "" && r.Header.Get("Purpose") == "" {
		// Count active members once per day without storing which chat they opened.
		_, _ = db.From(r).ExecContext(r, "INSERT INTO reads(member) VALUES($1) ON CONFLICT DO NOTHING", me.ID)
	}
	return web.Redirect(dest).WithHeader("Cache-Control", "private, no-store").WithHeader("Referrer-Policy", "no-referrer")
}
