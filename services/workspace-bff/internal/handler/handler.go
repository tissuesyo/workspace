// Package handler defines every route the browser can reach on the BFF.
package handler

import (
	"net/http"
	"net/url"

	"github.com/go-chi/chi/v5"

	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/config"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/dashboard"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/middleware"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/proxy"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/registry"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/session"
)

// routes is the complete proxy allowlist. A request outside it never reaches an upstream.
var routes = []struct{ domain, method, path string }{
	{"chat", http.MethodGet, "/api/chat/messages"},
	{"chat", http.MethodPost, "/api/chat/messages"},
	{"drive", http.MethodGet, "/api/drive/files"},
	{"drive", http.MethodPost, "/api/drive/files"},
	{"drive", http.MethodDelete, "/api/drive/files/{id:[A-Za-z0-9_-]{1,64}}"},
	{"task", http.MethodGet, "/api/task/tasks"},
	{"task", http.MethodPost, "/api/task/tasks"},
	{"task", http.MethodPatch, "/api/task/tasks/{id:[A-Za-z0-9_-]{1,64}}"},
}

var lists = map[string]string{
	"chat": "/api/chat/messages", "drive": "/api/drive/files", "task": "/api/task/tasks",
}

func New(c config.Config, sessions session.Service, modules *registry.Registry) http.Handler {
	transport := proxy.Transport()
	upstreams := map[string]http.Handler{}
	counts := map[string]*url.URL{}
	for domain, target := range c.Upstreams {
		upstreams[domain] = proxy.New(domain, target, c.UpstreamTimeout, transport)
		counts[domain] = target.JoinPath(lists[domain])
	}

	router := httpx.NewRouter(false, sessions.Ready)
	router.Get("/auth/login", sessions.Login)
	router.Get("/auth/callback", sessions.Callback)
	router.With(middleware.RequireSession(sessions.Lookup), middleware.ProtectMutations(c.PublicOrigin)).
		Post("/auth/logout", sessions.Logout)
	router.Group(func(r chi.Router) {
		r.Use(middleware.RequireSession(sessions.Resolve), middleware.ProtectMutations(c.PublicOrigin))
		r.Get("/api/me", func(w http.ResponseWriter, r *http.Request) {
			s := session.From(r.Context())
			httpx.WriteJSON(w, http.StatusOK, map[string]any{
				"id": s.User.Subject, "displayName": s.User.Name,
				"roles": s.User.Roles, "csrfToken": s.CSRFToken,
			})
		})
		r.Get("/api/workspace/modules", func(w http.ResponseWriter, r *http.Request) {
			allowed := modules.For(func(id string) bool {
				return c.Offers(id) && session.From(r.Context()).User.Has(id)
			})
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"modules": allowed})
		})
		r.Method(http.MethodGet, "/api/workspace/dashboard", dashboard.Dashboard{
			Lists: counts, Timeout: c.DashboardTimeout,
			Client: &http.Client{
				Transport:     transport,
				CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
			},
		})
		for _, route := range routes {
			if upstreams[route.domain] == nil {
				continue // This site does not offer the module.
			}
			r.With(middleware.RequireRole(route.domain)).
				Method(route.method, route.path, upstreams[route.domain])
		}
	})
	return router
}
