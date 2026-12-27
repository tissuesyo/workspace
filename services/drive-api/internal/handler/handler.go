package handler

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/tissuesyo/workspace/services/drive-api/internal/store"
	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
)

const maxSize = 10_485_760

func New(a auth.Authenticator, s *store.Store) http.Handler {
	router := httpx.NewRouter(true, a.Ready)
	router.Route("/api/drive/files", func(r chi.Router) {
		r.Use(auth.Require(a, "drive"))
		r.Get("/", func(w http.ResponseWriter, r *http.Request) {
			files := s.List(auth.From(r.Context()).Subject)
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"items": files})
		})
		r.Post("/", func(w http.ResponseWriter, r *http.Request) {
			// SizeBytes is a pointer so that a missing field differs from zero.
			var body struct {
				Name      string `json:"name"`
				SizeBytes *int64 `json:"sizeBytes"`
			}
			if err := httpx.DecodeJSON(w, r, &body); err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			if strings.TrimSpace(body.Name) == "" || utf8.RuneCountInString(body.Name) > 128 ||
				body.SizeBytes == nil || *body.SizeBytes < 0 || *body.SizeBytes > maxSize {
				httpx.WriteError(w, r, httpx.ErrInvalid)
				return
			}
			file, err := s.Add(auth.From(r.Context()).Subject, body.Name, *body.SizeBytes)
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			httpx.WriteJSON(w, http.StatusCreated, file)
		})
		r.Delete("/{id}", func(w http.ResponseWriter, r *http.Request) {
			if err := s.Delete(auth.From(r.Context()).Subject, chi.URLParam(r, "id")); err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		})
	})
	return router
}
