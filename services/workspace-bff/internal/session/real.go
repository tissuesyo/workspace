//go:build !mockauth

package session

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/store"
)

func lifetime(name string, fallback, max time.Duration) (time.Duration, error) {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d < time.Second || d > max {
		return 0, fmt.Errorf("%s must be between 1s and %s", name, max)
	}
	return d, nil
}

// New fails closed when a setting is missing or unsafe.
func New(publicOrigin string) (Service, error) {
	issuer, err := auth.NewIssuer(os.Getenv("OIDC_ISSUER"), auth.HTTPClient())
	if err != nil {
		return nil, err
	}
	o := Options{
		Issuer: issuer, PublicOrigin: publicOrigin,
		ClientID: os.Getenv("OIDC_CLIENT_ID"), ClientSecret: os.Getenv("OIDC_CLIENT_SECRET"),
	}
	addr, password := os.Getenv("REDIS_ADDR"), os.Getenv("REDIS_PASSWORD")
	switch {
	case !strings.HasPrefix(publicOrigin, "https://"):
		return nil, errors.New("authentication is not configured: PUBLIC_ORIGIN must use https")
	case o.ClientID == "" || len(o.ClientSecret) < 32:
		return nil, errors.New("authentication is not configured: OIDC_CLIENT_ID and a long OIDC_CLIENT_SECRET are required")
	case addr == "" || len(password) < 32:
		return nil, errors.New("authentication is not configured: REDIS_ADDR and a long REDIS_PASSWORD are required")
	}
	if o.Idle, err = lifetime("SESSION_IDLE", 30*time.Minute, time.Hour); err != nil {
		return nil, err
	}
	if o.Absolute, err = lifetime("SESSION_ABSOLUTE", 8*time.Hour, 12*time.Hour); err != nil {
		return nil, err
	}
	o.Store = store.New(addr, password, o.ClientID)
	return Open(o), nil
}
