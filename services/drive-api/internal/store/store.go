// Package store keeps file metadata in memory, separated by owner. A restart resets it.
package store

import (
	"crypto/rand"
	"slices"
	"sync"
	"time"

	"github.com/tissuesyo/workspace/services/platform/fixture"
	"github.com/tissuesyo/workspace/services/platform/httpx"
)

const limit = 100

type File struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	SizeBytes int64     `json:"sizeBytes"`
	CreatedAt time.Time `json:"createdAt"`
}

type Store struct {
	mu     sync.RWMutex
	owners map[string][]File
}

func New() *Store {
	at := func(day int) time.Time { return time.Date(2026, 12, day, 3, 0, 0, 0, time.UTC) }
	return &Store{owners: map[string][]File{
		fixture.AliceID: {
			{"f1", "示範流程.pdf", 248_320, at(24)},
			{"f2", "架構草圖.png", 1_153_434, at(25)},
			{"f3", "會議紀錄.md", 6_144, at(26)},
		},
		fixture.CarolID: {{"f4", "預算草稿.xlsx", 40_960, at(26)}},
	}}
}

// List never returns nil, so the JSON is always an array.
func (s *Store) List(owner string) []File {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]File{}, s.owners[owner]...)
}

func (s *Store) Add(owner, name string, size int64) (File, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.owners[owner]) >= limit {
		return File{}, httpx.ErrConflict
	}
	f := File{rand.Text(), name, size, time.Now().UTC().Truncate(time.Millisecond)}
	s.owners[owner] = append(s.owners[owner], f)
	return f, nil
}

// Delete reports ErrNotFound for another owner's file, the same as for one that does not exist.
func (s *Store) Delete(owner, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	files := s.owners[owner]
	i := slices.IndexFunc(files, func(f File) bool { return f.ID == id })
	if i < 0 {
		return httpx.ErrNotFound
	}
	s.owners[owner] = slices.Delete(files, i, i+1)
	return nil
}
