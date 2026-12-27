// Package apitest runs table tests against a domain API with a fixed caller per request.
package apitest

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/fixture"
)

// Users maps the test Authorization value to a caller.
type Users map[string]auth.Principal

func (u Users) Authenticate(r *http.Request) (auth.Principal, bool) {
	p, ok := u[r.Header.Get("Authorization")]
	return p, ok
}

func (u Users) Ready(context.Context) error { return nil }

var Personas = Users{
	"alice": {Subject: fixture.AliceID, Name: "Alice", Roles: []string{"chat", "drive", "task"}, Scopes: auth.AllScopes("chat", "drive", "task")},
	"bob":   {Subject: fixture.BobID, Name: "Bob", Roles: []string{"chat", "task"}, Scopes: auth.AllScopes("chat", "task")},
	"carol": {Subject: fixture.CarolID, Name: "Carol", Roles: []string{"drive", "task"}, Scopes: auth.AllScopes("drive", "task")},
}

type Case struct {
	Name, User, Method, Path, Body string
	Status                         int
	Contains                       string
}

// Do sends one request and checks that every failure uses the error envelope.
func Do(t *testing.T, h http.Handler, c Case) string {
	t.Helper()
	r := httptest.NewRequest(c.Method, c.Path, strings.NewReader(c.Body))
	r.Header.Set("Authorization", c.User)
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	body := w.Body.String()
	if w.Code != c.Status {
		t.Fatalf("status %d, want %d: %s", w.Code, c.Status, body)
	}
	if !strings.Contains(body, c.Contains) {
		t.Fatalf("body %s does not contain %q", body, c.Contains)
	}
	if w.Code >= 400 {
		var envelope struct {
			Error struct{ Code, Message, RequestID string }
		}
		if json.Unmarshal(w.Body.Bytes(), &envelope) != nil || envelope.Error.Code == "" ||
			envelope.Error.RequestID != w.Header().Get("X-Request-ID") {
			t.Fatalf("not an error envelope: %s", body)
		}
	}
	return body
}

// Run executes the cases in order against one handler, so later cases see earlier changes.
func Run(t *testing.T, h http.Handler, cases []Case) {
	t.Helper()
	for _, c := range cases {
		t.Run(c.Name, func(t *testing.T) { Do(t, h, c) })
	}
}

// C builds a Case in the order name, caller, method, path, body, status, expected text.
func C(name, user, method, path, body string, status int, contains string) Case {
	return Case{name, user, method, path, body, status, contains}
}
