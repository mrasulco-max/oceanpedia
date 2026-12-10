package migrate

import (
	"errors"
	"testing"
	"testing/fstest"
)

func TestUpFilesSorted(t *testing.T) {
	fsys := fstest.MapFS{
		"0002_b.up.sql":   {Data: []byte("SELECT 2")},
		"0001_a.up.sql":   {Data: []byte("SELECT 1")},
		"0001_a.down.sql": {Data: []byte("SELECT 0")},
		"embed.go":        {Data: []byte("package x")},
	}
	got, err := upFiles(fsys)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0] != "0001_a.up.sql" || got[1] != "0002_b.up.sql" {
		t.Fatalf("urutan salah: %v", got)
	}
}

func TestWrapPriv(t *testing.T) {
	for _, msg := range []string{
		"ERROR: must be owner of table economic_events (SQLSTATE 42501)",
		"ERROR: permission denied for schema app",
	} {
		if err := wrapPriv(errors.New(msg)); !errors.Is(err, ErrPrivilege) {
			t.Errorf("%q harus dikenali sebagai masalah izin", msg)
		}
	}
	if err := wrapPriv(errors.New("syntax error at or near")); errors.Is(err, ErrPrivilege) {
		t.Error("galat sintaks bukan masalah izin")
	}
	if wrapPriv(nil) != nil {
		t.Error("nil harus tetap nil")
	}
}
