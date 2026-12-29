package bootstrap

import (
	"app/database/migrations"
	"app/reader"
	"app/resources"
	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
	"go.laravel.com/inertia"
	"go.laravel.com/routing"
	"go.laravel.com/web"
	"time"
)

func Options() laravel.Options {
	return laravel.Options{
		Routes: laravel.Routes{Health: "/up", Bare: func(r *routing.Router, _ *config.Config) {
			r.Get("/og/{kind}/{file}", reader.ShareImage)
			r.Get("/sitemap.xml", reader.Sitemap)
		}, Web: func(r *routing.Router, _ *config.Config) {
			r.Get("/", reader.Show)
			r.Get("/privacy", reader.Policy)
			r.Get("/terms", reader.Policy)
			r.Get("/following", reader.Show)
			r.Get("/likes", reader.Show)
			for _, path := range []string{"/notifications", "/blocked", "/moderation"} {
				r.Get(path, reader.Show)
			}
			r.Get("/replies/{id}", reader.Replies)
			r.Get("/explore", reader.Show)
			r.Get("/u/{handle}", reader.Show)
			r.Get("/media/{id}", reader.Media)
			r.Post("/auth/{action}", reader.Auth)
			r.Post("/write/{action}", reader.Write).Timeout(50 * time.Second)
			r.Post("/upload", reader.Upload).Limits(web.Limits{Body: 51 << 20}).Timeout(2 * time.Minute)
			r.Get("/p/{id}", reader.Show)
			r.Get("/original/{id}", reader.Original)
		}},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Web.Append(inertia.Middleware{ErrorPage: "Error"})
		},
		Views:      resources.Views,
		Migrations: migrations.All,
		Commands:   []laravel.Command{reader.ClearLegacyChats{}},
		Schedule:   reader.Schedule,
		Drivers:    []db.Driver{postgres.Driver},
	}
}
