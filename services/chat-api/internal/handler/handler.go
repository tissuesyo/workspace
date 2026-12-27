package handler

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/tissuesyo/workspace/services/chat-api/internal/store"
	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
)

func New(a auth.Authenticator, s *store.Store) http.Handler {
	router := httpx.NewRouter(true, a.Ready)
	router.Route("/api/chat/messages", func(r chi.Router) {
		r.Use(auth.Require(a, "chat"))
		r.Get("/", func(w http.ResponseWriter, _ *http.Request) {
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"items": s.List()})
		})
		r.Post("/", func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				Text string `json:"text"`
			}
			if err := httpx.DecodeJSON(w, r, &body); err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			if strings.TrimSpace(body.Text) == "" || utf8.RuneCountInString(body.Text) > 1000 {
				httpx.WriteError(w, r, httpx.ErrInvalid)
				return
			}
			message, err := s.Add(auth.From(r.Context()).Name, body.Text)
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			httpx.WriteJSON(w, http.StatusCreated, message)
		})
	})
	return router
}
