package api

import (
	"bytes"
	"image"
	"image/color"
	_ "image/gif" // dekode GIF
	"image/jpeg"
	"image/png"
	"strconv"

	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // dekode WebP
)

// mediaWidths adalah lebar varian gambar yang boleh diminta lewat ?w= (dipakai srcset di web).
// Daftar tetap agar cache CDN tidak terpecah oleh lebar acak.
var mediaWidths = []int{160, 320, 480, 640, 960, 1280}

// variantWidth membulatkan ?w= ke lebar varian terdekat di atasnya (0 = ukuran asli).
func variantWidth(raw string) int {
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return 0
	}
	for _, w := range mediaWidths {
		if n <= w {
			return w
		}
	}
	return mediaWidths[len(mediaWidths)-1]
}

// resizeImage mengecilkan gambar ke lebar w (rasio tetap) dan mengompresnya:
// JPEG kualitas 78 untuk gambar tanpa transparansi, PNG untuk yang transparan.
// ok=false bila gambar tidak bisa didekode atau sudah lebih kecil dari w dan tidak perlu diubah.
func resizeImage(data []byte, mime string, w int) (out []byte, outMime string, ok bool) {
	if w <= 0 || mime == "image/gif" {
		return nil, "", false // GIF bisa beranimasi: kirim apa adanya
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, "", false
	}
	b := src.Bounds()
	if b.Dx() <= 0 || b.Dy() <= 0 {
		return nil, "", false
	}
	dst := src
	if b.Dx() > w {
		h := b.Dy() * w / b.Dx()
		if h < 1 {
			h = 1
		}
		r := image.NewRGBA(image.Rect(0, 0, w, h))
		xdraw.CatmullRom.Scale(r, r.Bounds(), src, b, xdraw.Src, nil)
		dst = r
	}
	var buf bytes.Buffer
	if hasAlpha(dst) {
		enc := png.Encoder{CompressionLevel: png.BestCompression}
		if err := enc.Encode(&buf, dst); err != nil {
			return nil, "", false
		}
		outMime = "image/png"
	} else {
		if err := jpeg.Encode(&buf, flatten(dst), &jpeg.Options{Quality: 78}); err != nil {
			return nil, "", false
		}
		outMime = "image/jpeg"
	}
	// Bila hasil tidak lebih kecil dari aslinya (mis. gambar asli sudah kecil), pakai aslinya.
	if buf.Len() >= len(data) {
		return nil, "", false
	}
	return buf.Bytes(), outMime, true
}

// hasAlpha mengecek apakah ada piksel yang tidak sepenuhnya buram (sampel tiap 4 piksel).
func hasAlpha(img image.Image) bool {
	if o, ok := img.(interface{ Opaque() bool }); ok && o.Opaque() {
		return false
	}
	switch img.ColorModel() {
	case color.YCbCrModel, color.GrayModel, color.CMYKModel:
		return false
	}
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y += 4 {
		for x := b.Min.X; x < b.Max.X; x += 4 {
			if _, _, _, a := img.At(x, y).RGBA(); a < 0xffff {
				return true
			}
		}
	}
	return false
}

// flatten menempatkan gambar di atas latar putih (JPEG tidak punya kanal alfa).
func flatten(img image.Image) image.Image {
	if _, ok := img.(*image.YCbCr); ok {
		return img
	}
	b := img.Bounds()
	r := image.NewRGBA(b)
	xdraw.Draw(r, b, image.White, image.Point{}, xdraw.Src)
	xdraw.Draw(r, b, img, b.Min, xdraw.Over)
	return r
}
