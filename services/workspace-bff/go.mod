module github.com/tissuesyo/workspace/services/workspace-bff

go 1.27.0

require (
	github.com/go-chi/chi/v5 v5.5.0
	github.com/tissuesyo/workspace/services/platform v0.0.0
)

replace github.com/tissuesyo/workspace/services/platform => ../platform
