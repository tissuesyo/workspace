package registry

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

const fixtures = "../../../../packages/contracts/fixtures/registry"

func files(t *testing.T, kind string) []string {
	t.Helper()
	found, err := filepath.Glob(filepath.Join(fixtures, kind, "*.json"))
	if err != nil || len(found) == 0 {
		t.Fatalf("no %s contract fixtures found", kind)
	}
	return found
}

func read(t *testing.T, path string) []byte {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestSharedContractFixtures(t *testing.T) {
	for _, path := range files(t, "valid") {
		t.Run("MF-06: accepts "+filepath.Base(path), func(t *testing.T) {
			if _, err := Parse(read(t, path)); err != nil {
				t.Fatal(err)
			}
		})
	}
	for _, path := range files(t, "invalid") {
		t.Run("MF-06: rejects "+filepath.Base(path), func(t *testing.T) {
			if modules, err := Parse(read(t, path)); err == nil {
				t.Fatalf("accepted %+v", modules)
			}
		})
	}
	for _, raw := range []string{``, `[]`, `{}`, `{"modules":null}`} {
		if _, err := Parse([]byte(raw)); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}

func TestReloadKeepsLastGoodList(t *testing.T) {
	path := filepath.Join(t.TempDir(), "registry.json")
	later := time.Now()
	write := func(raw []byte) {
		t.Helper()
		later = later.Add(time.Second)
		if err := os.WriteFile(path, raw, 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(path, later, later); err != nil {
			t.Fatal(err)
		}
	}
	all := func(string) bool { return true }
	write(read(t, filepath.Join(fixtures, "valid/single.json")))
	r, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if got := r.For(all); len(got) != 1 || got[0].ID != "drive" {
		t.Fatalf("got %+v", got)
	}
	if got := r.For(func(string) bool { return false }); got == nil || len(got) != 0 {
		t.Fatalf("a caller without roles must get an empty list, got %+v", got)
	}
	write(read(t, filepath.Join(fixtures, "invalid/external-origin.json")))
	if got := r.For(all); len(got) != 1 {
		t.Fatalf("a bad update replaced the good list: %+v", got)
	}
	write(read(t, filepath.Join(fixtures, "valid/disabled.json")))
	if got := r.For(all); len(got) != 0 {
		t.Fatalf("a good update was not applied: %+v", got)
	}
	if _, err := Open(path + ".missing"); err == nil {
		t.Fatal("a missing file must stop the service")
	}
}
