//go:build !mockauth

package auth

import (
	"errors"
	"os"
)

// New returns the access token check of a domain API. It fails closed when a setting is missing.
func New() (Authenticator, error) {
	issuer, err := NewIssuer(os.Getenv("OIDC_ISSUER"), HTTPClient())
	if err != nil {
		return nil, err
	}
	v := Verifier{Issuer: issuer, ClientID: os.Getenv("OIDC_CLIENT_ID"), Audience: os.Getenv("OIDC_AUDIENCE")}
	if v.ClientID == "" || v.Audience == "" {
		return nil, errors.New("authentication is not configured: OIDC_CLIENT_ID and OIDC_AUDIENCE are required")
	}
	return v, nil
}
