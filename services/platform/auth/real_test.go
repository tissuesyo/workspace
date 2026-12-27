//go:build !mockauth

package auth

import "testing"

func TestNewFailsWithoutSettings(t *testing.T) {
	complete := map[string]string{
		"OIDC_ISSUER": "https://auth.test/realms/workspace", "OIDC_CLIENT_IDS": "bff,site", "OIDC_AUDIENCE": "chat-api",
	}
	attempt := func(name, value string) error {
		for k, v := range complete {
			t.Setenv(k, v)
		}
		if name != "" {
			t.Setenv(name, value)
		}
		_, err := New()
		return err
	}
	if err := attempt("", ""); err != nil {
		t.Fatal(err)
	}
	for name := range complete {
		if attempt(name, "") == nil {
			t.Errorf("started without %s", name)
		}
	}
	if attempt("OIDC_ISSUER", "http://auth.test/realms/workspace") == nil {
		t.Error("started with an issuer without TLS")
	}
}
