//go:build !mockauth

package auth

import "testing"

func TestNormalBuildHasNoAuthenticator(t *testing.T) {
	if a, err := New(); err == nil || a != nil {
		t.Fatal("a normal build must refuse to start without real authentication")
	}
}
