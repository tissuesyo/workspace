//go:build !mockauth

package session

import "errors"

// New fails closed: the Keycloak session is implemented in Phase 3.
func New() (Resolver, error) {
	return nil, errors.New("authentication is not configured")
}
