package handler

import (
	"testing"

	"github.com/tissuesyo/workspace/services/drive-api/internal/store"
	"github.com/tissuesyo/workspace/services/platform/apitest"
)

const path = "/api/drive/files"

func TestDrive(t *testing.T) {
	apitest.Run(t, New(apitest.Personas, store.New()), []apitest.Case{
		apitest.C("API-01: lists own files", "alice", "GET", path, "", 200, `"id":"f1"`),
		apitest.C("API-01: adds a file", "alice", "POST", path, `{"name":"a.txt","sizeBytes":0}`, 201, `"sizeBytes":0`),
		apitest.C("API-01: rejects a missing size", "alice", "POST", path, `{"name":"a.txt"}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: rejects a negative size", "alice", "POST", path, `{"name":"a.txt","sizeBytes":-1}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: rejects a size over 10 MiB", "alice", "POST", path, `{"name":"a.txt","sizeBytes":10485761}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: rejects a client-supplied owner", "alice", "POST", path, `{"name":"a","sizeBytes":1,"owner":"x"}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: missing file is 404", "alice", "DELETE", path+"/nope", "", 404, "NOT_FOUND"),
		apitest.C("another user's file is 404", "carol", "DELETE", path+"/f1", "", 404, "NOT_FOUND"),
		apitest.C("and it still exists", "alice", "GET", path, "", 200, `"id":"f1"`),
		apitest.C("API-01: deletes own file", "alice", "DELETE", path+"/f1", "", 204, ""),
		apitest.C("API-01: a deleted file is gone", "alice", "DELETE", path+"/f1", "", 404, "NOT_FOUND"),
		apitest.C("requires a caller", "", "GET", path, "", 401, "AUTH_REQUIRED"),
		apitest.C("requires the drive role", "bob", "GET", path, "", 403, "FORBIDDEN"),
	})
}
