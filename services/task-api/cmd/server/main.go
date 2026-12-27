package main

import (
	"net/http"

	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/task-api/internal/handler"
	"github.com/tissuesyo/workspace/services/task-api/internal/store"
)

func main() {
	httpx.Main("task-api", func() (http.Handler, error) {
		authenticator, err := auth.New()
		if err != nil {
			return nil, err
		}
		return handler.New(authenticator, store.New()), nil
	})
}
