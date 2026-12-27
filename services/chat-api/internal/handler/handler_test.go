package handler

import (
	"strings"
	"testing"

	"github.com/tissuesyo/workspace/services/chat-api/internal/store"
	"github.com/tissuesyo/workspace/services/platform/apitest"
)

const path = "/api/chat/messages"

func TestChat(t *testing.T) {
	long := strings.Repeat("字", 1000)
	apitest.Run(t, New(apitest.Personas, store.New()), []apitest.Case{
		apitest.C("API-01: lists messages", "bob", "GET", path, "", 200, `"authorDisplayName":"Bob"`),
		apitest.C("API-01: adds a message as the caller", "bob", "POST", path, `{"text":"hi"}`, 201, `"authorDisplayName":"Bob"`),
		apitest.C("API-01: accepts 1000 characters", "bob", "POST", path, `{"text":"`+long+`"}`, 201, ""),
		apitest.C("API-01: rejects 1001 characters", "bob", "POST", path, `{"text":"`+long+`a"}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: rejects blank text", "bob", "POST", path, `{"text":"  "}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: rejects a client-supplied author", "bob", "POST", path, `{"text":"hi","authorDisplayName":"Alice"}`, 400, "INVALID_REQUEST"),
		apitest.C("API-01: has no delete", "bob", "DELETE", path, "", 404, "NOT_FOUND"),
		apitest.C("requires a caller", "", "GET", path, "", 401, "AUTH_REQUIRED"),
		apitest.C("requires the chat role", "carol", "GET", path, "", 403, "FORBIDDEN"),
	})
}

func TestChatIsBounded(t *testing.T) {
	h := New(apitest.Personas, store.New())
	for range 98 {
		apitest.Do(t, h, apitest.Case{User: "bob", Method: "POST", Path: path, Body: `{"text":"x"}`, Status: 201})
	}
	apitest.Do(t, h, apitest.Case{User: "bob", Method: "POST", Path: path, Body: `{"text":"x"}`, Status: 409, Contains: "CONFLICT"})
}
