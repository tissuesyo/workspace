//go:build mockauth

package session

import (
	"crypto/rand"
	"log/slog"
	"net/http"

	"github.com/tissuesyo/workspace/services/platform/auth"
)

// MockCookie selects a demo persona. Without it the caller is Alice; an unknown name is anonymous.
const MockCookie = "workspace_mock_user"

type mock struct{ csrf map[string]string }

func (m mock) Resolve(r *http.Request) (Session, bool) {
	name := "alice"
	if cookie, err := r.Cookie(MockCookie); err == nil {
		name = cookie.Value
	}
	user, ok := auth.MockUsers[name]
	return Session{User: user, CSRFToken: m.csrf[name], Credential: auth.MockCredential(name)}, ok
}

func New() (Resolver, error) {
	slog.Warn("MOCK SESSION: development build, not for deployment")
	m := mock{csrf: map[string]string{}}
	for name := range auth.MockUsers {
		m.csrf[name] = rand.Text()
	}
	return m, nil
}
