package handler

import (
	"testing"

	"github.com/tissuesyo/workspace/services/platform/apitest"
	"github.com/tissuesyo/workspace/services/task-api/internal/store"
)

const path = "/api/task/tasks"

func TestTask(t *testing.T) {
	apitest.Run(t, New(apitest.Personas, store.New()), []apitest.Case{
		apitest.C("API-01: lists own tasks", "alice", "GET", path, "", 200, `"id":"t1"`),
		apitest.C("API-01: creates a todo task", "alice", "POST", path, `{"title":"x"}`, 201, `"status":"todo"`),
		apitest.C("API-01: rejects a blank title", "alice", "POST", path, `{"title":""}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: rejects a client-supplied status", "alice", "POST", path, `{"title":"x","status":"done"}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: changes the status", "alice", "PATCH", path+"/t1", `{"status":"done"}`, 200, `"status":"done"`),
		apitest.C("API-01: rejects an unknown status", "alice", "PATCH", path+"/t1", `{"status":"late"}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: missing task is 404", "alice", "PATCH", path+"/nope", `{"status":"done"}`, 404, "NOT_FOUND"),
		apitest.C("another user's task is 404", "bob", "PATCH", path+"/t1", `{"status":"todo"}`, 404, "NOT_FOUND"),
		apitest.C("and it is unchanged", "alice", "GET", path, "", 200, `"id":"t1","title":"確認模組載入流程","status":"done"`),
		apitest.C("requires a caller", "", "GET", path, "", 401, "AUTH_REQUIRED"),
	})
}
