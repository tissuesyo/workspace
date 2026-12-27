//go:build mockauth

package auth

import (
	"context"
	"log/slog"
	"net/http"
	"strings"

	"github.com/tissuesyo/workspace/services/platform/fixture"
)

// MockUsers are the demo personas from POC_SPEC.md. They are not a login.
var MockUsers = map[string]Principal{
	"alice": {fixture.AliceID, "Alice", []string{"chat", "drive", "task"}},
	"bob":   {fixture.BobID, "Bob", []string{"chat", "task"}},
	"carol": {fixture.CarolID, "Carol", []string{"drive", "task"}},
}

const mockScheme = "Bearer mock."

// MockCredential is the header value the mock BFF sends to a domain API.
func MockCredential(user string) string { return mockScheme + user }

type mock struct{}

func (mock) Authenticate(r *http.Request) (Principal, bool) {
	user, ok := strings.CutPrefix(r.Header.Get("Authorization"), mockScheme)
	if !ok {
		return Principal{}, false
	}
	principal, ok := MockUsers[user]
	return principal, ok
}

func (mock) Ready(context.Context) error { return nil }

func New() (Authenticator, error) {
	slog.Warn("MOCK AUTHENTICATION: development build, not for deployment")
	return mock{}, nil
}
