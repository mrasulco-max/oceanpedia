package api

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"math/rand"
	"testing"
)

func TestVariantWidth(t *testing.T) {
	cases := map[string]int{"": 0, "x": 0, "-5": 0, "100": 160, "320": 320, "321": 480, "700": 960, "5000": 1280}
	for in, want := range cases {
		if got := variantWidth(in); got != want {
			t.Errorf("variantWidth(%q) = %d, mau %d", in, got, want)
		}
	}
}

func noisy(w, h int, alpha bool) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			a := uint8(255)
			if alpha && x < w/4 {
				a = 100
			}
			img.Set(x, y, color.NRGBA{uint8(x*7 + rand.Intn(40)), uint8(y*13 + rand.Intn(40)), uint8((x^y)*3 + rand.Intn(40)), a})
		}
	}
	return img
}

func TestResizeJPEG(t *testing.T) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, noisy(1600, 900, false), &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	out, mime, ok := resizeImage(buf.Bytes(), "image/jpeg", 640)
	if !ok || mime != "image/jpeg" {
		t.Fatalf("ok=%v mime=%s", ok, mime)
	}
	if len(out) >= buf.Len() {
		t.Fatalf("tidak lebih kecil: %d >= %d", len(out), buf.Len())
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(out))
	if err != nil || cfg.Width != 640 || cfg.Height != 360 {
		t.Fatalf("ukuran %dx%d err=%v", cfg.Width, cfg.Height, err)
	}
}

func TestResizePNGAlphaStaysPNG(t *testing.T) {
	var buf bytes.Buffer
	if err := png.Encode(&buf, noisy(1200, 600, true)); err != nil {
		t.Fatal(err)
	}
	out, mime, ok := resizeImage(buf.Bytes(), "image/png", 320)
	if !ok || mime != "image/png" {
		t.Fatalf("ok=%v mime=%s", ok, mime)
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(out))
	if err != nil || cfg.Width != 320 {
		t.Fatalf("lebar %d err=%v", cfg.Width, err)
	}
}

func TestResizeSkipsGIFAndGarbage(t *testing.T) {
	if _, _, ok := resizeImage([]byte("GIF89a..."), "image/gif", 320); ok {
		t.Fatal("GIF harus dikirim apa adanya")
	}
	if _, _, ok := resizeImage([]byte("bukan gambar"), "image/jpeg", 320); ok {
		t.Fatal("data rusak harus dikirim apa adanya")
	}
}
