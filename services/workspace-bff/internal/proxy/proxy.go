// Package proxy forwards approved routes to one fixed upstream.
package proxy

import (
	"context"
	"errors"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/session"
)

// Transport ignores proxy environment variables, so configuration cannot redirect traffic.
func Transport() *http.Transport {
	return &http.Transport{
		DialContext:         (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
		MaxIdleConnsPerHost: 16,
		IdleConnTimeout:     60 * time.Second,
	}
}

// errUpstream hides the reason from the browser. The reason goes to the log.
type errUpstream struct{ reason string }

func (e errUpstream) Error() string { return e.reason }

// check accepts only the answers a domain API may give to the browser.
func check(response *http.Response) error {
	status := response.StatusCode
	switch {
	case status == http.StatusUnauthorized:
		// The BFF sent a valid credential, so this is a configuration fault, not a signed-out user.
		return errUpstream{"upstream rejected the BFF credential"}
	case status >= 500, status >= 300 && status < 400, status < 200:
		return errUpstream{"unexpected upstream status"}
	}
	header := http.Header{}
	if status != http.StatusNoContent {
		mediaType, _, _ := mime.ParseMediaType(response.Header.Get("Content-Type"))
		if mediaType != "application/json" {
			return errUpstream{"upstream did not return JSON"}
		}
		header.Set("Content-Type", "application/json; charset=utf-8")
		if length := response.Header.Get("Content-Length"); length != "" {
			header.Set("Content-Length", length)
		}
	}
	// A fresh header set drops Set-Cookie, Location, Server and anything else unexpected.
	header.Set("Cache-Control", "no-store")
	header.Set("X-Content-Type-Options", "nosniff")
	response.Header = header
	return nil
}

type credentialKey struct{}

// New forwards to the API of one domain with a credential for that API and the requested action.
func New(domain string, target *url.URL, timeout time.Duration, transport http.RoundTripper) http.Handler {
	reverse := &httputil.ReverseProxy{
		Transport: transport,
		Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(target)
			p.Out.URL.RawQuery = ""
			p.Out.Host = target.Host
			// Start from nothing: cookies, identity and forwarding headers from the browser end here.
			p.Out.Header = http.Header{
				"Accept":              {"application/json"},
				"Authorization":       {p.In.Context().Value(credentialKey{}).(string)},
				httpx.RequestIDHeader: {httpx.RequestID(p.In.Context())},
			}
			if contentType := p.In.Header.Get("Content-Type"); contentType != "" {
				p.Out.Header.Set("Content-Type", contentType)
			}
		},
		ModifyResponse: check,
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			var tooLarge *http.MaxBytesError
			var netErr net.Error
			public := httpx.ErrUpstream
			switch {
			case errors.As(err, &tooLarge):
				httpx.WriteError(w, r, httpx.ErrTooLarge)
				return
			case errors.Is(err, context.Canceled):
				return // The browser went away.
			case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netErr) && netErr.Timeout():
				public = httpx.ErrTimeout
			}
			reason := "connection failed"
			var upstream errUpstream
			if errors.As(err, &upstream) {
				reason = upstream.reason
			}
			slog.Error("upstream failed", "requestId", httpx.RequestID(r.Context()),
				"code", public.Code, "reason", reason)
			httpx.WriteError(w, r, public)
		},
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		credential, err := session.From(r.Context()).Credential(r.Context(), domain, auth.Scope(domain, r.Method))
		if err != nil {
			httpx.WriteError(w, r, err)
			return
		}
		ctx, cancel := context.WithTimeout(context.WithValue(r.Context(), credentialKey{}, credential), timeout)
		defer cancel()
		r = r.WithContext(ctx)
		r.Body = http.MaxBytesReader(w, r.Body, httpx.MaxBody)
		reverse.ServeHTTP(w, r)
	})
}
