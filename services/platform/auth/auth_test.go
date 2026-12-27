package auth_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/idptest"
)

func TestRequireScope(t *testing.T) {
	idp := idptest.New(t)
	v := auth.Verifier{Issuer: idp.Issuer(t), Clients: []string{idptest.ClientID}, Audience: "drive-api"}
	changes := 0
	h := auth.Require(v, "drive")(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" {
			changes++
		}
	}))
	for _, c := range []struct {
		name, method, audience, scope string
		status                        int
	}{
		{"AUTH-14: read token reads", "GET", "drive-api", "drive.read", 200},
		{"AUTH-14: read token cannot change", "DELETE", "drive-api", "drive.read", 403},
		{"AUTH-14: write token cannot read", "GET", "drive-api", "drive.write", 403},
		{"AUTH-14: write token changes", "POST", "drive-api", "drive.write", 200},
		{"AUTH-14: token of another API", "GET", "task-api", "drive.read", 401},
		{"AUTH-14: scope of another API", "GET", "drive-api", "task.read", 403},
		{"AUTH-14: scope is matched exactly", "GET", "drive-api", "drive.readonly xdrive.read", 403},
		{"AUTH-14: no scope", "GET", "drive-api", "", 403},
	} {
		t.Run(c.name, func(t *testing.T) {
			r := httptest.NewRequest(c.method, "/", nil)
			r.Header.Set("Authorization", "Bearer "+idp.Sign(t, idp.Exchanged(c.audience, c.scope, time.Minute)))
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != c.status {
				t.Fatalf("got %d, want %d", w.Code, c.status)
			}
		})
	}
	if changes != 1 {
		t.Fatalf("%d changes, want 1", changes)
	}
}
