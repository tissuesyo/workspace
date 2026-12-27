package auth_test

import (
	"context"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/idptest"
)

func TestVerifier(t *testing.T) {
	idp := idptest.New(t)
	good := idp.Access(time.Minute)
	v := auth.Verifier{Issuer: idp.Issuer(t), Clients: []string{"other-site", idptest.ClientID}, Audience: "chat-api"}
	check := func(headers ...string) (auth.Principal, bool) {
		r := httptest.NewRequest("GET", "/", nil)
		for _, h := range headers {
			r.Header.Add("Authorization", h)
		}
		return v.Authenticate(r)
	}
	valid := idp.Sign(t, good)
	p, ok := check("Bearer " + valid)
	if !ok || p.Subject != "alice-id" || p.Name != "Alice" || !slices.Equal(p.Roles, []string{"chat", "drive", "task"}) {
		t.Fatalf("valid token: %v %+v", ok, p)
	}
	parts := strings.Split(valid, ".")
	unsigned := "eyJhbGciOiJub25lIn0." + parts[1] + "."
	for name, raw := range map[string]string{
		"wrong issuer":          idp.Sign(t, good.With("iss", "https://evil.example")),
		"wrong audience":        idp.Sign(t, good.With("aud", "drive-api")),
		"wrong client":          idp.Sign(t, good.With("azp", "other-client")),
		"expired":               idp.Sign(t, good.With("exp", time.Now().Add(-time.Second).Unix())),
		"not yet valid":         idp.Sign(t, good.With("nbf", time.Now().Add(time.Hour).Unix())),
		"no subject":            idp.Sign(t, good.With("sub", "")),
		"ID token":              idp.Sign(t, idp.ID("n")),
		"ID token for this API": idp.Sign(t, idp.ID("n").With("aud", "chat-api")),
		"unknown key":           idp.SignWithOtherKey(t, good),
		"HMAC":                  idp.SignSymmetric(t, good),
		"alg none":              unsigned,
		"changed payload":       parts[0] + "." + strings.Split(idp.Sign(t, good.With("sub", "bob")), ".")[1] + "." + parts[2],
		"garbage":               "x",
	} {
		t.Run("AUTH-10: rejects "+name, func(t *testing.T) {
			if p, ok := check("Bearer " + raw); ok {
				t.Fatalf("accepted %+v", p)
			}
		})
	}
	if _, ok := check(); ok {
		t.Error("accepted a request without a token")
	}
	if _, ok := check("Bearer "+valid, "Bearer "+valid); ok {
		t.Error("accepted two credentials")
	}
}

func TestSigningKeysAreShared(t *testing.T) {
	idp := idptest.New(t)
	v := auth.Verifier{Issuer: idp.Issuer(t), Clients: []string{"other-site", idptest.ClientID}, Audience: "chat-api"}
	raw := idp.Sign(t, idp.Access(time.Minute))
	for range 5 {
		if _, err := v.Verify(context.Background(), raw); err != nil {
			t.Fatal(err)
		}
	}
	if n := idp.KeyRequests.Load(); n != 1 {
		t.Errorf("asked for the signing keys %d times", n)
	}
	idp.Close()
	if _, err := v.Verify(context.Background(), raw); err != nil {
		t.Error("a known key must work while the identity provider is down")
	}
}

func TestIssuerFailsClosedUntilAvailable(t *testing.T) {
	idp := idptest.New(t)
	issuer, _ := auth.NewIssuer(idp.URL+"/other", idp.Client())
	v := auth.Verifier{Issuer: issuer, Clients: []string{"other-site", idptest.ClientID}, Audience: "chat-api"}
	if v.Ready(context.Background()) == nil {
		t.Error("ready without metadata")
	}
	if _, err := v.Verify(context.Background(), idp.Sign(t, idp.Access(time.Minute))); err == nil {
		t.Error("accepted a token without metadata")
	}
}
