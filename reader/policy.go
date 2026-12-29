package reader

import (
	"os"

	"go.laravel.com/head"
	"go.laravel.com/inertia"
	"go.laravel.com/web"
)

func Policy(r *web.Request) *web.Response {
	title := "Privacy Policy"
	if r.URL.Path == "/terms" {
		title = "Terms of Use"
	}
	head.Merge(r, head.Head{Title: title})
	return inertia.Render("Policy", inertia.Props{"title": title, "privacy": r.URL.Path == "/privacy", "operator": os.Getenv("HENSE_OPERATOR"), "contact": os.Getenv("HENSE_CONTACT")})
}
