// Package session signs users in and resolves the browser session. The normal build uses Keycloak
// and Redis and refuses to start without them; the mock needs the "mockauth" build tag.
package session

import (
	"context"
	"net/http"

	"github.com/tissuesyo/workspace/services/platform/auth"
)

type Session struct {
	User      auth.Principal
	CSRFToken string
	// Credential returns the Authorization value for one domain API and scope. It never leaves the
	// server side. Its errors are httpx.Error values.
	Credential func(ctx context.Context, domain, scope string) (string, error)
}

// Service returns errors as httpx.Error values: 401 when there is no valid session, and 503 when
// that cannot be decided because Redis or Keycloak is down.
type Service interface {
	// Resolve returns a session whose credential can be used now.
	Resolve(w http.ResponseWriter, r *http.Request) (Session, error)
	// Lookup is Resolve without a refresh, so that sign-out works when Keycloak is down.
	Lookup(w http.ResponseWriter, r *http.Request) (Session, error)
	Login(w http.ResponseWriter, r *http.Request)
	Callback(w http.ResponseWriter, r *http.Request)
	Logout(w http.ResponseWriter, r *http.Request)
	Ready(ctx context.Context) error
}

type key struct{}

func From(ctx context.Context) Session {
	s, _ := ctx.Value(key{}).(Session)
	return s
}

func With(ctx context.Context, s Session) context.Context {
	return context.WithValue(ctx, key{}, s)
}
