package main

import (
	"net/http"
	"os"

	"github.com/tissuesyo/workspace/services/platform/httpx"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/config"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/handler"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/registry"
	"github.com/tissuesyo/workspace/services/workspace-bff/internal/session"
)

func main() {
	httpx.Main("workspace-bff", func() (http.Handler, error) {
		sessions, err := session.New(os.Getenv("PUBLIC_ORIGIN"))
		if err != nil {
			return nil, err
		}
		c, err := config.Load()
		if err != nil {
			return nil, err
		}
		modules, err := registry.Open(c.RegistryFile)
		if err != nil {
			return nil, err
		}
		return handler.New(c, sessions, modules), nil
	})
}
