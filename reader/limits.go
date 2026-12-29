package reader

import (
	"context"
	"database/sql"
	"go.laravel.com/db"
	"go.laravel.com/web"
	"net"
	"net/netip"
	"os"
)

// Keep in sync with https://www.cloudflare.com/ips/ (IPv4 and IPv6).
var cloudflare = func() []netip.Prefix {
	var networks []netip.Prefix
	for _, block := range []string{
		"173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
		"108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
		"162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
		"2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
	} {
		networks = append(networks, netip.MustParsePrefix(block))
	}
	return networks
}()

func budgetIP(r *web.Request) string {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	// Only the loopback-bound production service has Caddy overwrite X-Hense-IP.
	if os.Getenv("HENSE_BEHIND_CADDY") != "true" {
		return host
	}
	peer, err := netip.ParseAddr(r.Header.Get("X-Hense-IP"))
	if err != nil {
		return host
	}
	peer = peer.Unmap()
	for _, network := range cloudflare {
		if network.Contains(peer) {
			visitor, err := netip.ParseAddr(r.Header.Get("CF-Connecting-IP"))
			if err == nil && visitor.Zone() == "" {
				return visitor.Unmap().String()
			}
			break
		}
	}
	return peer.String()
}

func budget(r *web.Request, email, action string) bool {
	host := budgetIP(r)
	limit := 5
	if action == "verify" {
		limit = 15
	}
	return db.Transaction(r, func(ctx context.Context) error {
		d := db.From(ctx)
		for _, rule := range []struct {
			key string
			max int
		}{{"client:" + host, 10 * limit}, {"email:" + email, limit}} {
			bucket := codeHash(action, rule.key)
			if _, e := d.ExecContext(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1,1))", bucket); e != nil {
				return e
			}
			var n int
			if e := d.QueryRowContext(ctx, "SELECT count(*) FROM auth_events WHERE bucket=$1 AND stamp>clock_timestamp()-interval '10 minutes'", bucket).Scan(&n); e != nil {
				return e
			}
			if n >= rule.max {
				return sql.ErrNoRows
			}
			if _, e := d.ExecContext(ctx, "INSERT INTO auth_events(bucket) VALUES($1)", bucket); e != nil {
				return e
			}
		}
		return nil
	}) == nil
}

func consumeCode(r *web.Request, email, sid, digest string) (string, error) {
	var purpose string
	err := db.Transaction(r, func(ctx context.Context) error {
		d := db.From(ctx)
		var match bool
		if e := d.QueryRowContext(ctx, `UPDATE codes SET attempts=attempts+1 WHERE email=$1 AND session_id=$2 AND issued>clock_timestamp()-interval '10 minutes' AND attempts<5 RETURNING digest=$3,purpose`, email, sid, digest).Scan(&match, &purpose); e != nil {
			return e
		}
		if !match {
			purpose = ""
			return nil
		}
		_, e := d.ExecContext(ctx, "DELETE FROM codes WHERE email=$1", email)
		return e
	})
	return purpose, err
}
