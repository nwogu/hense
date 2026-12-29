package reader

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/web"
	"strings"
)

func safety(r *web.Request, a *Account, action string, f Form) *web.Response {
	d := db.From(r)
	var target string
	if action == "report" && f.ID == "" {
		if d.QueryRowContext(r, "SELECT identity FROM users WHERE profile_id=$1 AND handle=$2 AND NOT suspended", f.Target, f.Handle).Scan(&target) != nil || target == a.ID {
			return fail("Profile unavailable.")
		}
	}
	switch action {
	case "report":
		reason := strings.TrimSpace(f.Body)
		if reason == "" || len(reason) > 1000 {
			return fail("Please give a short reason.")
		}
		if f.ID != "" {
			var ok bool
			if d.QueryRowContext(r, "SELECT EXISTS(SELECT FROM visible_posts($1) WHERE id=$2 AND owner IS DISTINCT FROM $1)", a.ID, f.ID).Scan(&ok) != nil || !ok {
				return fail("Post unavailable.")
			}
		}
		if _, e := d.ExecContext(r, "INSERT INTO reports(reporter,post,target,reason) VALUES($1,nullif($2,'')::uuid,nullif($3,'')::uuid,$4)", a.ID, f.ID, target, reason); e != nil {
			return problem(e)
		}
	case "review":
		if !a.Moderator {
			return web.Abort(403)
		}
		decision := "dismiss"
		if f.Enabled {
			decision = "remove"
		}
		err := db.Transaction(r, func(ctx context.Context) error {
			tx := db.From(ctx)
			var post, target string
			if err := tx.QueryRowContext(ctx, `UPDATE reports SET reviewer=$1,reviewed=now(),decision=$2 WHERE id=$3 AND decision IS NULL RETURNING coalesce(post::text,''),coalesce(target::text,'')`, a.ID, decision, f.ID).Scan(&post, &target); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, "INSERT INTO moderation_log(report,reviewer,subject,decision) VALUES($1,$2,$3,$4)", f.ID, a.ID, post+target, decision); err != nil {
				return err
			}
			if !f.Enabled {
				return nil
			}
			if post != "" {
				_, e := tx.ExecContext(ctx, "UPDATE posts SET removed=true WHERE id=$1", post)
				return e
			}
			return tx.QueryRowContext(ctx, "UPDATE users SET suspended=true,revision=gen_random_uuid() WHERE identity=$1 AND NOT moderator RETURNING identity", target).Scan(&target)
		})
		if err != nil {
			return problem(err)
		}
	}
	return web.JSON(M{})
}

var lists = map[string]string{
	"/blocked":    `SELECT profile_id,'',handle,'' FROM blocks JOIN users ON identity=target WHERE member=$1 AND NOT suspended ORDER BY handle`,
	"/moderation": `SELECT r.id,coalesce(r.post::text,''),coalesce(u.handle,''),r.reason FROM reports r LEFT JOIN users u ON u.identity=r.target WHERE decision IS NULL AND $1::uuid= (SELECT identity FROM users WHERE identity=$1 AND moderator) ORDER BY created`,
	"/notifications": `SELECT c.id,c.post,u.handle,left(c.body,180) FROM replies c JOIN visible_posts($1) p ON p.id=c.post JOIN users u ON u.identity=c.author LEFT JOIN replies parent ON parent.id=c.parent
 WHERE coalesce(parent.author,p.owner)=$1 AND c.author<>$1 AND EXISTS(SELECT FROM visible_replies($1,c.post) v WHERE v.id=c.id) ORDER BY c.created DESC LIMIT 50`,
}

func isList(path string) bool { return lists[path] != "" }
func listPage(r *web.Request, a *Account) *web.Response {
	path := r.URL.Path
	if a == nil || path == "/moderation" && !a.Moderator {
		return web.Abort(403)
	}
	rows, e := db.From(r).QueryContext(r, lists[path], a.ID)
	if e != nil {
		return web.Abort(503)
	}
	defer rows.Close()
	items := []M{}
	for rows.Next() {
		var id, post, handle, body string
		if rows.Scan(&id, &post, &handle, &body) != nil {
			return web.Abort(503)
		}
		items = append(items, M{"id": id, "post": post, "handle": handle, "body": body})
	}
	if rows.Err() != nil {
		return web.Abort(503)
	}
	return inertia.Render("Feed", inertia.Props{"draftKey": draftKey(a.ID), "path": path, "me": a, "items": items, "posts": []Post{}, "csrf": r.Session().Token()}).WithHeader("Cache-Control", "private, no-store")
}
