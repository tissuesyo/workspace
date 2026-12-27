package auth

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
)

// Issuer is the one trusted identity provider. Its metadata is loaded on first use, so services
// may start before Keycloak, but nothing is accepted until it has loaded.
type Issuer struct {
	url      string
	client   *http.Client
	mu       sync.Mutex
	provider *oidc.Provider
}

// HTTPClient validates TLS with the system roots, or with the file in SSL_CERT_FILE. It ignores
// proxy variables and never follows redirects.
func HTTPClient() *http.Client {
	return &http.Client{
		Timeout: 5 * time.Second,
		Transport: &http.Transport{
			DialContext:         (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
			TLSHandshakeTimeout: 2 * time.Second,
			ForceAttemptHTTP2:   true,
			IdleConnTimeout:     60 * time.Second,
		},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

func NewIssuer(raw string, client *http.Client) (*Issuer, error) {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return nil, errors.New("authentication is not configured: OIDC_ISSUER must be an https URL")
	}
	return &Issuer{url: raw, client: client}, nil
}

func (i *Issuer) URL() string { return i.url }

// Context makes OIDC and OAuth calls use the client of this issuer.
func (i *Issuer) Context(ctx context.Context) context.Context {
	return oidc.ClientContext(ctx, i.client)
}

// Do sends a request with the client of this issuer.
func (i *Issuer) Do(r *http.Request) (*http.Response, error) { return i.client.Do(r) }

func (i *Issuer) Provider(ctx context.Context) (*oidc.Provider, error) {
	i.mu.Lock()
	defer i.mu.Unlock()
	if i.provider != nil {
		return i.provider, nil
	}
	// NewProvider also checks that the metadata names exactly this issuer.
	provider, err := oidc.NewProvider(i.Context(ctx), i.url)
	if err != nil {
		return nil, errors.New("identity provider metadata is not available")
	}
	i.provider = provider
	return provider, nil
}

func (i *Issuer) Ready(ctx context.Context) error {
	_, err := i.Provider(ctx)
	return err
}

// A role gives access to the module with the same ID. This form leaves out Keycloak's own roles,
// such as offline_access, and lets a new module work without a new build.
var modulePattern = regexp.MustCompile(`^[a-z][a-z0-9-]{0,31}$`)

// Verifier accepts access tokens that the issuer signed for known clients and one audience.
type Verifier struct {
	Issuer *Issuer
	// Clients may call this API with tokens that were issued to them.
	Clients []string
	// Audience is this API. Only the BFF leaves it empty, to read tokens it received directly.
	Audience string
}

func (v Verifier) Verify(ctx context.Context, raw string) (Principal, error) {
	provider, err := v.Issuer.Provider(ctx)
	if err != nil {
		return Principal{}, err
	}
	// Verifier shares one key set. VerifierContext would ask Keycloak for its keys on every call.
	token, err := provider.Verifier(&oidc.Config{
		ClientID:             v.Audience,
		SkipClientIDCheck:    v.Audience == "",
		SupportedSigningAlgs: []string{oidc.RS256},
	}).Verify(ctx, raw)
	if err != nil {
		return Principal{}, errors.New("token rejected")
	}
	var claims struct {
		Type        string `json:"typ"`
		Party       string `json:"azp"`
		GivenName   string `json:"given_name"`
		Username    string `json:"preferred_username"`
		Scope       string `json:"scope"`
		RealmAccess struct {
			Roles []string `json:"roles"`
		} `json:"realm_access"`
	}
	// Keycloak marks access tokens "Bearer" and ID tokens "ID".
	if token.Claims(&claims) != nil || claims.Type != "Bearer" || !slices.Contains(v.Clients, claims.Party) || token.Subject == "" {
		return Principal{}, errors.New("token is not an access token of a known client")
	}
	p := Principal{Subject: token.Subject, Name: claims.GivenName, Roles: []string{}, Scopes: strings.Fields(claims.Scope),
		Audience: token.Audience, Expiry: token.Expiry}
	if p.Name == "" {
		p.Name = claims.Username
	}
	for _, role := range claims.RealmAccess.Roles {
		if modulePattern.MatchString(role) && !strings.HasPrefix(role, "default-roles-") {
			p.Roles = append(p.Roles, role)
		}
	}
	return p, nil
}

func (v Verifier) Authenticate(r *http.Request) (Principal, bool) {
	raw, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || len(r.Header.Values("Authorization")) != 1 {
		return Principal{}, false
	}
	principal, err := v.Verify(r.Context(), raw)
	return principal, err == nil
}

func (v Verifier) Ready(ctx context.Context) error { return v.Issuer.Ready(ctx) }
