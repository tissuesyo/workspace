package main

import (
	"net/http"

	"github.com/tissuesyo/workspace/services/drive-api/internal/handler"
	"github.com/tissuesyo/workspace/services/drive-api/internal/store"
	"github.com/tissuesyo/workspace/services/platform/auth"
	"github.com/tissuesyo/workspace/services/platform/httpx"
)

func main() {
	httpx.Main("drive-api", func() (http.Handler, error) {
		authenticator, err := auth.New()
		if err != nil {
			return nil, err
		}
		return handler.New(authenticator, store.New()), nil
	})
}
