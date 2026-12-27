// Package idptest is an in-process identity provider for tests. Real Keycloak is tested in
// tests/compose; this one can produce the broken tokens and failures that Keycloak will not.
package idptest

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"

	"github.com/tissuesyo/workspace/services/platform/auth"
)

const ClientID = "workspace-bff"

type Claims map[string]any

type IDP struct {
	*httptest.Server
	key *rsa.PrivateKey

	mu sync.Mutex
	// Token answers the token endpoint. Tests replace it with SetToken.
	token   func(url.Values) (int, any)
	Revoked []string
	// KeyRequests counts how often the signing keys were asked for.
	KeyRequests atomic.Int32
}

func key(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	k, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func New(t *testing.T) *IDP {
	t.Helper()
	p := &IDP{key: key(t)}
	mux := http.NewServeMux()
	reply := func(w http.ResponseWriter, status int, body any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	}
	mux.HandleFunc("/.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		reply(w, 200, map[string]any{
			"issuer": p.URL, "authorization_endpoint": p.URL + "/auth", "token_endpoint": p.URL + "/token",
			"jwks_uri": p.URL + "/keys", "end_session_endpoint": p.URL + "/logout", "revocation_endpoint": p.URL + "/revoke",
		})
	})
	mux.HandleFunc("/keys", func(w http.ResponseWriter, _ *http.Request) {
		p.KeyRequests.Add(1)
		reply(w, 200, jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: p.key.Public(), KeyID: "k1", Algorithm: "RS256", Use: "sig"}}})
	})
	mux.HandleFunc("/token", func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		p.mu.Lock()
		answer := p.token
		p.mu.Unlock()
		status, body := answer(r.PostForm)
		reply(w, status, body)
	})
	mux.HandleFunc("/revoke", func(_ http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		defer p.mu.Unlock()
		p.Revoked = append(p.Revoked, r.PostFormValue("token"))
	})
	p.Server = httptest.NewTLSServer(mux)
	t.Cleanup(p.Close)
	return p
}

func (p *IDP) SetToken(f func(url.Values) (int, any)) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.token = f
}

func (p *IDP) Issuer(t *testing.T) *auth.Issuer {
	t.Helper()
	i, err := auth.NewIssuer(p.URL, p.Client())
	if err != nil {
		t.Fatal(err)
	}
	return i
}

// Access returns the claims of a valid access token for Alice.
func (p *IDP) Access(ttl time.Duration) Claims {
	return Claims{
		"iss": p.URL, "sub": "alice-id", "aud": []string{"chat-api", "drive-api", "task-api"},
		"exp": time.Now().Add(ttl).Unix(), "iat": time.Now().Unix(), "typ": "Bearer", "azp": ClientID,
		"given_name": "Alice", "realm_access": map[string]any{"roles": []string{"chat", "drive", "task", "offline_access", "uma_authorization", "default-roles-workspace"}},
	}
}

func (p *IDP) ID(nonce string) Claims {
	return Claims{
		"iss": p.URL, "sub": "alice-id", "aud": ClientID, "azp": ClientID, "typ": "ID", "nonce": nonce,
		"exp": time.Now().Add(time.Minute).Unix(), "iat": time.Now().Unix(),
	}
}

// Exchanged returns the claims that Keycloak gives for one API and scope.
func (p *IDP) Exchanged(audience, scope string, ttl time.Duration) Claims {
	return p.Access(ttl).With("aud", audience).With("scope", "profile "+scope)
}

// With returns a copy with one claim changed.
func (c Claims) With(name string, value any) Claims {
	next := maps.Clone(c)
	next[name] = value
	return next
}

func sign(t *testing.T, alg jose.SignatureAlgorithm, k any, c Claims) string {
	t.Helper()
	options := (&jose.SignerOptions{}).WithHeader("kid", "k1")
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: alg, Key: k}, options)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := jwt.Signed(signer).Claims(map[string]any(c)).Serialize()
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func (p *IDP) Sign(t *testing.T, c Claims) string { return sign(t, jose.RS256, p.key, c) }

// SignWithOtherKey uses a key that the provider never published.
func (p *IDP) SignWithOtherKey(t *testing.T, c Claims) string { return sign(t, jose.RS256, key(t), c) }

// SignSymmetric uses HMAC, which the services must not accept.
func (p *IDP) SignSymmetric(t *testing.T, c Claims) string {
	return sign(t, jose.HS256, []byte("0123456789abcdef0123456789abcdef"), c)
}
