// Package store keeps tasks in memory, separated by owner. A restart resets it.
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

type Status string

const (
	Todo  Status = "todo"
	Doing Status = "doing"
	Done  Status = "done"
)

func (s Status) Valid() bool { return s == Todo || s == Doing || s == Done }

type Task struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Status    Status    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
}

type Store struct {
	mu     sync.RWMutex
	owners map[string][]Task
}

func New() *Store {
	at := func(day int) time.Time { return time.Date(2026, 12, day, 1, 0, 0, 0, time.UTC) }
	return &Store{owners: map[string][]Task{
		fixture.AliceID: {
			{"t1", "確認模組載入流程", Doing, at(24)},
			{"t2", "整理示範腳本", Todo, at(25)},
			{"t3", "建立設計代幣", Done, at(23)},
		},
		fixture.BobID:   {{"t4", "準備會議室", Todo, at(26)}},
		fixture.CarolID: {{"t5", "核對預算", Doing, at(26)}},
	}}
}

// List never returns nil, so the JSON is always an array.
func (s *Store) List(owner string) []Task {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]Task{}, s.owners[owner]...)
}

func (s *Store) Add(owner, title string) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.owners[owner]) >= limit {
		return Task{}, httpx.ErrConflict
	}
	t := Task{rand.Text(), title, Todo, time.Now().UTC().Truncate(time.Millisecond)}
	s.owners[owner] = append(s.owners[owner], t)
	return t, nil
}

// SetStatus reports ErrNotFound for another owner's task, the same as for one that does not exist.
func (s *Store) SetStatus(owner, id string, status Status) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tasks := s.owners[owner]
	i := slices.IndexFunc(tasks, func(t Task) bool { return t.ID == id })
	if i < 0 {
		return Task{}, httpx.ErrNotFound
	}
	tasks[i].Status = status
	return tasks[i], nil
}
