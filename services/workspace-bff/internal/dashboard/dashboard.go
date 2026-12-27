// Package dashboard counts items in each domain the caller may use. One slow or broken domain
// becomes "unavailable" and never delays or hides the others beyond the shared deadline.
package dashboard

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"sync"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/session"
)

const maxResponse = 2 << 20

type Section struct {
	Status string `json:"status"`
	Count  *int   `json:"count,omitempty"`
}

type Dashboard struct {
	Lists   map[string]*url.URL
	Client  *http.Client
	Timeout time.Duration
}

func (d Dashboard) count(ctx context.Context, domain string, list *url.URL) (int, bool) {
	credential, err := session.From(ctx).Credential(ctx, domain, auth.Scope(domain, http.MethodGet))
	if err != nil {
		return 0, false
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, list.String(), nil)
	if err != nil {
		return 0, false
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("Authorization", credential)
	request.Header.Set(httpx.RequestIDHeader, httpx.RequestID(ctx))
	response, err := d.Client.Do(request)
	if err != nil {
		return 0, false
	}
	defer response.Body.Close()
	var body struct {
		Items *[]json.RawMessage `json:"items"`
	}
	if response.StatusCode != http.StatusOK ||
		json.NewDecoder(io.LimitReader(response.Body, maxResponse)).Decode(&body) != nil || body.Items == nil {
		return 0, false
	}
	return len(*body.Items), true
}

func (d Dashboard) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), d.Timeout)
	defer cancel()
	var mu sync.Mutex
	var wg sync.WaitGroup
	sections := map[string]Section{}
	for domain, list := range d.Lists {
		if !session.From(ctx).User.Has(domain) {
			continue
		}
		wg.Go(func() {
			section := Section{Status: "unavailable"}
			if n, ok := d.count(ctx, domain, list); ok {
				section = Section{Status: "ok", Count: &n}
			} else {
				slog.Warn("dashboard section unavailable", "requestId", httpx.RequestID(ctx), "domain", domain)
			}
			mu.Lock()
			defer mu.Unlock()
			sections[domain] = section
		})
	}
	wg.Wait()
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"sections": sections})
}
