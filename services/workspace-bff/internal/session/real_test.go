//go:build !mockauth

package session

import "testing"

func TestNormalBuildHasNoSession(t *testing.T) {
	if r, err := New(); err == nil || r != nil {
		t.Fatal("a normal build must refuse to start without real authentication")
	}
}
