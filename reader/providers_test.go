package reader

import "testing"

func TestProviderLinks(t *testing.T) {
	for link, expected := range map[string]string{
		"https://chatgpt.com/s/cx_0123456789abcdef0123456789abcdef":                              "Codex",
		"https://chatgpt.com/s/cx_0123456789abcdef0123456789abcdef?no_universal_links=1":         "Codex",
		"https://chatgpt.com/s/cx_0123456789abcdef0123456789abcdef?no_universal_links=1&token=x": "",
		"https://chatgpt.com/s/cx_wrong":                                                         "",
		"https://chatgpt.com/codex/tasks/123456":                                                 "",
		"https://share.gemini.google/AbcDeFgHij":                                                 "Gemini",
		"https://gemini.google.com/share/abcdef123456":                                           "Gemini",
		"https://chatgpt.com/share/12345678-1234-1234-1234-123456789abc":                         "ChatGPT",
		"https://claude.ai/share/12345678-1234-1234-1234-123456789abc":                           "Claude",
		"https://cursor.com/s/abc123":                                                            "Cursor",
		"https://cursor.com/dashboard/shared-chats?shareId=abc123":                               "",
		"https://v0.app/sample/chat/hello-world":                                                 "v0",
		"https://www.perplexity.ai/session/12345678-1234-1234-1234-123456789abc":                 "Perplexity",
		"https://grok.com/share/abc123456789":                                                    "Grok",
		"https://claude.ai/chat/12345678-1234-1234-1234-123456789abc":                            "",
		"https://example.lovable.app/":                                                           "",
		"https://replit.com/join/abc":                                                            "",
		"https://bolt.new/":                                                                      "",
		"https://cursor.com/s/abc123?key=private":                                                "",
		"https://gemini.google.com.example.org/share/abcdef123456":                               "",
	} {
		if got := providerName(link); got != expected {
			t.Errorf("%s matched %q, want %q", link, got, expected)
		}
	}
}

func TestModelTags(t *testing.T) {
	seen := map[string]bool{}
	for _, name := range Models {
		if name == "" || seen[name] {
			t.Fatalf("invalid or duplicate tag %q", name)
		}
		seen[name] = true
	}
	for _, name := range []string{"GPT-5", "Claude Sonnet 4.6", "Gemini 3 Pro", "Composer", "v0"} {
		if !seen[name] {
			t.Errorf("missing tag %q", name)
		}
	}
}

func TestPublicSource(t *testing.T) {
	for _, base := range []string{
		"https://chatgpt.com/share/12345678-1234-1234-1234-123456789abc",
		"https://chatgpt.com/s/cx_0123456789abcdef0123456789abcdef",
		"https://claude.ai/share/12345678-1234-1234-1234-123456789abc",
		"https://share.gemini.google/QAtest123",
		"https://gemini.google.com/share/abcdef123456",
		"https://g.co/gemini/share/abc123",
		"https://grok.com/share/abc123456789",
		"https://www.perplexity.ai/search/12345678-1234-1234-1234-123456789abc",
		"https://v0.dev/chat/hello-world",
		"https://cursor.com/s/abc123",
		"https://lovable.dev/projects/12345678-1234-1234-1234-123456789abc",
		"https://replit.com/@test/project",
		"https://bolt.new/~/abc123",
	} {
		for _, suffix := range []string{"", "?no_universal_links=1", "/?lang=en&view=a%2Bb&view=2#turn-3", "#turn-5"} {
			if got := publicSource(base + suffix); got != base {
				t.Errorf("%s became %q", base+suffix, got)
			}
		}
		for _, suffix := range []string{"?token=x", "?lang=en&ACCESS_%54oken=x", "#secret=1", "?apiKey=x", "?inviteCode=x", "?auth=x", "?session_id=x", "?sig=x", "?key=x", "?redirect=https%3A%2F%2Fexample.org", "?view=%zz", "?view=%ff", "?view=\x00", "?foo=a\r\nLocation:x", "/extra?view=1"} {
			if publicSource(base+suffix) != "" {
				t.Errorf("accepted %s", base+suffix)
			}
		}
	}
}
