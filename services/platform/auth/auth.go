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
	"time"

	"github.com/tissuesyo/workspace/services/platform/httpx"
)

type Principal struct {
	Subject string
	Name    string
	Roles   []string
	// Scopes are the actions this credential may do, such as "drive.read".
	Scopes []string
	// Audience and Expiry describe the token. They are empty for mocks.
	Audience []string
	Expiry   time.Time
}

func (p Principal) Has(role string) bool { return slices.Contains(p.Roles, role) }

// Scope names the permission that a method needs in one domain. The BFF asks for this scope and
// the domain API requires it, so both use this function.
func Scope(domain, method string) string {
	if method == http.MethodGet || method == http.MethodHead {
		return domain + ".read"
	}
	return domain + ".write"
}

// AllScopes returns the scopes of every domain in roles. Mocks and tests use it.
func AllScopes(roles ...string) []string {
	scopes := make([]string, 0, 2*len(roles))
	for _, role := range roles {
		scopes = append(scopes, role+".read", role+".write")
	}
	return scopes
}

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

// Require allows only authenticated callers that have the role of the domain and whose credential
// has the scope for the method.
func Require(a Authenticator, domain string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			principal, ok := a.Authenticate(r)
			switch {
			case !ok || principal.Subject == "":
				httpx.WriteError(w, r, httpx.ErrAuthRequired)
			case !principal.Has(domain) || !slices.Contains(principal.Scopes, Scope(domain, r.Method)):
				httpx.WriteError(w, r, httpx.ErrForbidden)
			default:
				next.ServeHTTP(w, r.WithContext(With(r.Context(), principal)))
			}
		})
	}
}
