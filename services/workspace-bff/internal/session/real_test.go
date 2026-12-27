//go:build !mockauth

package session

import (
	"strings"
	"testing"
)

func TestNewFailsWithoutSettings(t *testing.T) {
	long := strings.Repeat("x", 32)
	complete := map[string]string{
		"OIDC_ISSUER": "https://auth.test/realms/workspace", "OIDC_CLIENT_ID": "bff", "OIDC_CLIENT_SECRET": long,
		"REDIS_ADDR": "redis:6379", "REDIS_PASSWORD": long,
	}
	attempt := func(origin, name, value string) error {
		for k, v := range complete {
			t.Setenv(k, v)
		}
		if name != "" {
			t.Setenv(name, value)
		}
		_, err := New(origin)
		return err
	}
	const origin = "https://workspace.test"
	if err := attempt(origin, "", ""); err != nil {
		t.Fatal(err)
	}
	for name := range complete {
		if attempt(origin, name, "") == nil {
			t.Errorf("started without %s", name)
		}
	}
	for _, bad := range [][3]string{
		{"http://workspace.test", "", ""}, {"", "", ""}, {origin, "OIDC_CLIENT_SECRET", "short"},
		{origin, "SESSION_IDLE", "0s"}, {origin, "SESSION_ABSOLUTE", "1000h"},
	} {
		if attempt(bad[0], bad[1], bad[2]) == nil {
			t.Errorf("started with %v", bad)
		}
	}
}
