// Package session resolves the browser session. Like platform/auth, the normal build refuses to
// start until Phase 3 adds Keycloak and Redis; the mock needs the "mockauth" build tag.
package session

import (
	"context"
	"net/http"

	"github.com/tissuesyo/workspace/services/platform/auth"
)

type Session struct {
	User      auth.Principal
	CSRFToken string
	// Credential is the Authorization value for domain APIs. It never leaves the server side.
	Credential string
}

// Resolver returns the session of a request, or false when there is none.
type Resolver interface {
	Resolve(r *http.Request) (Session, bool)
}

type key struct{}

func From(ctx context.Context) Session {
	s, _ := ctx.Value(key{}).(Session)
	return s
}

func With(ctx context.Context, s Session) context.Context {
	return context.WithValue(ctx, key{}, s)
}
