package main

import (
	"net/http"

	"github.com/tissuesyo/workspace/services/chat-api/internal/handler"
	"github.com/tissuesyo/workspace/services/chat-api/internal/store"
	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
)

func main() {
	httpx.Main("chat-api", func() (http.Handler, error) {
		authenticator, err := auth.New()
		if err != nil {
			return nil, err
		}
		return handler.New(authenticator, store.New()), nil
	})
}
