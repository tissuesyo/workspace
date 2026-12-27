package session

import (
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"

	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/platform/idptest"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/store"
)

const origin = "https://workspace.test"

type world struct {
	t       *testing.T
	idp     *idptest.IDP
	redis   *miniredis.Miniredis
	service Service
	logs    *strings.Builder
}

func setup(t *testing.T) *world {
	t.Helper()
	w := &world{t: t, idp: idptest.New(t), redis: miniredis.RunT(t), logs: &strings.Builder{}}
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(w.logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	w.service = Open(Options{
		Issuer: w.idp.Issuer(t), Store: store.New(w.redis.Addr(), "", "workspace"), PublicOrigin: origin,
		ClientID: idptest.ClientID, ClientSecret: "test-client-secret", Idle: 30 * time.Minute, Absolute: 8 * time.Hour,
	})
	return w
}

func (w *world) request(target string, cookies ...*http.Cookie) *http.Request {
	r := httptest.NewRequest("GET", target, nil)
	for _, c := range cookies {
		if c != nil {
			r.AddCookie(c)
		}
	}
	return r
}

func cookie(response *httptest.ResponseRecorder, name string) *http.Cookie {
	for _, c := range response.Result().Cookies() {
		if c.Name == name && c.MaxAge >= 0 {
			return c
		}
	}
	return nil
}

// login starts a sign-in and returns the transaction cookie and the query sent to the provider.
func (w *world) login(returnTo string) (*http.Cookie, url.Values) {
	w.t.Helper()
	response := httptest.NewRecorder()
	w.service.Login(response, w.request("/auth/login?returnTo="+url.QueryEscape(returnTo)))
	if response.Code != 302 {
		w.t.Fatalf("login: %d %s", response.Code, response.Body)
	}
	target, _ := url.Parse(response.Header().Get("Location"))
	return cookie(response, LoginCookie), target.Query()
}

// answer makes the token endpoint act like a provider that checks the PKCE verifier.
func (w *world) answer(sent url.Values, access, id idptest.Claims) {
	w.idp.SetToken(func(form url.Values) (int, any) {
		sum := sha256.Sum256([]byte(form.Get("code_verifier")))
		if form.Get("code") != "good-code" || base64.RawURLEncoding.EncodeToString(sum[:]) != sent.Get("code_challenge") {
			return 400, map[string]string{"error": "invalid_grant"}
		}
		return 200, w.tokens(access, id, "refresh-1", 300)
	})
}

func (w *world) tokens(access, id idptest.Claims, refresh string, seconds int) map[string]any {
	body := map[string]any{"access_token": w.idp.Sign(w.t, access), "refresh_token": refresh, "token_type": "Bearer", "expires_in": seconds}
	if id != nil {
		body["id_token"] = w.idp.Sign(w.t, id)
	}
	return body
}

func (w *world) callback(query url.Values, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	response := httptest.NewRecorder()
	w.service.Callback(response, w.request("/auth/callback?"+query.Encode(), cookies...))
	return response
}

func (w *world) signIn(accessSeconds int) *http.Cookie {
	w.t.Helper()
	transaction, sent := w.login("/drive")
	w.answer(sent, w.idp.Access(time.Hour), w.idp.ID(sent.Get("nonce")))
	if accessSeconds != 300 {
		w.idp.SetToken(func(url.Values) (int, any) {
			return 200, w.tokens(w.idp.Access(time.Hour), w.idp.ID(sent.Get("nonce")), "refresh-1", accessSeconds)
		})
	}
	response := w.callback(url.Values{"code": {"good-code"}, "state": {sent.Get("state")}}, transaction)
	session := cookie(response, Cookie)
	if session == nil || response.Header().Get("Location") != "/drive" {
		w.t.Fatalf("sign-in failed: %v\n%s", response.Header(), w.logs)
	}
	return session
}

func (w *world) resolve(c *http.Cookie) (Session, error) {
	return w.service.Resolve(httptest.NewRecorder(), w.request("/api/me", c))
}

func (w *world) stored(c *http.Cookie) store.Session {
	w.t.Helper()
	value, err := w.service.(*service).Store.ReadSession(w.t.Context(), c.Value, time.Minute)
	if err != nil {
		w.t.Error(err)
	}
	return value
}

func (w *world) wantError(err error, want httpx.Error) {
	w.t.Helper()
	var got httpx.Error
	if !errors.As(err, &got) || got != want {
		w.t.Fatalf("got %v, want %v", err, want)
	}
}

func TestSignIn(t *testing.T) {
	w := setup(t)
	transaction, sent := w.login("/drive")
	if sent.Get("code_challenge_method") != "S256" || len(sent.Get("state")) < 20 || len(sent.Get("nonce")) < 20 ||
		sent.Get("redirect_uri") != origin+"/auth/callback" || sent.Get("response_type") != "code" {
		t.Fatalf("unsafe authorization request: %v", sent)
	}
	if !transaction.Secure || !transaction.HttpOnly || transaction.SameSite != http.SameSiteLaxMode || transaction.MaxAge != 300 {
		t.Fatalf("unsafe login cookie: %+v", transaction)
	}
	c := w.signIn(300)
	if !c.Secure || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode || c.Path != "/" || c.Domain != "" || len(c.Value) < 40 {
		t.Fatalf("unsafe session cookie: %+v", c)
	}
	s, err := w.resolve(c)
	if err != nil || s.User.Subject != "alice-id" || s.User.Name != "Alice" || s.CSRFToken == "" {
		t.Fatalf("%+v %v", s, err)
	}
	for _, key := range w.redis.Keys() {
		if strings.Contains(key, c.Value) {
			t.Error("the cookie value is readable in a Redis key")
		}
	}
	w.wantErrorFor("no cookie", nil)
	w.wantErrorFor("unknown cookie", &http.Cookie{Name: Cookie, Value: "made-up"})
}

func (w *world) wantErrorFor(name string, c *http.Cookie) {
	w.t.Helper()
	_, err := w.resolve(c)
	w.t.Log(name)
	w.wantError(err, httpx.ErrAuthRequired)
}

func TestCallbackAttacks(t *testing.T) {
	type attempt struct {
		access, id idptest.Claims
		query      url.Values
		cookie     *http.Cookie
	}
	for name, change := range map[string]func(*world, *attempt){
		"wrong state":           func(_ *world, a *attempt) { a.query.Set("state", "other") },
		"missing state":         func(_ *world, a *attempt) { a.query.Del("state") },
		"two states":            func(_ *world, a *attempt) { a.query.Add("state", "other") },
		"wrong nonce":           func(_ *world, a *attempt) { a.id = a.id.With("nonce", "other") },
		"missing nonce":         func(_ *world, a *attempt) { a.id = a.id.With("nonce", "") },
		"wrong code":            func(_ *world, a *attempt) { a.query.Set("code", "stolen") },
		"wrong issuer answer":   func(_ *world, a *attempt) { a.query.Set("iss", "https://evil.example") },
		"provider error":        func(_ *world, a *attempt) { a.query.Set("error", "access_denied") },
		"no transaction cookie": func(_ *world, a *attempt) { a.cookie = nil },
		"another browser's transaction": func(w *world, a *attempt) {
			a.cookie, _ = w.login("/")
		},
		"expired transaction":         func(w *world, _ *attempt) { w.redis.FastForward(6 * time.Minute) },
		"ID token for another client": func(_ *world, a *attempt) { a.id = a.id.With("aud", "other") },
		"ID token with another azp":   func(_ *world, a *attempt) { a.id = a.id.With("azp", "other") },
		"expired ID token":            func(_ *world, a *attempt) { a.id = a.id.With("exp", 1) },
		"access token of another user": func(_ *world, a *attempt) {
			a.access = a.access.With("sub", "bob-id")
		},
		"ID token as access token": func(_ *world, a *attempt) { a.access = a.id },
	} {
		t.Run("AUTH-04: rejects "+name, func(t *testing.T) {
			w := setup(t)
			transaction, sent := w.login("/")
			a := &attempt{w.idp.Access(time.Hour), w.idp.ID(sent.Get("nonce")),
				url.Values{"code": {"good-code"}, "state": {sent.Get("state")}}, transaction}
			change(w, a)
			w.answer(sent, a.access, a.id)
			response := w.callback(a.query, a.cookie)
			if cookie(response, Cookie) != nil || response.Header().Get("Location") != "/?signin=failed" {
				t.Fatalf("accepted: %v", response.Header())
			}
		})
	}
	t.Run("AUTH-04: rejects a PKCE mismatch", func(t *testing.T) {
		w := setup(t)
		transaction, sent := w.login("/")
		w.answer(url.Values{"code_challenge": {"other"}}, w.idp.Access(time.Hour), w.idp.ID(sent.Get("nonce")))
		if cookie(w.callback(url.Values{"code": {"good-code"}, "state": {sent.Get("state")}}, transaction), Cookie) != nil {
			t.Fatal("accepted")
		}
	})
	t.Run("AUTH-04: rejects a replayed callback", func(t *testing.T) {
		w := setup(t)
		transaction, sent := w.login("/")
		w.answer(sent, w.idp.Access(time.Hour), w.idp.ID(sent.Get("nonce")))
		query := url.Values{"code": {"good-code"}, "state": {sent.Get("state")}}
		if cookie(w.callback(query, transaction), Cookie) == nil {
			t.Fatal("the first use must work")
		}
		if cookie(w.callback(query, transaction), Cookie) != nil {
			t.Fatal("the second use was accepted")
		}
		for _, secret := range []string{"good-code", sent.Get("state"), sent.Get("nonce"), transaction.Value} {
			if strings.Contains(w.logs.String(), secret) {
				t.Error("a sign-in secret is in the log")
			}
		}
	})
}

func TestReturnTo(t *testing.T) {
	w := setup(t)
	for _, bad := range []string{
		"https://evil.example", "//evil.example", "/\\evil.example", "/%2f%2fevil.example", "/drive/../auth/login",
		"/api/me", "/auth/login", "/modules/chat", "/drive?x=1", "/drive#x", "drive", "", "/drive\r\nX: y", "/./x",
	} {
		t.Run("AUTH-12: rejects "+url.QueryEscape(bad), func(t *testing.T) {
			response := httptest.NewRecorder()
			w.service.Login(response, w.request("/auth/login?returnTo="+url.QueryEscape(bad)))
			if response.Code != 400 || cookie(response, LoginCookie) != nil {
				t.Fatalf("got %d %v", response.Code, response.Header())
			}
		})
	}
	for _, good := range []string{"/", "/drive", "/task/t1"} {
		w.login(good)
	}
}

func TestRefresh(t *testing.T) {
	t.Run("AUTH-06: many requests cause one rotation", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(1)
		var calls atomic.Int32
		w.idp.SetToken(func(form url.Values) (int, any) {
			if calls.Add(1) > 1 || form.Get("refresh_token") != "refresh-1" {
				return 400, map[string]string{"error": "invalid_grant"}
			}
			time.Sleep(200 * time.Millisecond)
			return 200, w.tokens(w.idp.Access(time.Hour).With("jti", "new"), nil, "refresh-2", 300)
		})
		var wg sync.WaitGroup
		credentials := make([]string, 20)
		for i := range credentials {
			wg.Go(func() {
				s, err := w.resolve(c)
				if err != nil {
					t.Errorf("request %d: %v", i, err)
				}
				credentials[i] = w.stored(c).AccessToken
				_ = s
			})
		}
		wg.Wait()
		for _, got := range credentials {
			if got != credentials[0] {
				t.Fatal("requests used different tokens")
			}
		}
		if calls.Load() != 1 {
			t.Fatalf("%d refresh calls", calls.Load())
		}
	})
	t.Run("AUTH-07: a refused refresh ends the session", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(1)
		w.idp.SetToken(func(url.Values) (int, any) { return 400, map[string]string{"error": "invalid_grant"} })
		_, err := w.resolve(c)
		w.wantError(err, httpx.ErrAuthRequired)
		if len(w.redis.Keys()) != 0 {
			t.Fatalf("left in Redis: %v", w.redis.Keys())
		}
	})
	t.Run("AUTH-07: idle and absolute limits", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(300)
		w.redis.FastForward(31 * time.Minute)
		_, err := w.resolve(c)
		w.wantError(err, httpx.ErrAuthRequired)

		short := w.service.(*service)
		short.Absolute = time.Second
		c = w.signIn(300)
		if left := w.redis.TTL(w.redis.Keys()[0]); left > time.Second {
			t.Fatalf("the idle time exceeds the absolute limit: %v", left)
		}
		time.Sleep(1100 * time.Millisecond) // The deadline counts even if Redis kept the record.
		_, err = w.resolve(c)
		w.wantError(err, httpx.ErrAuthRequired)
	})
	t.Run("OPS-03: a provider failure never forwards an expired token", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(1)
		w.idp.SetToken(func(url.Values) (int, any) { return 503, map[string]string{} })
		_, err := w.resolve(c)
		w.wantError(err, httpx.ErrUnavailable)
		w.idp.SetToken(func(url.Values) (int, any) {
			return 200, w.tokens(w.idp.Access(time.Hour), nil, "refresh-2", 300)
		})
		if _, err := w.resolve(c); err != nil {
			t.Fatalf("the session must survive a short outage: %v", err)
		}
	})
	t.Run("a refresh cannot bring back a session that was signed out", func(t *testing.T) {
		w := setup(t)
		c := w.signIn(1)
		w.idp.SetToken(func(url.Values) (int, any) {
			w.redis.FlushAll()
			return 200, w.tokens(w.idp.Access(time.Hour), nil, "refresh-2", 300)
		})
		_, err := w.resolve(c)
		w.wantError(err, httpx.ErrAuthRequired)
		for _, key := range w.redis.Keys() {
			if strings.Contains(key, "session:") {
				t.Fatal("the session came back")
			}
		}
	})
}

func TestLogout(t *testing.T) {
	w := setup(t)
	c := w.signIn(300)
	response := httptest.NewRecorder()
	w.service.Logout(response, w.request("/auth/logout", c))
	body := response.Body.String()
	if response.Code != 200 || !strings.Contains(body, `"localLoggedOut":true`) || !strings.Contains(body, w.idp.URL+"/logout?client_id=") ||
		strings.Contains(body, "id_token") || strings.Contains(body, "refresh-1") {
		t.Fatalf("%d %s", response.Code, body)
	}
	if len(w.idp.Revoked) != 1 || w.idp.Revoked[0] != "refresh-1" {
		t.Fatalf("revoked %v", w.idp.Revoked)
	}
	t.Run("AUTH-08: the old cookie no longer works", func(t *testing.T) { w.wantErrorFor("old cookie", c) })

	c = w.signIn(1)
	w.idp.Close()
	response = httptest.NewRecorder()
	w.service.Logout(response, w.request("/auth/logout", c))
	t.Run("AUTH-08: sign-out works while the provider is down", func(t *testing.T) {
		if response.Code != 200 {
			t.Fatalf("%d %s", response.Code, response.Body)
		}
		w.wantErrorFor("old cookie", c)
	})
}

func TestStoreFailure(t *testing.T) {
	w := setup(t)
	c := w.signIn(300)
	w.redis.Close()
	start := time.Now()
	t.Run("OPS-02: fails closed when Redis is down", func(t *testing.T) {
		_, err := w.resolve(c)
		w.wantError(err, httpx.ErrUnavailable)
		if w.service.Ready(t.Context()) == nil {
			t.Error("reported ready")
		}
		response := httptest.NewRecorder()
		w.service.Login(response, w.request("/auth/login"))
		if response.Code != 503 {
			t.Errorf("login: %d", response.Code)
		}
	})
	if time.Since(start) > 12*time.Second {
		t.Errorf("took %v", time.Since(start))
	}
}
