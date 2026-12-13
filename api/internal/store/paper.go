package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// ======================================================================= Paper trading (simulasi)
//
// Simulasi beli/jual dengan uang virtual USD. Tidak ada uang sungguhan, setoran, atau broker:
// harga eksekusi diambil server dari data pasar OceanBird saat order dikirim.
//
// Model margin: Balance (kolom cash) hanya berubah oleh P/L terealisasi dan tidak pernah negatif.
// Setiap posisi mengunci margin = nilai posisi / leverage. Ekuitas = balance + P/L belum terealisasi,
// margin bebas = ekuitas − margin terpakai. Leverage 1:1 berarti margin = nilai posisi penuh.

// PaperMaxBalance saldo virtual awal tertinggi (dan bawaan) per akun simulasi.
const PaperMaxBalance = 100000

// PaperMinBalance saldo virtual awal terendah yang boleh dipilih saat reset.
const PaperMinBalance = 100

// PaperLeverages pilihan leverage simulasi (1 = tanpa leverage).
var PaperLeverages = []int{1, 500, 800, 1000, 1500, 2000}

// ValidPaperLeverage memeriksa leverage termasuk pilihan yang tersedia.
func ValidPaperLeverage(l int) bool {
	for _, v := range PaperLeverages {
		if v == l {
			return true
		}
	}
	return false
}

var (
	// ErrPaperFunds: margin bebas tidak cukup untuk order beli.
	ErrPaperFunds = errors.New("paper: margin bebas tidak cukup")
	// ErrPaperHoldings: jumlah jual melebihi posisi yang dimiliki.
	ErrPaperHoldings = errors.New("paper: posisi tidak cukup")
	// ErrPaperLeverage: leverage tidak valid atau berbeda dengan posisi terbuka.
	ErrPaperLeverage = errors.New("paper: leverage berbeda dengan posisi terbuka")
)

// PaperAccount ringkasan akun simulasi (nilai dalam USD).
type PaperAccount struct {
	StartingBalance float64         `json:"starting_balance"`
	Balance         float64         `json:"balance"`
	DefaultLeverage int             `json:"default_leverage"`
	CreatedAt       time.Time       `json:"created_at"`
	ResetAt         time.Time       `json:"reset_at"`
	Positions       []PaperPosition `json:"positions"`
	Orders          []PaperOrder    `json:"orders"`
	RealizedPnL     float64         `json:"realized_pnl"`
}

// PaperPosition posisi beli (long) yang masih terbuka.
type PaperPosition struct {
	Symbol    string    `json:"symbol"`
	Quantity  float64   `json:"quantity"`
	AvgPrice  float64   `json:"avg_price"`
	Leverage  int       `json:"leverage"`
	Margin    float64   `json:"margin"`
	UpdatedAt time.Time `json:"updated_at"`
}

// PaperOrder satu order simulasi yang sudah tereksekusi.
type PaperOrder struct {
	ID          string    `json:"id"`
	Symbol      string    `json:"symbol"`
	Side        string    `json:"side"`
	Quantity    float64   `json:"quantity"`
	Price       float64   `json:"price"`
	Notional    float64   `json:"notional"`
	Leverage    int       `json:"leverage"`
	Margin      float64   `json:"margin"`
	RealizedPnL *float64  `json:"realized_pnl"`
	Reason      string    `json:"reason"` // manual | stop_out
	CreatedAt   time.Time `json:"created_at"`
}

// PaperTradeIn masukan eksekusi order simulasi.
type PaperTradeIn struct {
	Symbol   string
	Side     string // buy | sell
	Quantity float64
	Price    float64 // harga USD dari server
	Leverage int     // untuk beli
	Reason   string  // manual | stop_out
	// Unrealized: P/L belum terealisasi seluruh posisi pada harga kini (dihitung API),
	// dipakai untuk margin bebas = balance + Unrealized − margin terpakai.
	Unrealized float64
}

const qPaperEnsure = `INSERT INTO paper_accounts (user_id) VALUES ($1::uuid) ON CONFLICT (user_id) DO NOTHING`

// PaperAccount mengembalikan akun simulasi pengguna (dibuat otomatis dengan saldo 100.000 USD).
func (p *PG) PaperAccount(ctx context.Context, userID string, orderLimit int) (PaperAccount, error) {
	a := PaperAccount{Positions: []PaperPosition{}, Orders: []PaperOrder{}}
	if _, err := p.DB.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return a, err
	}
	err := p.DB.QueryRowContext(ctx, `SELECT starting_balance::float8, cash::float8, default_leverage, created_at, reset_at,
  COALESCE((SELECT sum(realized_pnl)::float8 FROM paper_orders WHERE user_id = $1::uuid), 0)
FROM paper_accounts WHERE user_id = $1::uuid`, userID).Scan(&a.StartingBalance, &a.Balance, &a.DefaultLeverage, &a.CreatedAt, &a.ResetAt, &a.RealizedPnL)
	if err != nil {
		return a, err
	}
	rows, err := p.DB.QueryContext(ctx, `SELECT symbol, quantity::float8, avg_price::float8, leverage, margin::float8, updated_at
FROM paper_positions WHERE user_id = $1::uuid ORDER BY updated_at DESC`, userID)
	if err != nil {
		return a, err
	}
	defer rows.Close()
	for rows.Next() {
		var x PaperPosition
		if err := rows.Scan(&x.Symbol, &x.Quantity, &x.AvgPrice, &x.Leverage, &x.Margin, &x.UpdatedAt); err != nil {
			return a, err
		}
		a.Positions = append(a.Positions, x)
	}
	if err := rows.Err(); err != nil {
		return a, err
	}
	if orderLimit <= 0 || orderLimit > 200 {
		orderLimit = 50
	}
	orows, err := p.DB.QueryContext(ctx, `SELECT id::text, symbol, side, quantity::float8, price::float8, notional::float8, leverage, realized_pnl::float8, reason, created_at
FROM paper_orders WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT $2`, userID, orderLimit)
	if err != nil {
		return a, err
	}
	defer orows.Close()
	for orows.Next() {
		var o PaperOrder
		var pnl sql.NullFloat64
		if err := orows.Scan(&o.ID, &o.Symbol, &o.Side, &o.Quantity, &o.Price, &o.Notional, &o.Leverage, &pnl, &o.Reason, &o.CreatedAt); err != nil {
			return a, err
		}
		if pnl.Valid {
			v := pnl.Float64
			o.RealizedPnL = &v
		}
		if o.Leverage > 0 {
			o.Margin = o.Notional / float64(o.Leverage)
		}
		a.Orders = append(a.Orders, o)
	}
	return a, orows.Err()
}

// PaperTrade mengeksekusi order pasar simulasi pada harga USD dari server (dalam satu transaksi).
// Beli mengunci margin (nilai / leverage) bila margin bebas cukup; jual menutup sebagian/seluruh
// posisi, merealisasikan P/L ke balance (tidak pernah di bawah 0) dan melepas margin sebanding.
func (p *PG) PaperTrade(ctx context.Context, userID string, in PaperTradeIn) (PaperOrder, error) {
	qty, price := in.Quantity, in.Price
	reason := in.Reason
	if reason == "" {
		reason = "manual"
	}
	o := PaperOrder{Symbol: in.Symbol, Side: in.Side, Quantity: qty, Price: price, Notional: qty * price, Reason: reason}
	tx, err := p.DB.BeginTx(ctx, nil)
	if err != nil {
		return o, err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return o, err
	}
	var balance float64
	if err := tx.QueryRowContext(ctx, `SELECT cash::float8 FROM paper_accounts WHERE user_id = $1::uuid FOR UPDATE`, userID).Scan(&balance); err != nil {
		return o, err
	}
	var used float64
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(sum(margin), 0)::float8 FROM paper_positions WHERE user_id = $1::uuid`, userID).Scan(&used); err != nil {
		return o, err
	}
	var held, avg, posMargin float64
	var posLev int
	err = tx.QueryRowContext(ctx, `SELECT quantity::float8, avg_price::float8, leverage, margin::float8 FROM paper_positions WHERE user_id = $1::uuid AND symbol = $2 FOR UPDATE`, userID, in.Symbol).Scan(&held, &avg, &posLev, &posMargin)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return o, err
	}
	var pnl sql.NullFloat64
	switch in.Side {
	case "buy":
		lev := in.Leverage
		if !ValidPaperLeverage(lev) {
			return o, ErrPaperLeverage
		}
		if held > 0 && posLev != lev {
			return o, ErrPaperLeverage
		}
		o.Leverage = lev
		o.Margin = o.Notional / float64(lev)
		free := balance + in.Unrealized - used
		// Toleransi pembulatan sen agar "maks" tetap lolos.
		if o.Margin > free+0.005 {
			return o, ErrPaperFunds
		}
		nq := held + qty
		navg := (held*avg + qty*price) / nq
		if _, err := tx.ExecContext(ctx, `INSERT INTO paper_positions (user_id, symbol, quantity, avg_price, leverage, margin) VALUES ($1::uuid, $2, $3, $4, $5, $6)
ON CONFLICT (user_id, symbol) DO UPDATE SET quantity = EXCLUDED.quantity, avg_price = EXCLUDED.avg_price, margin = EXCLUDED.margin, updated_at = now()`,
			userID, in.Symbol, nq, navg, lev, posMargin+o.Margin); err != nil {
			return o, err
		}
	case "sell":
		// Sisa sangat kecil (debu pembulatan) dianggap habis.
		if held <= 0 || qty > held*(1+1e-9) {
			return o, ErrPaperHoldings
		}
		if qty > held || held-qty < held*1e-9 {
			qty = held
			o.Quantity = qty
			o.Notional = qty * price
		}
		o.Leverage = posLev
		release := posMargin * qty / held
		o.Margin = release
		pnl = sql.NullFloat64{Float64: (price - avg) * qty, Valid: true}
		if left := held - qty; left > 0 {
			if _, err := tx.ExecContext(ctx, `UPDATE paper_positions SET quantity = $3, margin = GREATEST(margin - $4, 0), updated_at = now() WHERE user_id = $1::uuid AND symbol = $2`, userID, in.Symbol, left, release); err != nil {
				return o, err
			}
		} else if _, err := tx.ExecContext(ctx, `DELETE FROM paper_positions WHERE user_id = $1::uuid AND symbol = $2`, userID, in.Symbol); err != nil {
			return o, err
		}
		// Perlindungan saldo negatif: balance tidak pernah di bawah 0.
		if _, err := tx.ExecContext(ctx, `UPDATE paper_accounts SET cash = GREATEST(cash + $2, 0) WHERE user_id = $1::uuid`, userID, pnl.Float64); err != nil {
			return o, err
		}
	default:
		return o, errors.New("paper: sisi order tidak dikenal")
	}
	if pnl.Valid {
		v := pnl.Float64
		o.RealizedPnL = &v
	}
	if err := tx.QueryRowContext(ctx, `INSERT INTO paper_orders (user_id, symbol, side, quantity, price, notional, realized_pnl, leverage, reason)
VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id::text, created_at`, userID, in.Symbol, in.Side, o.Quantity, price, o.Notional, pnl, o.Leverage, reason).Scan(&o.ID, &o.CreatedAt); err != nil {
		return o, err
	}
	return o, tx.Commit()
}

// PaperSetLeverage menyimpan leverage bawaan akun simulasi.
func (p *PG) PaperSetLeverage(ctx context.Context, userID string, lev int) error {
	if !ValidPaperLeverage(lev) {
		return ErrPaperLeverage
	}
	if _, err := p.DB.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return err
	}
	_, err := p.DB.ExecContext(ctx, `UPDATE paper_accounts SET default_leverage = $2 WHERE user_id = $1::uuid`, userID, lev)
	return err
}

// PaperReset menghapus posisi & riwayat lalu mengisi saldo virtual kembali (maks. 100.000 USD).
func (p *PG) PaperReset(ctx context.Context, userID string, balance float64) error {
	if balance < PaperMinBalance || balance > PaperMaxBalance {
		return errors.New("paper: saldo di luar batas")
	}
	tx, err := p.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `DELETE FROM paper_positions WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM paper_orders WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO paper_accounts (user_id, starting_balance, cash, reset_at) VALUES ($1::uuid, $2, $2, now())
ON CONFLICT (user_id) DO UPDATE SET starting_balance = EXCLUDED.starting_balance, cash = EXCLUDED.cash, reset_at = now()`, userID, balance); err != nil {
		return err
	}
	return tx.Commit()
}
