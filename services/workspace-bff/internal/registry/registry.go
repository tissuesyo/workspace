// Package registry serves the approved module list. The rules match
// packages/contracts/src/registry.ts; both run against packages/contracts/fixtures/registry.
package registry

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
)

type Module struct {
	ID              string            `json:"id"`
	Label           map[string]string `json:"label"`
	Icon            string            `json:"icon"`
	Route           string            `json:"route"`
	Entry           string            `json:"entry"`
	RemoteName      string            `json:"remoteName"`
	ExposedModule   string            `json:"exposedModule"`
	ContractVersion int               `json:"contractVersion"`
	Enabled         bool              `json:"enabled"`
	Version         string            `json:"version"`
}

var (
	idPattern      = regexp.MustCompile(`^[a-z][a-z0-9-]{0,31}$`)
	versionPattern = regexp.MustCompile(`^\d{1,5}\.\d{1,5}\.\d{1,5}$`)
	remotePattern  = regexp.MustCompile(`^[a-z][a-zA-Z0-9_]{0,31}$`)
	reserved       = []string{"auth", "api", "modules", "assets", "healthz", "readyz"}
)

func validLabel(s string) bool {
	return strings.TrimSpace(s) != "" && len(utf16.Encode([]rune(s))) <= 40
}

func (m Module) problem() string {
	switch {
	case !idPattern.MatchString(m.ID) || slices.Contains(reserved, m.ID):
		return "invalid id"
	case !versionPattern.MatchString(m.Version):
		return "invalid version"
	case m.Entry != "/modules/"+m.ID+"/"+m.Version+"/mf-manifest.json":
		return "entry is not the approved path"
	case m.Route != "/"+m.ID:
		return "route must equal /{id}"
	case !remotePattern.MatchString(m.RemoteName):
		return "invalid remoteName"
	case m.ExposedModule != "./App":
		return "invalid exposedModule"
	case !validLabel(m.Label["zh-TW"]) || !validLabel(m.Label["en"]):
		return "invalid label"
	}
	return ""
}

// Parse rejects the whole file when one entry is invalid: the operator must fix it.
func Parse(raw []byte) ([]Module, error) {
	var file struct {
		Modules []Module `json:"modules"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		return nil, errors.New("registry is not valid JSON")
	}
	if file.Modules == nil {
		return nil, errors.New("registry has no modules list")
	}
	seen := map[string]bool{}
	for i, m := range file.Modules {
		if problem := m.problem(); problem != "" {
			return nil, fmt.Errorf("module %d: %s", i, problem)
		}
		if seen["id:"+m.ID] || seen["remote:"+m.RemoteName] {
			return nil, fmt.Errorf("module %d: duplicate id or remoteName", i)
		}
		seen["id:"+m.ID], seen["remote:"+m.RemoteName] = true, true
	}
	return file.Modules, nil
}

// Registry reads its file again when it changes, so a release or rollback needs no restart.
type Registry struct {
	path     string
	mu       sync.Mutex
	modified time.Time
	size     int64
	modules  []Module
}

func Open(path string) (*Registry, error) {
	r := &Registry{path: path}
	if err := r.reload(); err != nil {
		return nil, err
	}
	return r, nil
}

func (r *Registry) reload() error {
	info, err := os.Stat(r.path)
	if err != nil {
		return errors.New("registry file cannot be read")
	}
	if info.ModTime().Equal(r.modified) && info.Size() == r.size {
		return nil
	}
	raw, err := os.ReadFile(r.path)
	if err != nil {
		return errors.New("registry file cannot be read")
	}
	modules, err := Parse(raw)
	if err != nil {
		return err
	}
	r.modules, r.modified, r.size = modules, info.ModTime(), info.Size()
	return nil
}

// For returns the enabled modules this caller may use. A bad update keeps the last good list.
func (r *Registry) For(allowed func(role string) bool) []Module {
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.reload(); err != nil {
		slog.Error("registry update ignored", "reason", err.Error())
	}
	result := []Module{}
	for _, m := range r.modules {
		if m.Enabled && allowed(m.ID) {
			result = append(result, m)
		}
	}
	return result
}
