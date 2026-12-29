package reader

import (
	_ "embed"
	"encoding/json"
	"net/url"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

//go:embed providers.json
var registry []byte

type Provider struct {
	Name, Pattern string
	match         *regexp.Regexp
}

var providers []Provider

//go:embed models.json
var catalog []byte
var Models []string

func init() {
	if err := json.Unmarshal(catalog, &Models); err != nil {
		panic(err)
	}
	if err := json.Unmarshal(registry, &providers); err != nil {
		panic(err)
	}
	for i, p := range providers {
		providers[i].match = regexp.MustCompile("^https://" + p.Pattern + "$")
	}
}
func providerName(url string) string {
	for _, p := range providers {
		if p.match.MatchString(url) {
			return p.Name
		}
	}
	return ""
}
func providerSearch(query string) string {
	for _, p := range providers {
		if strings.EqualFold(query, p.Name) {
			return p.match.String() + "|^demo:" + regexp.QuoteMeta(p.Name) + "$"
		}
	}
	return ""
}

//go:embed private-params.txt
var privateParams string

var privateParam = regexp.MustCompile("(?i)" + strings.TrimSpace(privateParams))

// Deduplicate by provider path. Keep the submitted URL for the member redirect.
func publicSource(link string) string {
	if len(link) > 4096 || strings.IndexFunc(link, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) >= 0 {
		return ""
	}
	base := link
	if i := strings.IndexAny(link, "?#"); i >= 0 {
		base = link[:i]
	}
	suffix, err := url.QueryUnescape(link[len(base):])
	if err != nil || !utf8.ValidString(suffix) || privateParam.MatchString(suffix) {
		return ""
	}
	base = strings.TrimSuffix(base, "/")
	if providerName(base) == "" {
		return ""
	}
	return base
}
