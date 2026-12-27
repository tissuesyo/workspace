package session

import (
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/platform/idptest"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/store"
)

var refused = map[string]string{"error": "invalid_request"}

// exchanges makes the provider answer exchanges like Keycloak. change may break the answer.
func (w *world) exchanges(calls *atomic.Int32, change func(url.Values, idptest.Claims) (int, idptest.Claims)) {
	w.idp.SetToken(func(form url.Values) (int, any) {
		if form.Get("grant_type") == "refresh_token" {
			return 200, w.tokens(w.idp.Access(time.Hour).With("jti", "new"), nil, "refresh-2", 300)
		}
		calls.Add(1)
		claims := w.idp.Exchanged(form.Get("audience"), form.Get("scope"), time.Minute)
		status := 200
		if change != nil {
			status, claims = change(form, claims)
		}
		if status != 200 {
			return status, refused
		}
		return 200, map[string]any{"access_token": w.idp.Sign(w.t, claims), "token_type": "Bearer", "expires_in": 60}
	})
}

func (w *world) credential(s Session, domain, scope string) (string, error) {
	return s.Credential(w.t.Context(), domain, scope)
}

func TestExchange(t *testing.T) {
	t.Run("AUTH-13: asks for one API and scope with the user's token, once", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(300)
		signInToken := w.stored(c).AccessToken
		var calls atomic.Int32
		w.exchanges(&calls, func(form url.Values, claims idptest.Claims) (int, idptest.Claims) {
			time.Sleep(100 * time.Millisecond)
			if form.Get("subject_token") != signInToken || form.Get("audience") != "drive-api" || form.Get("scope") != "drive.read" {
				t.Errorf("wrong exchange: %v %v", form["audience"], form["scope"])
			}
			return 200, claims
		})
		s, err := w.resolve(c)
		if err != nil {
			t.Fatal(err)
		}
		var wg sync.WaitGroup
		got := make([]string, 20)
		for i := range got {
			wg.Go(func() {
				if got[i], err = w.credential(s, "drive", "drive.read"); err != nil {
					t.Error(err)
				}
			})
		}
		wg.Wait()
		for _, credential := range got {
			if credential != got[0] || credential == "Bearer "+signInToken {
				t.Fatal("wrong credential")
			}
		}
		if calls.Load() != 1 {
			t.Fatalf("%d exchanges", calls.Load())
		}
	})

	for name, change := range map[string]func(idptest.Claims) idptest.Claims{
		"another API":          func(c idptest.Claims) idptest.Claims { return c.With("aud", "task-api") },
		"a second API":         func(c idptest.Claims) idptest.Claims { return c.With("aud", []string{"drive-api", "task-api"}) },
		"a missing scope":      func(c idptest.Claims) idptest.Claims { return c.With("scope", "profile") },
		"a wider scope":        func(c idptest.Claims) idptest.Claims { return c.With("scope", "drive.read drive.write") },
		"another user":         func(c idptest.Claims) idptest.Claims { return c.With("sub", "bob-id") },
		"another client":       func(c idptest.Claims) idptest.Claims { return c.With("azp", "other") },
		"an expired token":     func(c idptest.Claims) idptest.Claims { return c.With("exp", 1) },
		"an ID token":          func(c idptest.Claims) idptest.Claims { return c.With("typ", "ID") },
		"a token without type": func(c idptest.Claims) idptest.Claims { return c.With("typ", "") },
	} {
		t.Run("AUTH-15: does not use an answer with "+name, func(t *testing.T) {
			w := setup(t)
			s, _ := w.resolve(w.signIn(300))
			w.exchanges(&atomic.Int32{}, func(_ url.Values, c idptest.Claims) (int, idptest.Claims) { return 200, change(c) })
			credential, err := w.credential(s, "drive", "drive.read")
			w.wantError(err, httpx.ErrUnavailable)
			if credential != "" {
				t.Fatal("returned a credential")
			}
		})
	}

	t.Run("AUTH-15: a refused exchange is forbidden and never falls back", func(t *testing.T) {
		w := setup(t)
		s, _ := w.resolve(w.signIn(300))
		w.exchanges(&atomic.Int32{}, func(url.Values, idptest.Claims) (int, idptest.Claims) { return 400, nil })
		credential, err := w.credential(s, "drive", "drive.read")
		w.wantError(err, httpx.ErrForbidden)
		if credential != "" || strings.Contains(w.logs.String(), "eyJ") {
			t.Fatal("returned or logged a token")
		}
	})

	t.Run("AUTH-07: a refused exchange ends a session that Keycloak ended", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(300)
		s, _ := w.resolve(c)
		w.idp.SetToken(func(form url.Values) (int, any) {
			if form.Get("grant_type") == "refresh_token" {
				return 400, map[string]string{"error": "invalid_grant"}
			}
			return 400, refused
		})
		_, err := w.credential(s, "drive", "drive.read")
		w.wantError(err, httpx.ErrAuthRequired)
		w.wantErrorFor("ended session", c)
	})

	t.Run("OPS-05: a provider failure gives 503 and keeps the session", func(t *testing.T) {
		w := setup(t)
		s, _ := w.resolve(w.signIn(300))
		w.exchanges(&atomic.Int32{}, func(url.Values, idptest.Claims) (int, idptest.Claims) { return 503, nil })
		_, err := w.credential(s, "drive", "drive.read")
		w.wantError(err, httpx.ErrUnavailable)
		w.exchanges(&atomic.Int32{}, nil)
		if _, err := w.credential(s, "drive", "drive.read"); err != nil {
			t.Fatalf("after the outage: %v", err)
		}
	})
}

func TestTokenCache(t *testing.T) {
	t.Run("AUTH-16: keeps sessions, APIs and scopes apart", func(t *testing.T) {
		w := setup(t)
		var calls atomic.Int32
		first, second := w.signIn(300), w.signIn(300)
		w.exchanges(&calls, func(_ url.Values, c idptest.Claims) (int, idptest.Claims) {
			return 200, c.With("jti", calls.Load())
		})
		seen := map[string]bool{}
		for range 2 {
			for _, c := range []string{first.Value, second.Value} {
				cookie := *first
				cookie.Value = c
				s, err := w.resolve(&cookie)
				if err != nil {
					t.Fatal(err)
				}
				for _, scope := range []string{"drive.read", "drive.write", "task.read"} {
					credential, err := w.credential(s, scope[:strings.Index(scope, ".")], scope)
					if err != nil {
						t.Fatal(err)
					}
					seen[credential] = true
				}
			}
		}
		if calls.Load() != 6 || len(seen) != 6 {
			t.Fatalf("%d exchanges gave %d tokens, want 6", calls.Load(), len(seen))
		}
	})

	t.Run("AUTH-16: sign-out deletes the tokens, and a late exchange stores none", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(300)
		s, _ := w.resolve(c)
		w.exchanges(&atomic.Int32{}, nil)
		if _, err := w.credential(s, "drive", "drive.read"); err != nil {
			t.Fatal(err)
		}
		w.exchanges(&atomic.Int32{}, func(_ url.Values, claims idptest.Claims) (int, idptest.Claims) {
			w.service.Logout(httptest.NewRecorder(), w.request("/auth/logout", c))
			return 200, claims
		})
		_, err := w.credential(s, "task", "task.read")
		w.wantError(err, httpx.ErrAuthRequired)
		if keys := w.redis.Keys(); len(keys) != 0 {
			t.Fatalf("left in Redis: %v", keys)
		}
	})

	t.Run("AUTH-16: a refresh replaces the tokens", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(300)
		s, _ := w.resolve(c)
		var calls atomic.Int32
		w.exchanges(&calls, nil)
		_, _ = w.credential(s, "drive", "drive.read")
		if _, err := w.service.(*service).refresh(t.Context(), c.Value, w.stored(c), true); err != nil {
			t.Fatal(err)
		}
		s, _ = w.resolve(c)
		_, _ = w.credential(s, "drive", "drive.read")
		if calls.Load() != 2 {
			t.Fatalf("%d exchanges, want 2", calls.Load())
		}
	})
}

func TestSitesDoNotShareSessions(t *testing.T) {
	w := setup(t)
	c := w.signIn(300)
	t.Run("AUTH-18: a cookie of one site means nothing at another", func(t *testing.T) {
		options := w.service.(*service).Options
		options.Store = store.New(w.redis.Addr(), "", "drive-web")
		options.ClientID = "drive-web"
		_, err := Open(options).Resolve(httptest.NewRecorder(), w.request("/api/me", c))
		w.wantError(err, httpx.ErrAuthRequired)
		if _, err := w.resolve(c); err != nil {
			t.Fatalf("the own site must still work: %v", err)
		}
	})
}
