package session

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/store"
)

const (
	// The __Host- prefix makes browsers require Secure, Path=/ and no Domain.
	Cookie      = "__Host-workspace_session"
	LoginCookie = "__Host-workspace_login"

	refreshEarly = 30 * time.Second // Refresh this long before expiry.
	usableFor    = 5 * time.Second  // A token must live at least this long to be forwarded.
	idpTimeout   = 5 * time.Second
)

type Options struct {
	Issuer                               *auth.Issuer
	Store                                *store.Store
	PublicOrigin, ClientID, ClientSecret string
	Idle, Absolute                       time.Duration
}

type service struct {
	Options
	verifier auth.Verifier
}

func Open(o Options) Service {
	return &service{o, auth.Verifier{Issuer: o.Issuer, Clients: []string{o.ClientID}}}
}

func (s *service) Ready(ctx context.Context) error {
	if err := s.Store.Ping(ctx); err != nil {
		return err
	}
	return s.Issuer.Ready(ctx)
}

func (s *service) oauth(provider *oidc.Provider) *oauth2.Config {
	endpoint := provider.Endpoint()
	endpoint.AuthStyle = oauth2.AuthStyleInHeader
	return &oauth2.Config{
		ClientID: s.ClientID, ClientSecret: s.ClientSecret, Endpoint: endpoint,
		RedirectURL: s.PublicOrigin + "/auth/callback", Scopes: []string{oidc.ScopeOpenID, "profile"},
	}
}

func setCookie(w http.ResponseWriter, name, value string, maxAge int, sameSite http.SameSite) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: "/", MaxAge: maxAge, Secure: true, HttpOnly: true, SameSite: sameSite,
	})
}

func clearSession(w http.ResponseWriter) { setCookie(w, Cookie, "", -1, http.SameSiteStrictMode) }

func logError(ctx context.Context, message string) {
	slog.Error(message, "requestId", httpx.RequestID(ctx))
}

// ---- Sign-in

var localPath = regexp.MustCompile(`^/([a-z][a-z0-9-]{0,31}(/[A-Za-z0-9_-]{1,64}){0,8})?$`)

// validReturnTo accepts only plain Shell paths: no host, query, escape or server route.
func validReturnTo(path string) bool {
	first, _, _ := strings.Cut(strings.TrimPrefix(path, "/"), "/")
	return localPath.MatchString(path) && first != "api" && first != "auth" && first != "modules"
}

func (s *service) Login(w http.ResponseWriter, r *http.Request) {
	returnTo := "/"
	if r.URL.Query().Has("returnTo") {
		returnTo = r.URL.Query().Get("returnTo")
	}
	if !validReturnTo(returnTo) {
		httpx.WriteError(w, r, httpx.ErrInvalid)
		return
	}
	provider, err := s.Issuer.Provider(r.Context())
	if err != nil {
		httpx.WriteError(w, r, httpx.ErrUnavailable)
		return
	}
	id := rand.Text()
	t := store.Transaction{State: rand.Text(), Nonce: rand.Text(), Verifier: oauth2.GenerateVerifier(), ReturnTo: returnTo}
	if err := s.Store.SaveTransaction(r.Context(), id, t); err != nil {
		logError(r.Context(), "session store failed")
		httpx.WriteError(w, r, httpx.ErrUnavailable)
		return
	}
	// Lax, because Keycloak sends the browser back with a cross-site navigation.
	setCookie(w, LoginCookie, id, 300, http.SameSiteLaxMode)
	w.Header().Set("Cache-Control", "no-store")
	target := s.oauth(provider).AuthCodeURL(t.State, oidc.Nonce(t.Nonce), oauth2.S256ChallengeOption(t.Verifier))
	http.Redirect(w, r, target, http.StatusFound)
}

func (s *service) Callback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	setCookie(w, LoginCookie, "", -1, http.SameSiteLaxMode)
	id, value, returnTo, err := s.signIn(r)
	if err != nil {
		slog.Warn("sign-in rejected", "requestId", httpx.RequestID(r.Context()), "reason", err.Error())
		http.Redirect(w, r, "/?signin=failed", http.StatusFound)
		return
	}
	// A new ID on every sign-in; a session the browser already had ends here.
	if old, err := r.Cookie(Cookie); err == nil {
		_ = s.Store.DeleteSession(r.Context(), old.Value)
	}
	if err := s.Store.CreateSession(r.Context(), id, value, s.Idle); err != nil {
		logError(r.Context(), "session store failed")
		httpx.WriteError(w, r, httpx.ErrUnavailable)
		return
	}
	setCookie(w, Cookie, id, 0, http.SameSiteStrictMode)
	http.Redirect(w, r, returnTo, http.StatusFound)
}

// signIn checks the callback. Its errors are safe to log.
func (s *service) signIn(r *http.Request) (string, store.Session, string, error) {
	fail := func(reason string) (string, store.Session, string, error) {
		return "", store.Session{}, "", errors.New(reason)
	}
	cookie, err := r.Cookie(LoginCookie)
	if err != nil {
		return fail("no sign-in transaction")
	}
	t, err := s.Store.TakeTransaction(r.Context(), cookie.Value)
	if err != nil {
		return fail("sign-in transaction is unknown, used or expired")
	}
	query := r.URL.Query()
	if len(query["state"]) != 1 || subtle.ConstantTimeCompare([]byte(query.Get("state")), []byte(t.State)) != 1 {
		return fail("state does not match")
	}
	if query.Has("iss") && query.Get("iss") != s.Issuer.URL() {
		return fail("answer is from another issuer")
	}
	if query.Has("error") || len(query["code"]) != 1 {
		return fail("identity provider did not sign the user in")
	}
	ctx, cancel := context.WithTimeout(s.Issuer.Context(r.Context()), idpTimeout)
	defer cancel()
	provider, err := s.Issuer.Provider(ctx)
	if err != nil {
		return fail("identity provider is not available")
	}
	token, err := s.oauth(provider).Exchange(ctx, query.Get("code"), oauth2.VerifierOption(t.Verifier))
	if err != nil {
		return fail("code exchange failed")
	}
	rawID, _ := token.Extra("id_token").(string)
	idToken, err := provider.Verifier(&oidc.Config{
		ClientID: s.ClientID, SupportedSigningAlgs: []string{oidc.RS256},
	}).Verify(ctx, rawID)
	if err != nil {
		return fail("ID token rejected")
	}
	var claims struct {
		Party string `json:"azp"`
	}
	if subtle.ConstantTimeCompare([]byte(idToken.Nonce), []byte(t.Nonce)) != 1 {
		return fail("nonce does not match")
	}
	if idToken.Claims(&claims) != nil || (claims.Party != "" && claims.Party != s.ClientID) {
		return fail("ID token is for another client")
	}
	if idToken.AccessTokenHash != "" && idToken.VerifyAccessToken(token.AccessToken) != nil {
		return fail("access token does not match the ID token")
	}
	value := store.Session{CSRFToken: rand.Text(), Deadline: time.Now().Add(s.Absolute)}
	if err := s.apply(ctx, &value, token); err != nil || value.Subject != idToken.Subject {
		return fail("access token rejected")
	}
	return rand.Text() + rand.Text(), value, t.ReturnTo, nil
}

// apply stores a new token pair after checking the access token. Roles follow the newest token.
func (s *service) apply(ctx context.Context, value *store.Session, token *oauth2.Token) error {
	p, err := s.verifier.Verify(ctx, token.AccessToken)
	if err != nil {
		return err
	}
	if value.Subject != "" && value.Subject != p.Subject {
		return errors.New("token belongs to another user")
	}
	if token.RefreshToken == "" || token.Expiry.IsZero() {
		return errors.New("token answer is incomplete")
	}
	value.Subject, value.Name, value.Roles = p.Subject, p.Name, p.Roles
	value.AccessToken, value.RefreshToken, value.AccessExpiry = token.AccessToken, token.RefreshToken, token.Expiry
	return nil
}

// ---- Session

func (s *service) read(w http.ResponseWriter, r *http.Request) (string, store.Session, error) {
	cookie, err := r.Cookie(Cookie)
	if err != nil || cookie.Value == "" {
		return "", store.Session{}, httpx.ErrAuthRequired
	}
	value, err := s.Store.ReadSession(r.Context(), cookie.Value, s.Idle)
	return cookie.Value, value, s.failure(w, r, err)
}

func (s *service) failure(w http.ResponseWriter, r *http.Request, err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, store.ErrNotFound):
		clearSession(w)
		return httpx.ErrAuthRequired
	case errors.As(err, new(httpx.Error)):
		return err
	default:
		logError(r.Context(), "session store failed")
		return httpx.ErrUnavailable
	}
}

func public(value store.Session) Session {
	return Session{
		User:      auth.Principal{Subject: value.Subject, Name: value.Name, Roles: value.Roles},
		CSRFToken: value.CSRFToken,
	}
}

func (s *service) Lookup(w http.ResponseWriter, r *http.Request) (Session, error) {
	_, value, err := s.read(w, r)
	if err != nil {
		return Session{}, err
	}
	return public(value), nil
}

func (s *service) Resolve(w http.ResponseWriter, r *http.Request) (Session, error) {
	id, value, err := s.read(w, r)
	if err != nil {
		return Session{}, err
	}
	if time.Until(value.AccessExpiry) < refreshEarly {
		if value, err = s.refresh(r.Context(), id, value, false); err != nil {
			return Session{}, s.failure(w, r, err)
		}
	}
	answer := public(value)
	answer.Credential = func(ctx context.Context, domain, scope string) (string, error) {
		return s.credential(ctx, id, value, domain, scope)
	}
	return answer, nil
}

// refresh replaces the token pair once, however many requests ask at the same time. Keycloak
// accepts each refresh token only once, so a second attempt would end the session. With force, only
// a new token pair is good enough.
func (s *service) refresh(ctx context.Context, id string, value store.Session, force bool) (store.Session, error) {
	parent := ctx
	usable := func() bool { return time.Until(value.AccessExpiry) > usableFor }
	// The new pair must be stored even if this browser request goes away.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*idpTimeout)
	defer cancel()
	for old := value.AccessToken; ; {
		release, err := s.Store.Lock(ctx, "refresh", id, 2*idpTimeout)
		if err != nil {
			return value, err
		}
		if release != nil {
			defer release()
		} else if usable() && !force {
			return value, nil
		} else {
			select {
			case <-ctx.Done():
				return value, httpx.ErrUnavailable
			case <-time.After(50 * time.Millisecond):
			}
		}
		if value, err = s.Store.ReadSession(ctx, id, s.Idle); err != nil {
			return value, err
		}
		if value.AccessToken != old && usable() {
			return value, nil
		}
		if release != nil {
			break
		}
	}

	next, err := s.renew(ctx, value)
	var refused *oauth2.RetrieveError
	switch {
	case err == nil:
		if err := s.Store.UpdateSession(ctx, id, next, s.Idle); err != nil {
			return value, err
		}
		return next, s.Store.ForgetTokens(ctx, id)
	case errors.As(err, &refused) && refused.ErrorCode == "invalid_grant":
		if err := s.Store.DeleteSession(ctx, id); err != nil {
			return value, err
		}
		return value, store.ErrNotFound
	case usable() && !force:
		logError(parent, "refresh failed; the current token is still valid")
		return value, nil
	default:
		logError(parent, "refresh failed")
		return value, httpx.ErrUnavailable
	}
}

func (s *service) renew(ctx context.Context, value store.Session) (store.Session, error) {
	ctx, cancel := context.WithTimeout(s.Issuer.Context(ctx), idpTimeout)
	defer cancel()
	provider, err := s.Issuer.Provider(ctx)
	if err != nil {
		return value, err
	}
	token, err := s.oauth(provider).TokenSource(ctx, &oauth2.Token{RefreshToken: value.RefreshToken}).Token()
	if err != nil {
		return value, err
	}
	err = s.apply(ctx, &value, token)
	return value, err
}

// ---- Sign-out

// Logout ends the local session first. Problems with Keycloak never keep the user signed in here.
func (s *service) Logout(w http.ResponseWriter, r *http.Request) {
	id, value, err := s.read(w, r)
	if err == nil {
		err = s.failure(w, r, s.Store.DeleteSession(r.Context(), id))
	}
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	clearSession(w)
	answer := map[string]any{"localLoggedOut": true, "logoutUrl": nil}
	ctx, cancel := context.WithTimeout(r.Context(), idpTimeout/2)
	defer cancel()
	if provider, err := s.Issuer.Provider(ctx); err == nil {
		var endpoints struct {
			EndSession string `json:"end_session_endpoint"`
			Revocation string `json:"revocation_endpoint"`
		}
		if provider.Claims(&endpoints) == nil {
			if err := s.revoke(ctx, endpoints.Revocation, value.RefreshToken); err != nil {
				logError(r.Context(), "refresh token was not revoked")
			}
			if strings.HasPrefix(endpoints.EndSession, "https://") {
				answer["logoutUrl"] = endpoints.EndSession + "?" + url.Values{
					"client_id": {s.ClientID}, "post_logout_redirect_uri": {s.PublicOrigin + "/"},
				}.Encode()
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

func (s *service) revoke(ctx context.Context, endpoint, refreshToken string) error {
	body := url.Values{"token": {refreshToken}, "token_type_hint": {"refresh_token"}}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(body.Encode()))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.SetBasicAuth(url.QueryEscape(s.ClientID), url.QueryEscape(s.ClientSecret))
	response, err := s.Issuer.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return errors.New("revocation refused")
	}
	return nil
}
