package reader

import (
	"encoding/xml"
	"net/url"
	"strings"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/head"
	"go.laravel.com/web"
)

type schema map[string]any

func (s schema) SchemaType() string { return s["@type"].(string) }

// Keep nested fields in a fixed order so Inertia generates one stable schema key.
type publicAuthor struct {
	Type   string `json:"@type"`
	Name   string `json:"name"`
	Handle string `json:"alternateName"`
	URL    string `json:"url"`
}

func person(name, handle string) publicAuthor {
	if name == "" {
		name = "@" + handle
	}
	return publicAuthor{"Person", name, "@" + handle, site + "/u/" + handle}
}

func shareHead(r *web.Request, profile *Account, posts []Post, tool string) {
	var h head.Head
	switch {
	case r.PathValue("id") != "" && len(posts) > 0:
		p := posts[0]
		h = postCard(p).metadata(p.ID)
		published := p.published.UTC().Format(time.RFC3339)
		h.Meta["article:published_time"] = published
		if strings.TrimSpace(p.Description) != "" {
			h.Schemas = []head.Schema{schema{"@type": "SocialMediaPosting", "url": site + "/p/" + p.ID, "author": person(p.Name, p.Handle), "datePublished": published, "text": p.Description}}
		}
	case profile != nil:
		h = profileCard(*profile).metadata(profile.Handle)
		h.Schemas = []head.Schema{schema{"@type": "ProfilePage", "url": site + "/u/" + profile.Handle, "mainEntity": person(profile.Name, profile.Handle)}}
	case r.URL.Path == "/explore":
		c := exploreCard(tool)
		key := c.Tool
		if key == "" {
			key = "all"
		}
		h = c.metadata(key)
	case r.URL.Path == "/":
		h = shareCard{Kind: "home"}.metadata("index")
		h.Schemas = []head.Schema{schema{"@type": "WebSite", "name": "Hense", "url": site + "/"}}
	default:
		label := map[string]string{"/likes": "Likes", "/following": "Following", "/blocked": "Blocked accounts", "/moderation": "Reports", "/notifications": "Notifications"}[r.URL.Path]
		head.Merge(r, head.Head{Title: label, Robots: "noindex, nofollow"})
		return
	}
	h.Robots = "max-image-preview:large"
	if r.URL.Path == "/explore" && r.URL.Query().Get("q") != "" {
		h.Robots = "noindex, follow"
		h.Canonical = nil
	} else if cursor := r.URL.Query().Get("after"); cursor != "" && r.PathValue("id") == "" {
		u, _ := url.Parse(h.Meta["og:url"])
		params := u.Query()
		params.Set("after", cursor)
		u.RawQuery = params.Encode()
		h.Canonical = head.CanonicalURL(u.String())
		h.Schemas = nil
		if len(posts) == 0 {
			h.Robots = "noindex, follow"
		}
	}
	head.Merge(r, h)
}

type sitemapURL struct {
	Loc string `xml:"loc"`
}

// Keep the MVP sitemap within the single-file limit. All older entries remain
// reachable through real pagination links.
func Sitemap(r *web.Request) *web.Response {
	entries := []sitemapURL{{site + "/"}, {site + "/explore"}}
	rows, err := db.From(r).QueryContext(r, `SELECT path FROM (
 SELECT '/p/'||id AS path,published_at AS stamp FROM visible_posts(NULL)
 UNION ALL SELECT '/u/'||handle,NULL FROM users WHERE handle IS NOT NULL AND NOT suspended
 ) pages ORDER BY stamp DESC NULLS LAST,path LIMIT 49998`)
	if err != nil {
		return web.Abort(503)
	}
	defer rows.Close()
	for rows.Next() {
		var path string
		if err := rows.Scan(&path); err != nil {
			return web.Abort(503)
		}
		entries = append(entries, sitemapURL{site + path})
	}
	if rows.Err() != nil {
		return web.Abort(503)
	}
	data, err := xml.Marshal(struct {
		XMLName xml.Name     `xml:"http://www.sitemaps.org/schemas/sitemap/0.9 urlset"`
		URLs    []sitemapURL `xml:"url"`
	}{URLs: entries})
	if err != nil {
		return web.Abort(503)
	}
	return web.Text(xml.Header+string(data)).WithHeader("Content-Type", "application/xml; charset=utf-8").WithHeader("Cache-Control", "public, max-age=300")
}
