package handler

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/task-api/internal/store"
)

func New(a auth.Authenticator, s *store.Store) http.Handler {
	router := httpx.NewRouter(true, a.Ready)
	router.Route("/api/task/tasks", func(r chi.Router) {
		r.Use(auth.Require(a, "task"))
		r.Get("/", func(w http.ResponseWriter, r *http.Request) {
			tasks := s.List(auth.From(r.Context()).Subject)
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"items": tasks})
		})
		r.Post("/", func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				Title string `json:"title"`
			}
			if err := httpx.DecodeJSON(w, r, &body); err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			if strings.TrimSpace(body.Title) == "" || utf8.RuneCountInString(body.Title) > 200 {
				httpx.WriteError(w, r, httpx.ErrInvalid)
				return
			}
			task, err := s.Add(auth.From(r.Context()).Subject, body.Title)
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			httpx.WriteJSON(w, http.StatusCreated, task)
		})
		r.Patch("/{id}", func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				Status store.Status `json:"status"`
			}
			if err := httpx.DecodeJSON(w, r, &body); err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			if !body.Status.Valid() {
				httpx.WriteError(w, r, httpx.ErrInvalid)
				return
			}
			task, err := s.SetStatus(auth.From(r.Context()).Subject, chi.URLParam(r, "id"), body.Status)
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			httpx.WriteJSON(w, http.StatusOK, task)
		})
	})
	return router
}
