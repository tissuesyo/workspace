//go:build !mockauth

package auth

import "errors"

// New fails closed: token validation is implemented in Phase 3.
func New() (Authenticator, error) {
	return nil, errors.New("authentication is not configured")
}
