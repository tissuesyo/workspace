package session

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/store"
)

// cacheEarly stops the use of a cached token this long before it expires.
const cacheEarly = 5 * time.Second

// errRefused means that Keycloak answered and gave no token for this API and scope.
var errRefused = errors.New("exchange refused")

// credential returns a token that works only for one API and scope. The sign-in token is never a
// substitute: without an exchanged token the API is not called.
func (s *service) credential(ctx context.Context, id string, value store.Session, domain, scope string) (string, error) {
	token, err := s.exchanged(ctx, id, value, domain, scope)
	if errors.Is(err, errRefused) {
		// Either the Keycloak session ended or the user may not do this. A refresh tells which.
		if value, err = s.refresh(ctx, id, value, true); err == nil {
			token, err = s.exchanged(ctx, id, value, domain, scope)
		}
	}
	switch {
	case err == nil:
		return "Bearer " + token, nil
	case errors.Is(err, errRefused):
		slog.Warn("token exchange refused", "requestId", httpx.RequestID(ctx), "scope", scope)
		return "", httpx.ErrForbidden
	case errors.Is(err, store.ErrNotFound):
		return "", httpx.ErrAuthRequired
	case errors.Is(err, httpx.ErrUnavailable), errors.Is(err, context.Canceled):
		return "", httpx.ErrUnavailable
	default:
		logError(ctx, "token exchange failed")
		return "", httpx.ErrUnavailable
	}
}

// exchanged reads the token from the cache of the session, or exchanges once however many requests
// need the same one.
func (s *service) exchanged(ctx context.Context, id string, value store.Session, domain, scope string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*idpTimeout)
	defer cancel()
	for {
		cached, err := s.Store.ReadToken(ctx, id, scope)
		if err == nil && time.Until(cached.Expiry) > cacheEarly {
			return cached.Value, nil
		}
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return "", err
		}
		release, err := s.Store.Lock(ctx, "exchange:"+scope, id, 2*idpTimeout)
		if err != nil {
			return "", err
		}
		if release != nil {
			defer release()
			break
		}
		select {
		case <-ctx.Done():
			return "", httpx.ErrUnavailable
		case <-time.After(10 * time.Millisecond):
		}
	}
	token, err := s.exchange(ctx, value, domain+"-api", scope)
	if err != nil {
		return "", err
	}
	return token.Value, s.Store.SaveToken(ctx, id, scope, token)
}

// exchange asks Keycloak for a token (RFC 8693) and checks that it is no wider than requested.
func (s *service) exchange(ctx context.Context, value store.Session, audience, scope string) (store.Token, error) {
	ctx, cancel := context.WithTimeout(ctx, idpTimeout)
	defer cancel()
	provider, err := s.Issuer.Provider(ctx)
	if err != nil {
		return store.Token{}, err
	}
	form := url.Values{
		"grant_type":           {"urn:ietf:params:oauth:grant-type:token-exchange"},
		"subject_token":        {value.AccessToken},
		"subject_token_type":   {"urn:ietf:params:oauth:token-type:access_token"},
		"requested_token_type": {"urn:ietf:params:oauth:token-type:access_token"},
		"audience":             {audience},
		"scope":                {scope},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, provider.Endpoint().TokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return store.Token{}, err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.SetBasicAuth(url.QueryEscape(s.ClientID), url.QueryEscape(s.ClientSecret))
	response, err := s.Issuer.Do(request)
	if err != nil {
		return store.Token{}, err
	}
	defer response.Body.Close()
	switch response.StatusCode {
	case http.StatusOK:
	case http.StatusBadRequest, http.StatusForbidden:
		return store.Token{}, errRefused
	default:
		return store.Token{}, errors.New("unexpected exchange status")
	}
	var answer struct {
		AccessToken string `json:"access_token"`
	}
	if json.NewDecoder(io.LimitReader(response.Body, 64<<10)).Decode(&answer) != nil {
		return store.Token{}, errors.New("exchange answer is not valid")
	}
	verifier := auth.Verifier{Issuer: s.Issuer, Clients: []string{s.ClientID}, Audience: audience}
	p, err := verifier.Verify(ctx, answer.AccessToken)
	if err != nil {
		return store.Token{}, err
	}
	if p.Subject != value.Subject || !slices.Equal(p.Audience, []string{audience}) || !onlyScope(p.Scopes, scope) {
		return store.Token{}, errors.New("exchanged token is not the requested one")
	}
	return store.Token{Value: answer.AccessToken, Expiry: p.Expiry}, nil
}

// onlyScope reports whether scope is the only API scope. API scopes contain a dot.
func onlyScope(scopes []string, scope string) bool {
	api := slices.DeleteFunc(slices.Clone(scopes), func(s string) bool { return !strings.Contains(s, ".") })
	return slices.Equal(api, []string{scope})
}
