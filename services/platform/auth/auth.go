// Package auth identifies the caller of a domain API.
//
// New has two implementations. The normal build validates access tokens and refuses to start
// without its settings. The mock exists only in binaries built with the "mockauth" tag, so no setting can enable
// it in a normal binary.
package auth

import (
	"context"
	"net/http"
	"slices"

	"github.com/tissuesyo/workspace/services/platform/httpx"
)

type Principal struct {
	Subject string
	Name    string
	Roles   []string
}

func (p Principal) Has(role string) bool { return slices.Contains(p.Roles, role) }

// Authenticator returns the caller, or false when the request has no valid credential.
type Authenticator interface {
	Authenticate(r *http.Request) (Principal, bool)
	// Ready reports whether tokens can be checked.
	Ready(ctx context.Context) error
}

type principalKey struct{}

func From(ctx context.Context) Principal {
	p, _ := ctx.Value(principalKey{}).(Principal)
	return p
}

func With(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalKey{}, p)
}

// Require allows only authenticated callers that have the role.
func Require(a Authenticator, role string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			principal, ok := a.Authenticate(r)
			switch {
			case !ok || principal.Subject == "":
				httpx.WriteError(w, r, httpx.ErrAuthRequired)
			case !principal.Has(role):
				httpx.WriteError(w, r, httpx.ErrForbidden)
			default:
				next.ServeHTTP(w, r.WithContext(With(r.Context(), principal)))
			}
		})
	}
}
