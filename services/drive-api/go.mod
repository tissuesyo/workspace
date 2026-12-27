module github.com/tissuesyo/workspace/services/drive-api

go 1.27.0

require (
	github.com/go-chi/chi/v5 v5.5.0
	github.com/tissuesyo/workspace/services/platform v0.0.0
)

require (
	github.com/coreos/go-oidc/v3 v3.22.0 // indirect
	github.com/go-jose/go-jose/v4 v4.1.8 // indirect
	golang.org/x/oauth2 v0.36.0 // indirect
)

replace github.com/tissuesyo/workspace/services/platform => ../platform
