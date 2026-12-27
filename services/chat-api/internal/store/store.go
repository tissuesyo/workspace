// Package store keeps the shared demo room in memory. A restart resets it.
package store

import (
	"crypto/rand"
	"slices"
	"sync"
	"time"

	"github.com/tissuesyo/workspace/services/platform/httpx"
)

const limit = 100

type Message struct {
	ID                string    `json:"id"`
	Text              string    `json:"text"`
	AuthorDisplayName string    `json:"authorDisplayName"`
	CreatedAt         time.Time `json:"createdAt"`
}

type Store struct {
	mu       sync.RWMutex
	messages []Message
}

func New() *Store {
	at := func(hour int) time.Time { return time.Date(2026, 12, 26, hour, 0, 0, 0, time.UTC) }
	return &Store{messages: []Message{
		{"m1", "早安！今天下午三點對一下示範流程。", "Bob", at(1)},
		{"m2", "收到，我會先準備好檔案。", "Alice", at(2)},
	}}
}

func (s *Store) List() []Message {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return slices.Clone(s.messages)
}

func (s *Store) Add(author, text string) (Message, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.messages) >= limit {
		return Message{}, httpx.ErrConflict
	}
	m := Message{rand.Text(), text, author, time.Now().UTC().Truncate(time.Millisecond)}
	s.messages = append(s.messages, m)
	return m, nil
}
