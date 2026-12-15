package store

import "testing"

func TestPgTextArrayEscapes(t *testing.T) {
	cases := map[string][]string{
		`{}`: nil,
		`{"https://x.test/a?utm_source=rss&utm_medium=rss"}`: {"https://x.test/a?utm_source=rss&utm_medium=rss"},
		`{"a\"b\\c","<d>"}`: {`a"b\c`, "<d>"},
	}
	for want, in := range cases {
		if got := pgTextArray(in); got != want {
			t.Errorf("pgTextArray(%q) = %s, want %s", in, got, want)
		}
	}
}
