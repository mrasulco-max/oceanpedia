package newsbot

import (
	"bytes"
	"context"
	"image"
	"image/jpeg"
	_ "image/png" // dekode PNG dari model gambar
	"sort"
	"time"
)

// Bank foto cover: setiap kategori punya sejumlah foto realistis buatan AI (model gambar Gemini) yang dibuat sekali,
// satu per jalan bot, lalu dipakai bergiliran (yang paling jarang dipakai dulu). Total ±60 foto.

// ImageGen membuat satu gambar dari prompt (model gambar Gemini di produksi).
type ImageGen interface {
	Image(ctx context.Context, prompt string) (mime string, data []byte, err error)
}

// BankStore: penyimpanan bank foto (app_settings "newsbot_photos" + tabel media).
type BankStore interface {
	SetSetting(ctx context.Context, key string, v any, by string) error
	NewsBotMedia(ctx context.Context, mime string, data []byte) (string, error)
}

// BankPhoto adalah satu foto di bank.
type BankPhoto struct {
	MediaID  string    `json:"id"`
	Category string    `json:"cat"`
	Prompt   int       `json:"prompt"` // indeks di bankPrompts[cat]
	Used     int       `json:"used"`
	LastUsed time.Time `json:"last_used,omitzero"`
	Created  time.Time `json:"created"`
}

// PhotoBank disimpan di app_settings kunci "newsbot_photos".
type PhotoBank struct {
	Photos    []BankPhoto `json:"photos"`
	LastError string      `json:"last_error,omitempty"`
	ErrorAt   time.Time   `json:"error_at,omitzero"`
}

const bankKey = "newsbot_photos"

// bankRetry: jeda sebelum mencoba membuat foto lagi setelah gagal (mis. kunci belum berbayar).
const bankRetry = time.Hour

const photoStyle = "Realistic editorial news photograph, natural lighting, shot on a professional DSLR, 16:9, sharp detail, " +
	"no text, no captions, no logos, no watermarks, no readable signs. Scene: "

// bankPrompts: 10 adegan per kategori (total 60 foto).
var bankPrompts = map[string][]string{
	"saham": {
		"traders watching multiple stock market monitors with green and red candlestick charts in a modern trading room",
		"close-up of a laptop showing a rising stock chart on a wooden desk with a coffee cup, shallow depth of field",
		"the interior of a stock exchange hall with large electronic price boards, blurred people walking",
		"a businessman in Jakarta checking stock prices on his smartphone near an office window with city skyline",
		"financial district skyscrapers at dusk with glowing office windows, wide angle",
		"hands on a keyboard next to a monitor with a falling red stock index line, dim office light",
		"an investor reading a printed financial report with charts at a desk, morning light",
		"a wall of screens with stock tickers and market heatmaps in a brokerage office",
		"aerial view of a central business district with modern glass towers in Southeast Asia",
		"a quiet trading desk at night lit by several monitors showing candlestick charts",
	},
	"forex": {
		"a fan of Indonesian rupiah banknotes next to US dollar bills on a table, close-up",
		"a currency exchange counter with a digital rate board, soft focus background",
		"stacks of euro, US dollar and Japanese yen banknotes arranged on a dark surface",
		"a trader analyzing currency pair charts on two monitors in a dim room",
		"close-up of a calculator, banknotes from several countries and a pen on a desk",
		"an airport money changer booth with glowing exchange rate display",
		"US dollar bills being counted by a banknote counting machine",
		"a world map with banknotes and coins from different countries laid on top",
		"rolled Indonesian rupiah banknotes held by a rubber band on a wooden table",
		"a forex chart on a tablet held in hand with blurred city lights behind",
	},
	"crypto": {
		"a physical gold bitcoin coin standing on a computer motherboard, macro shot",
		"a cryptocurrency mining rig with rows of graphics cards and blue LED light",
		"a hand holding a smartphone with a crypto trading app chart, blurred background",
		"several physical crypto coins (bitcoin and ether) scattered on a dark reflective surface",
		"a data center corridor with server racks and cool blue lighting",
		"a hardware crypto wallet device next to a laptop on a desk",
		"a person watching a volatile crypto price chart on a large monitor at night",
		"macro photo of a bitcoin coin with a red downward chart reflected on its surface",
		"rows of ASIC bitcoin mining machines in an industrial warehouse",
		"a gold bitcoin coin and a silver ethereum coin on top of a keyboard",
	},
	"komoditas": {
		"stacked gold bars in a bank vault under warm light",
		"an oil refinery with tall towers and pipelines at sunset",
		"a large coal mine with heavy trucks and conveyor belts, aerial view",
		"oil pump jacks on a dry field at golden hour",
		"a palm oil plantation with harvested fresh fruit bunches in Indonesia",
		"a cargo ship carrying containers at a busy port with cranes",
		"silver bullion bars and coins on a dark velvet surface",
		"a nickel smelter industrial site with smoke stacks under a cloudy sky",
		"farmers harvesting rice in a green Indonesian paddy field",
		"an LNG tanker ship at sea with calm water",
	},
	"ekonomi": {
		"a busy traditional market in Indonesia with vendors selling vegetables",
		"Jakarta city skyline with traffic on a main road at dusk",
		"a container terminal with stacked colorful shipping containers and cranes",
		"a factory production line with workers in safety gear",
		"shoppers at a supermarket checkout counter, everyday economy",
		"a construction site with cranes building a high-rise in a city",
		"an office meeting room with people discussing economic charts on a screen",
		"a highway toll road with trucks transporting goods, aerial view",
		"a shopping mall interior with people walking past stores",
		"a small business owner counting cash at a shop counter",
	},
	"kebijakan": {
		"the facade of a central bank building with columns under a clear sky",
		"an empty press conference podium with microphones in a formal hall",
		"a formal government meeting room with a long table and chairs",
		"a gavel on a desk next to financial documents",
		"a bank officer reviewing interest rate documents at a desk",
		"a parliament building exterior with flags at daytime",
		"close-up of microphones at a press briefing with blurred officials behind",
		"stacks of policy documents and a pen on a polished wooden table",
		"a modern bank headquarters tower in a financial district",
		"a calculator, a percentage sign wooden block and banknotes on a desk",
	},
}

// photo memilih (atau sekali-sekali membuat) foto cover untuk kategori. Gagal → nil (cover teks).
func (b *Bot) photo(ctx context.Context, cat string) (*BankPhoto, string) {
	bs, ok := b.Store.(BankStore)
	if !ok || b.MediaURL == nil {
		return nil, ""
	}
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	var bank PhotoBank
	_, err := b.Store.Setting(sctx, bankKey, &bank)
	cancel()
	if err != nil {
		b.log().Warn("newsbot: bank foto tidak terbaca", "err", err)
		return nil, ""
	}
	now := b.now().UTC()
	have := map[int]bool{}
	for _, p := range bank.Photos {
		if p.Category == cat {
			have[p.Prompt] = true
		}
	}
	chosen := -1
	prompts := bankPrompts[cat]
	// Buat satu foto baru bila bank kategori belum penuh, tidak sedang jeda setelah gagal, dan waktu cukup.
	if b.Images != nil && len(have) < len(prompts) && now.Sub(bank.ErrorAt) > bankRetry && timeLeft(ctx) > 20*time.Second {
		idx := 0
		for have[idx] {
			idx++
		}
		gctx, gcancel := context.WithTimeout(ctx, min(18*time.Second, timeLeft(ctx)-8*time.Second))
		mime, data, gerr := b.Images.Image(gctx, photoStyle+prompts[idx])
		gcancel()
		if gerr == nil {
			mime, data = toJPEG(mime, data)
			mctx, mcancel := context.WithTimeout(context.WithoutCancel(ctx), 8*time.Second)
			id, merr := bs.NewsBotMedia(mctx, mime, data)
			mcancel()
			gerr = merr
			if merr == nil {
				bank.Photos = append(bank.Photos, BankPhoto{MediaID: id, Category: cat, Prompt: idx, Created: now})
				chosen = len(bank.Photos) - 1
				bank.LastError, bank.ErrorAt = "", time.Time{}
			}
		}
		if gerr != nil {
			bank.LastError, bank.ErrorAt = clip(gerr.Error(), 300), now
			b.log().Warn("newsbot: foto AI gagal dibuat", "category", cat, "err", gerr)
		}
	}
	if chosen < 0 {
		var pool []int
		for i, p := range bank.Photos {
			if p.Category == cat {
				pool = append(pool, i)
			}
		}
		if len(pool) == 0 {
			b.saveBank(ctx, bs, bank)
			return nil, ""
		}
		sort.SliceStable(pool, func(i, j int) bool {
			a, c := bank.Photos[pool[i]], bank.Photos[pool[j]]
			if a.Used != c.Used {
				return a.Used < c.Used
			}
			return a.LastUsed.Before(c.LastUsed)
		})
		chosen = pool[0]
	}
	bank.Photos[chosen].Used++
	bank.Photos[chosen].LastUsed = now
	out := bank.Photos[chosen]
	b.saveBank(ctx, bs, bank)
	return &out, b.MediaURL(out.MediaID)
}

func (b *Bot) saveBank(ctx context.Context, bs BankStore, bank PhotoBank) {
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := bs.SetSetting(sctx, bankKey, bank, ""); err != nil {
		b.log().Warn("newsbot: bank foto tidak tersimpan", "err", err)
	}
}

func timeLeft(ctx context.Context) time.Duration {
	if d, ok := ctx.Deadline(); ok {
		return time.Until(d)
	}
	return time.Minute
}

// toJPEG mengubah PNG besar dari model gambar menjadi JPEG (kualitas 85) agar cover ringan.
func toJPEG(mime string, data []byte) (string, []byte) {
	if mime == "image/jpeg" {
		return mime, data
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return mime, data
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		return mime, data
	}
	return "image/jpeg", buf.Bytes()
}
