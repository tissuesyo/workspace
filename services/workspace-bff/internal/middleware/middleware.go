package middleware

import (
	"crypto/subtle"
	"net/http"

	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/session"
)

// RequireSession rejects anonymous requests with JSON, never with a redirect.
func RequireSession(resolve func(http.ResponseWriter, *http.Request) (session.Session, error)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			s, err := resolve(w, r)
			if err == nil && s.User.Subject == "" {
				err = httpx.ErrAuthRequired
			}
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			next.ServeHTTP(w, r.WithContext(session.With(r.Context(), s)))
		})
	}
}

// ProtectMutations requires the session's CSRF token and the exact public origin on every
// request that can change data.
func ProtectMutations(origin string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				want := session.From(r.Context()).CSRFToken
				got := r.Header.Get("X-CSRF-Token")
				if want == "" || subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 ||
					r.Header.Get("Origin") != origin {
					httpx.WriteError(w, r, httpx.ErrCSRF)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireRole enforces module access before a request reaches a domain API.
func RequireRole(role string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !session.From(r.Context()).User.Has(role) {
				httpx.WriteError(w, r, httpx.ErrForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
