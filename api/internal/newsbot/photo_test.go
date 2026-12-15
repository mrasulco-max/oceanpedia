package newsbot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"strings"
	"testing"
	"time"
)

// bankFake menambah penyimpanan bank foto ke fakeStore.
type bankFake struct {
	*fakeStore
	bank  json.RawMessage
	media map[string]string
}

func (b *bankFake) Setting(ctx context.Context, key string, dst any) (bool, error) {
	if key == bankKey {
		if b.bank == nil {
			return false, nil
		}
		return true, json.Unmarshal(b.bank, dst)
	}
	return b.fakeStore.Setting(ctx, key, dst)
}
func (b *bankFake) SetSetting(_ context.Context, key string, v any, _ string) error {
	if key != bankKey {
		return errors.New("kunci tak terduga")
	}
	b.bank, _ = json.Marshal(v)
	return nil
}
func (b *bankFake) NewsBotMedia(_ context.Context, mime string, _ []byte) (string, error) {
	id := "m" + string(rune('0'+len(b.media)))
	b.media[id] = mime
	return id, nil
}

type fakeImages struct {
	calls   int
	fail    error
	prompts []string
}

func (f *fakeImages) Image(_ context.Context, prompt string) (string, []byte, error) {
	f.calls++
	f.prompts = append(f.prompts, prompt)
	if f.fail != nil {
		return "", nil, f.fail
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 16, 9)))
	return "image/png", buf.Bytes(), nil
}

func (b *bankFake) state(t *testing.T) PhotoBank {
	t.Helper()
	var pb PhotoBank
	if err := json.Unmarshal(b.bank, &pb); err != nil {
		t.Fatal(err)
	}
	return pb
}

func TestPhotoBankGeneratesThenRotates(t *testing.T) {
	bf := &bankFake{fakeStore: &fakeStore{}, media: map[string]string{}}
	img := &fakeImages{}
	bot := &Bot{Store: bf, Images: img, MediaURL: func(id string) string { return "https://cdn.test/media/" + id }, Now: time.Now}
	ctx, cancel := runCtx()
	defer cancel()
	ph, u := bot.photo(ctx, "forex")
	if ph == nil || u != "https://cdn.test/media/m0" || bf.media["m0"] != "image/jpeg" || img.calls != 1 {
		t.Fatalf("ph=%+v u=%q media=%v calls=%d", ph, u, bf.media, img.calls)
	}
	if !strings.Contains(img.prompts[0], "rupiah") || !strings.Contains(img.prompts[0], "no text") {
		t.Fatalf("prompt = %q", img.prompts[0])
	}
	// Bank penuh untuk kategori → tidak membuat lagi, pakai yang paling jarang dipakai.
	for i := 1; i < len(bankPrompts["forex"]); i++ {
		bot.photo(ctx, "forex")
	}
	if img.calls != 10 || len(bf.state(t).Photos) != 10 {
		t.Fatalf("calls=%d photos=%d", img.calls, len(bf.state(t).Photos))
	}
	seen := map[string]bool{}
	for i := 0; i < 10; i++ {
		ph, _ := bot.photo(ctx, "forex")
		seen[ph.MediaID] = true
	}
	if img.calls != 10 || len(seen) != 10 {
		t.Fatalf("rotasi: calls=%d unik=%d", img.calls, len(seen))
	}
}

func TestPhotoBankFailureFallsBackAndPauses(t *testing.T) {
	bf := &bankFake{fakeStore: &fakeStore{}, media: map[string]string{}}
	img := &fakeImages{fail: errors.New("imagen HTTP 400: billing required")}
	bot := &Bot{Store: bf, Images: img, MediaURL: func(id string) string { return "x/" + id }, Now: time.Now}
	ctx, cancel := runCtx()
	defer cancel()
	if ph, _ := bot.photo(ctx, "saham"); ph != nil {
		t.Fatal("tanpa foto harus nil (cover teks)")
	}
	st := bf.state(t)
	if !strings.Contains(st.LastError, "billing") || st.ErrorAt.IsZero() {
		t.Fatalf("bank=%+v", st)
	}
	bot.photo(ctx, "saham")
	if img.calls != 1 {
		t.Fatalf("harus jeda setelah gagal, calls=%d", img.calls)
	}
}

func TestRunPublishesWithAIPhoto(t *testing.T) {
	fs := &fakeStore{settings: Settings{Enabled: true, PerHour: 6, Categories: []string{"crypto"}}, counts: map[string]int{}}
	bf := &bankFake{fakeStore: fs, media: map[string]string{}}
	llm := &fakeLLM{draft: goodDraft(), verdict: Verdict{Lolos: true}}
	bot := testBot(t, fs, llm)
	bot.Store = bf
	bot.Images = &fakeImages{}
	bot.MediaURL = func(id string) string { return "https://cdn.test/media/" + id }
	ctx, cancel := runCtx()
	defer cancel()
	res := bot.Run(ctx, Options{})
	if res.Outcome != "published" || len(fs.published) != 1 {
		t.Fatalf("res=%+v", res)
	}
	p := fs.published[0]
	if p.CoverURL == nil || *p.CoverURL != "https://cdn.test/media/m0" || !strings.Contains(p.Body, "**Ilustrasi:** foto sampul dibuat AI") {
		t.Fatalf("cover=%v body=%q", p.CoverURL, p.Body)
	}
}
