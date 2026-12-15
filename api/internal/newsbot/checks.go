package newsbot

import (
	"math"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

var reNum = regexp.MustCompile(`\d(?:[\d.,]*\d)?`)

// numValues mengembalikan tafsiran nilai sebuah token angka: gaya Indonesia (1.234,5),
// gaya Inggris (1,234.5), dan polos.
func numValues(tok string) []float64 {
	var out []float64
	add := func(s string) {
		if v, err := strconv.ParseFloat(s, 64); err == nil {
			out = append(out, v)
		}
	}
	// Indonesia: titik = ribuan, koma = desimal.
	add(strings.ReplaceAll(strings.ReplaceAll(tok, ".", ""), ",", "."))
	// Inggris: koma = ribuan, titik = desimal.
	add(strings.ReplaceAll(tok, ",", ""))
	return out
}

// Numbers mengumpulkan semua nilai angka dalam teks.
func Numbers(text string) []string { return reNum.FindAllString(text, -1) }

func numberSet(text string) map[float64]bool {
	set := map[float64]bool{}
	for _, t := range Numbers(text) {
		for _, v := range numValues(t) {
			set[round(v)] = true
		}
	}
	return set
}

func round(v float64) float64 { return math.Round(v*1e6) / 1e6 }

// UnsupportedNumbers: angka di draf yang tidak ada di sumber (dengan format apa pun).
// Bilangan bulat 0–10 diizinkan (sering ditulis sebagai kata/urutan di sumber).
func UnsupportedNumbers(draft, source string) []string {
	src := numberSet(source)
	var bad []string
	seen := map[string]bool{}
	for _, t := range Numbers(draft) {
		ok := false
		for _, v := range numValues(t) {
			if src[round(v)] || (v == math.Trunc(v) && v >= 0 && v <= 10) {
				ok = true
				break
			}
		}
		if !ok && !seen[t] {
			seen[t] = true
			bad = append(bad, t)
		}
	}
	return bad
}

// words menormalkan teks menjadi kata huruf kecil (huruf & angka saja).
func words(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

// SharedRuns menghitung rangkaian n kata yang sama persis antara draf dan sumber (indikasi salin-tempel).
func SharedRuns(draft, source string, n int) int {
	sw := words(source)
	grams := map[string]bool{}
	for i := 0; i+n <= len(sw); i++ {
		grams[strings.Join(sw[i:i+n], " ")] = true
	}
	dw := words(draft)
	count := 0
	for i := 0; i+n <= len(dw); i++ {
		if grams[strings.Join(dw[i:i+n], " ")] {
			count++
			i += n - 1 // hitung rangkaian yang tidak tumpang tindih
		}
	}
	return count
}

var stop = map[string]bool{
	"the": true, "a": true, "an": true, "of": true, "to": true, "in": true, "on": true, "for": true, "and": true, "as": true, "is": true, "at": true, "by": true, "with": true, "its": true, "from": true,
	"di": true, "ke": true, "dari": true, "dan": true, "yang": true, "untuk": true, "pada": true, "ini": true, "itu": true, "dengan": true, "akan": true, "jadi": true, "karena": true,
}

func keyWords(s string) map[string]bool {
	out := map[string]bool{}
	for _, w := range words(s) {
		if len(w) > 2 && !stop[w] {
			out[w] = true
		}
	}
	return out
}

// Similar: kemiripan Jaccard kata kunci dua judul (0–1).
func Similar(a, b string) float64 {
	A, B := keyWords(a), keyWords(b)
	if len(A) == 0 || len(B) == 0 {
		return 0
	}
	inter := 0
	for w := range A {
		if B[w] {
			inter++
		}
	}
	return float64(inter) / float64(len(A)+len(B)-inter)
}

// CopiedPhrases mengembalikan contoh rangkaian n kata yang sama persis dengan sumber (untuk umpan balik ke penulis).
func CopiedPhrases(draft, source string, n, limit int) []string {
	sw := words(source)
	grams := map[string]bool{}
	for i := 0; i+n <= len(sw); i++ {
		grams[strings.Join(sw[i:i+n], " ")] = true
	}
	dw := words(draft)
	var out []string
	for i := 0; i+n <= len(dw) && len(out) < limit; i++ {
		if g := strings.Join(dw[i:i+n], " "); grams[g] {
			out = append(out, g)
			i += n - 1
		}
	}
	return out
}
