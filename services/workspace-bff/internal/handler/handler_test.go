package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/config"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/registry"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/session"
)

const origin = "https://workspace.test"

// sessions reads the persona from a cookie, as a real session store would.
type sessions struct {
	session.Service
	people map[string]session.Session
}

func (s sessions) Resolve(_ http.ResponseWriter, r *http.Request) (session.Session, error) {
	c, err := r.Cookie("session")
	if err != nil {
		return session.Session{}, httpx.ErrAuthRequired
	}
	if found, ok := s.people[c.Value]; ok {
		return found, nil
	}
	return session.Session{}, httpx.ErrAuthRequired
}

func (sessions) Ready(context.Context) error { return nil }

func credential(user string) func(context.Context, string, string) (string, error) {
	return func(_ context.Context, _, scope string) (string, error) {
		return "Bearer server-side-" + user + "-" + scope, nil
	}
}

var people = sessions{people: map[string]session.Session{
	"alice": {User: auth.Principal{Subject: "a", Name: "Alice", Roles: []string{"chat", "drive", "task"}}, CSRFToken: "csrf-alice", Credential: credential("alice")},
	"bob":   {User: auth.Principal{Subject: "b", Name: "Bob", Roles: []string{"chat", "task"}}, CSRFToken: "csrf-bob", Credential: credential("bob")},
}}

type upstream struct {
	*httptest.Server
	calls atomic.Int32
	last  atomic.Pointer[http.Request]
}

func newUpstream(t *testing.T, h http.HandlerFunc) *upstream {
	t.Helper()
	u := &upstream{}
	u.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u.calls.Add(1)
		u.last.Store(r.Clone(r.Context()))
		h(w, r)
	}))
	t.Cleanup(u.Close)
	return u
}

func items(n int) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"items":[`+strings.TrimSuffix(strings.Repeat(`{},`, n), ",")+`]}`)
	}
}

func bff(t *testing.T, chat, drive, task *upstream) http.Handler {
	t.Helper()
	raw, err := os.ReadFile("../../../../infra/registry/registry.json")
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "registry.json")
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	modules, err := registry.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	c := config.Config{PublicOrigin: origin, Upstreams: map[string]*url.URL{},
		UpstreamTimeout: 200 * time.Millisecond, DashboardTimeout: 200 * time.Millisecond}
	for name, u := range map[string]*upstream{"chat": chat, "drive": drive, "task": task} {
		c.Upstreams[name], _ = url.Parse(u.URL)
	}
	return New(c, people, modules)
}

func send(h http.Handler, method, path, user, body string, headers ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if user != "" {
		r.AddCookie(&http.Cookie{Name: "session", Value: user})
	}
	for i := 0; i < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func wantError(t *testing.T, w *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	var body struct {
		Error struct{ Code, Message, RequestID string }
	}
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	if w.Code != status || body.Error.Code != code || body.Error.RequestID == "" ||
		body.Error.RequestID != w.Header().Get("X-Request-ID") {
		t.Fatalf("got %d %s, want %d %s with a request ID", w.Code, w.Body, status, code)
	}
	if strings.Contains(w.Body.String(), "127.0.0.1") || strings.Contains(w.Body.String(), "server-side") {
		t.Fatalf("response leaks internals: %s", w.Body)
	}
}

func TestAccess(t *testing.T) {
	chat, drive, task := newUpstream(t, items(2)), newUpstream(t, items(3)), newUpstream(t, items(4))
	h := bff(t, chat, drive, task)

	for _, path := range []string{"/api/me", "/api/workspace/modules", "/api/workspace/dashboard", "/api/drive/files"} {
		wantError(t, send(h, "GET", path, "", ""), 401, "AUTH_REQUIRED")
	}
	wantError(t, send(h, "GET", "/api/drive/files", "bob", ""), 403, "FORBIDDEN")
	if drive.calls.Load() != 0 {
		t.Fatal("a forbidden request reached the drive API")
	}
	if w := send(h, "GET", "/api/workspace/modules", "bob", ""); strings.Contains(w.Body.String(), `"drive"`) ||
		!strings.Contains(w.Body.String(), `"chat"`) {
		t.Fatalf("wrong modules for bob: %s", w.Body)
	}
	w := send(h, "GET", "/api/me", "bob", "")
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), "server-side") {
		t.Fatalf("unsafe /api/me: %v %s", w.Header(), w.Body)
	}
}

func TestProxyIsolation(t *testing.T) {
	chat := newUpstream(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Set-Cookie", "evil=1")
		w.Header().Set("Server", "internal-name")
		w.Header().Set("Access-Control-Allow-Origin", "*")
		items(0)(w, r)
	})
	other := newUpstream(t, items(0))
	h := bff(t, chat, other, other)

	t.Run("API-04: strips identity, cookies and forwarding headers", func(t *testing.T) {
		w := send(h, "GET", "/api/chat/messages?target=http://evil.example", "bob", "",
			"Authorization", "Bearer forged", "X-User-Id", "alice", "X-Forwarded-User", "alice",
			"X-Forwarded-Host", "evil.example", "X-Forwarded-For", "1.2.3.4", "Forwarded", "for=1.2.3.4",
			"X-Request-ID", "chosen-by-client", "Connection", "X-User-Id")
		if w.Code != 200 {
			t.Fatalf("got %d", w.Code)
		}
		got := chat.last.Load()
		if got.Header.Get("Authorization") != "Bearer server-side-bob-chat.read" || got.URL.RawQuery != "" {
			t.Fatalf("wrong upstream request: %v %v", got.URL, got.Header)
		}
		for name := range got.Header {
			switch name {
			case "Accept", "Authorization", "X-Request-Id", "Accept-Encoding", "User-Agent":
			default:
				t.Errorf("unexpected header reached the upstream: %s", name)
			}
		}
		if id := got.Header.Get("X-Request-ID"); id == "chosen-by-client" || id != w.Header().Get("X-Request-ID") {
			t.Errorf("request ID was not replaced: %q", id)
		}
		for _, name := range []string{"Set-Cookie", "Server", "Access-Control-Allow-Origin"} {
			if w.Header().Get(name) != "" {
				t.Errorf("%s from the upstream reached the browser", name)
			}
		}
	})

	t.Run("API-04: unknown routes and methods never reach an upstream", func(t *testing.T) {
		before := chat.calls.Load() + other.calls.Load()
		for _, c := range [][2]string{
			{"GET", "/api/admin"}, {"GET", "/api/chat/../../secret"}, {"GET", "/api/chat/messages/m1"},
			{"GET", "/api/http://evil.example"}, {"GET", "//evil.example/api/chat/messages"},
			{"DELETE", "/api/drive/files/a%2F..%2Fb"}, {"PUT", "/api/chat/messages"}, {"DELETE", "/api/chat/messages"},
		} {
			w := send(h, c[0], c[1], "alice", "", "Origin", origin, "X-CSRF-Token", "csrf-alice")
			if w.Code != 404 {
				t.Errorf("%s %s: got %d", c[0], c[1], w.Code)
			}
		}
		if chat.calls.Load()+other.calls.Load() != before {
			t.Fatal("an unapproved request reached an upstream")
		}
	})
}

func TestMutationProtection(t *testing.T) {
	created := func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(201)
		_, _ = io.WriteString(w, `{}`)
	}
	chat, other := newUpstream(t, created), newUpstream(t, items(0))
	h := bff(t, chat, other, other)
	post := func(headers ...string) *httptest.ResponseRecorder {
		return send(h, "POST", "/api/chat/messages", "alice", `{"text":"x"}`, append(headers, "Content-Type", "application/json")...)
	}
	for name, headers := range map[string][]string{
		"no token":             {"Origin", origin},
		"wrong token":          {"Origin", origin, "X-CSRF-Token", "nope"},
		"another user's token": {"Origin", origin, "X-CSRF-Token", "csrf-bob"},
		"no origin":            {"X-CSRF-Token", "csrf-alice"},
		"other origin":         {"Origin", "https://evil.example", "X-CSRF-Token", "csrf-alice"},
		"origin prefix":        {"Origin", origin + ".evil.example", "X-CSRF-Token", "csrf-alice"},
	} {
		t.Run(name, func(t *testing.T) { wantError(t, post(headers...), 403, "CSRF_FAILED") })
	}
	if chat.calls.Load() != 0 {
		t.Fatal("a rejected mutation reached the upstream")
	}
	if w := post("Origin", origin, "X-CSRF-Token", "csrf-alice"); w.Code != 201 {
		t.Fatalf("a valid mutation failed: %d %s", w.Code, w.Body)
	}
	large := send(h, "POST", "/api/chat/messages", "alice", strings.Repeat("a", 33<<10), "Origin", origin, "X-CSRF-Token", "csrf-alice")
	wantError(t, large, 413, "PAYLOAD_TOO_LARGE")
}

func TestUpstreamFailures(t *testing.T) {
	reply := func(status int, contentType, body string) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", contentType)
			w.Header().Set("Location", "http://evil.example")
			w.WriteHeader(status)
			_, _ = io.WriteString(w, body)
		}
	}
	slow := func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(3 * time.Second):
		}
	}
	other := newUpstream(t, items(0))
	for _, c := range []struct {
		name   string
		h      http.HandlerFunc
		status int
		code   string
	}{
		{"API-02: 500", reply(500, "application/json", `{"stack":"secret"}`), 502, "UPSTREAM_ERROR"},
		{"API-02: 401 is a configuration fault", reply(401, "application/json", `{}`), 502, "UPSTREAM_ERROR"},
		{"API-02: redirect", reply(302, "text/html", ""), 502, "UPSTREAM_ERROR"},
		{"API-02: HTML instead of JSON", reply(200, "text/html", "<html>"), 502, "UPSTREAM_ERROR"},
		{"API-02: slow", slow, 504, "UPSTREAM_TIMEOUT"},
	} {
		t.Run(c.name, func(t *testing.T) {
			start := time.Now()
			w := send(bff(t, newUpstream(t, c.h), other, other), "GET", "/api/chat/messages", "bob", "")
			wantError(t, w, c.status, c.code)
			if w.Header().Get("Location") != "" || strings.Contains(w.Body.String(), "secret") {
				t.Fatal("upstream details reached the browser")
			}
			if elapsed := time.Since(start); elapsed > 2*time.Second {
				t.Fatalf("took %v", elapsed)
			}
		})
	}
	t.Run("API-02: stopped", func(t *testing.T) {
		stopped := newUpstream(t, items(0))
		h := bff(t, stopped, other, other)
		stopped.Close()
		wantError(t, send(h, "GET", "/api/chat/messages", "bob", ""), 502, "UPSTREAM_ERROR")
	})
}

func TestDashboard(t *testing.T) {
	slow := newUpstream(t, func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(3 * time.Second):
		}
	})
	broken := newUpstream(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(500) })
	for _, c := range []struct {
		name, user        string
		chat, drive, task *upstream
		want              string
	}{
		{"API-03: all available", "alice", newUpstream(t, items(2)), newUpstream(t, items(0)), newUpstream(t, items(4)),
			`{"sections":{"chat":{"status":"ok","count":2},"drive":{"status":"ok","count":0},"task":{"status":"ok","count":4}}}`},
		{"API-03: slow and broken domains", "alice", newUpstream(t, items(2)), slow, broken,
			`{"sections":{"chat":{"status":"ok","count":2},"drive":{"status":"unavailable"},"task":{"status":"unavailable"}}}`},
		{"API-03: every domain down is still 200", "alice", broken, broken, broken,
			`{"sections":{"chat":{"status":"unavailable"},"drive":{"status":"unavailable"},"task":{"status":"unavailable"}}}`},
		{"API-03: omits unauthorized domains", "bob", newUpstream(t, items(1)), newUpstream(t, items(1)), newUpstream(t, items(1)),
			`{"sections":{"chat":{"status":"ok","count":1},"task":{"status":"ok","count":1}}}`},
	} {
		t.Run(c.name, func(t *testing.T) {
			w := send(bff(t, c.chat, c.drive, c.task), "GET", "/api/workspace/dashboard", c.user, "")
			if w.Code != 200 || strings.TrimSpace(w.Body.String()) != c.want {
				t.Fatalf("got %d %s", w.Code, w.Body)
			}
		})
	}
}
