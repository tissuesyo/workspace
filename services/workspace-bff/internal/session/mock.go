//go:build mockauth

package session

import (
	"context"
	"crypto/rand"
	"log/slog"
	"net/http"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
)

// MockCookie selects a demo persona. Without it the caller is Alice; an unknown name is anonymous.
const MockCookie = "workspace_mock_user"

type mock struct{ csrf map[string]string }

func (m mock) Resolve(_ http.ResponseWriter, r *http.Request) (Session, error) {
	name := "alice"
	if cookie, err := r.Cookie(MockCookie); err == nil {
		name = cookie.Value
	}
	user, ok := auth.MockUsers[name]
	if !ok {
		return Session{}, httpx.ErrAuthRequired
	}
	credential := func(context.Context, string, string) (string, error) { return auth.MockCredential(name), nil }
	return Session{User: user, CSRFToken: m.csrf[name], Credential: credential}, nil
}

func (m mock) Lookup(w http.ResponseWriter, r *http.Request) (Session, error) { return m.Resolve(w, r) }
func (mock) Ready(context.Context) error                                      { return nil }

func set(w http.ResponseWriter, value string) {
	http.SetCookie(w, &http.Cookie{Name: MockCookie, Value: value, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
}

func (mock) Login(w http.ResponseWriter, r *http.Request) {
	set(w, "alice")
	http.Redirect(w, r, "/", http.StatusFound)
}

func (mock) Callback(w http.ResponseWriter, r *http.Request) {
	httpx.WriteError(w, r, httpx.ErrNotFound)
}

func (mock) Logout(w http.ResponseWriter, _ *http.Request) {
	set(w, "signed-out")
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"localLoggedOut": true, "logoutUrl": nil})
}

func New(string) (Service, error) {
	slog.Warn("MOCK SESSION: development build, not for deployment")
	m := mock{csrf: map[string]string{}}
	for name := range auth.MockUsers {
		m.csrf[name] = rand.Text()
	}
	return m, nil
}
