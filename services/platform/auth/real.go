//go:build !mockauth

package auth

import (
	"errors"
	"os"
	"strings"
)

// New returns the access token check of a domain API. It fails closed when a setting is missing.
func New() (Authenticator, error) {
	issuer, err := NewIssuer(os.Getenv("OIDC_ISSUER"), HTTPClient())
	if err != nil {
		return nil, err
	}
	clients := strings.FieldsFunc(os.Getenv("OIDC_CLIENT_IDS"), func(r rune) bool { return r == ',' })
	v := Verifier{Issuer: issuer, Clients: clients, Audience: os.Getenv("OIDC_AUDIENCE")}
	if len(v.Clients) == 0 || v.Audience == "" {
		return nil, errors.New("authentication is not configured: OIDC_CLIENT_IDS and OIDC_AUDIENCE are required")
	}
	return v, nil
}
