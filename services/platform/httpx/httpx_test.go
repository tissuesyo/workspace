package httpx

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDecodeJSON(t *testing.T) {
	cases := map[string]struct {
		contentType, body string
		want              error
	}{
		"valid":              {"application/json", `{"name":"a"}`, nil},
		"charset":            {"application/json; charset=utf-8", `{"name":"a"}`, nil},
		"unknown field":      {"application/json", `{"name":"a","owner":"x"}`, ErrInvalid},
		"malformed":          {"application/json", `{"name":`, ErrInvalid},
		"empty":              {"application/json", ``, ErrInvalid},
		"trailing data":      {"application/json", `{"name":"a"}{}`, ErrInvalid},
		"wrong type":         {"application/json", `{"name":1}`, ErrInvalid},
		"wrong content type": {"text/plain", `{"name":"a"}`, ErrInvalid},
		"too large":          {"application/json", `{"name":"` + strings.Repeat("a", MaxBody) + `"}`, ErrTooLarge},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(tc.body))
			r.Header.Set("Content-Type", tc.contentType)
			var into struct{ Name string }
			if err := DecodeJSON(httptest.NewRecorder(), r, &into); !errors.Is(err, tc.want) {
				t.Fatalf("got %v, want %v", err, tc.want)
			}
		})
	}
}

func TestErrorsAndLogsHideDetails(t *testing.T) {
	var logs strings.Builder
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	defer slog.SetDefault(previous)

	router := NewRouter(false, func(context.Context) error { return errors.New("down") })
	router.Get("/fail/{id}", func(w http.ResponseWriter, r *http.Request) {
		WriteError(w, r, errors.New("dial 10.0.0.5: refused"))
	})
	router.Get("/panic", func(http.ResponseWriter, *http.Request) { panic("secret-in-panic") })

	for _, path := range []string{"/fail/private-id?q=private-query", "/panic", "/missing"} {
		r := httptest.NewRequest(http.MethodGet, path, nil)
		r.Header.Set("Authorization", "Bearer private-token")
		r.Header.Set(RequestIDHeader, "chosen-by-client")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		var body struct {
			Error struct{ Code, Message, RequestID string }
		}
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatalf("%s: response is not the error envelope: %v", path, err)
		}
		if strings.Contains(w.Body.String(), "10.0.0.5") || strings.Contains(w.Body.String(), "secret") {
			t.Fatalf("%s leaks internals: %s", path, w.Body)
		}
		id := w.Header().Get(RequestIDHeader)
		if id == "" || id == "chosen-by-client" || id != body.Error.RequestID {
			t.Fatalf("%s: bad request ID %q / %q", path, id, body.Error.RequestID)
		}
	}
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if w.Code != http.StatusServiceUnavailable {
		t.Errorf("not ready must be 503, got %d", w.Code)
	}
	for _, private := range []string{"private-id", "private-query", "private-token", "secret-in-panic", "chosen-by-client"} {
		if strings.Contains(logs.String(), private) {
			t.Errorf("log contains %q", private)
		}
	}
}
