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

// PaperMaxBalance saldo virtual awal tertinggi (dan bawaan) per akun simulasi.
const PaperMaxBalance = 100000

// PaperMinBalance saldo virtual awal terendah yang boleh dipilih saat reset.
const PaperMinBalance = 100

var (
	// ErrPaperFunds: kas virtual tidak cukup untuk order beli.
	ErrPaperFunds = errors.New("paper: kas virtual tidak cukup")
	// ErrPaperHoldings: jumlah jual melebihi posisi yang dimiliki.
	ErrPaperHoldings = errors.New("paper: posisi tidak cukup")
)

// PaperAccount ringkasan akun simulasi (nilai dalam USD).
type PaperAccount struct {
	StartingBalance float64         `json:"starting_balance"`
	Cash            float64         `json:"cash"`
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
	RealizedPnL *float64  `json:"realized_pnl"`
	CreatedAt   time.Time `json:"created_at"`
}

const qPaperEnsure = `INSERT INTO paper_accounts (user_id) VALUES ($1::uuid) ON CONFLICT (user_id) DO NOTHING`

// PaperAccount mengembalikan akun simulasi pengguna (dibuat otomatis dengan saldo 100.000 USD).
func (p *PG) PaperAccount(ctx context.Context, userID string, orderLimit int) (PaperAccount, error) {
	a := PaperAccount{Positions: []PaperPosition{}, Orders: []PaperOrder{}}
	if _, err := p.DB.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return a, err
	}
	err := p.DB.QueryRowContext(ctx, `SELECT starting_balance::float8, cash::float8, created_at, reset_at,
  COALESCE((SELECT sum(realized_pnl)::float8 FROM paper_orders WHERE user_id = $1::uuid), 0)
FROM paper_accounts WHERE user_id = $1::uuid`, userID).Scan(&a.StartingBalance, &a.Cash, &a.CreatedAt, &a.ResetAt, &a.RealizedPnL)
	if err != nil {
		return a, err
	}
	rows, err := p.DB.QueryContext(ctx, `SELECT symbol, quantity::float8, avg_price::float8, updated_at
FROM paper_positions WHERE user_id = $1::uuid ORDER BY updated_at DESC`, userID)
	if err != nil {
		return a, err
	}
	defer rows.Close()
	for rows.Next() {
		var x PaperPosition
		if err := rows.Scan(&x.Symbol, &x.Quantity, &x.AvgPrice, &x.UpdatedAt); err != nil {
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
	orows, err := p.DB.QueryContext(ctx, `SELECT id::text, symbol, side, quantity::float8, price::float8, notional::float8, realized_pnl::float8, created_at
FROM paper_orders WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT $2`, userID, orderLimit)
	if err != nil {
		return a, err
	}
	defer orows.Close()
	for orows.Next() {
		var o PaperOrder
		var pnl sql.NullFloat64
		if err := orows.Scan(&o.ID, &o.Symbol, &o.Side, &o.Quantity, &o.Price, &o.Notional, &pnl, &o.CreatedAt); err != nil {
			return a, err
		}
		if pnl.Valid {
			v := pnl.Float64
			o.RealizedPnL = &v
		}
		a.Orders = append(a.Orders, o)
	}
	return a, orows.Err()
}

// PaperTrade mengeksekusi order pasar simulasi pada harga USD dari server (dalam satu transaksi).
// Beli mengurangi kas dan menambah posisi (harga rata-rata tertimbang); jual hanya sebatas posisi.
func (p *PG) PaperTrade(ctx context.Context, userID, symbol, side string, qty, price float64) (PaperOrder, error) {
	o := PaperOrder{Symbol: symbol, Side: side, Quantity: qty, Price: price, Notional: qty * price}
	tx, err := p.DB.BeginTx(ctx, nil)
	if err != nil {
		return o, err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return o, err
	}
	var cash float64
	if err := tx.QueryRowContext(ctx, `SELECT cash::float8 FROM paper_accounts WHERE user_id = $1::uuid FOR UPDATE`, userID).Scan(&cash); err != nil {
		return o, err
	}
	var held, avg float64
	err = tx.QueryRowContext(ctx, `SELECT quantity::float8, avg_price::float8 FROM paper_positions WHERE user_id = $1::uuid AND symbol = $2 FOR UPDATE`, userID, symbol).Scan(&held, &avg)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return o, err
	}
	var pnl sql.NullFloat64
	switch side {
	case "buy":
		// Toleransi pembulatan sen agar "beli seluruh kas" tetap lolos.
		if o.Notional > cash+0.005 {
			return o, ErrPaperFunds
		}
		if o.Notional > cash {
			o.Notional = cash
		}
		nq := held + qty
		navg := (held*avg + qty*price) / nq
		if _, err := tx.ExecContext(ctx, `INSERT INTO paper_positions (user_id, symbol, quantity, avg_price) VALUES ($1::uuid, $2, $3, $4)
ON CONFLICT (user_id, symbol) DO UPDATE SET quantity = EXCLUDED.quantity, avg_price = EXCLUDED.avg_price, updated_at = now()`, userID, symbol, nq, navg); err != nil {
			return o, err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE paper_accounts SET cash = GREATEST(cash - $2, 0) WHERE user_id = $1::uuid`, userID, o.Notional); err != nil {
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
		pnl = sql.NullFloat64{Float64: (price - avg) * qty, Valid: true}
		if left := held - qty; left > 0 {
			if _, err := tx.ExecContext(ctx, `UPDATE paper_positions SET quantity = $3, updated_at = now() WHERE user_id = $1::uuid AND symbol = $2`, userID, symbol, left); err != nil {
				return o, err
			}
		} else if _, err := tx.ExecContext(ctx, `DELETE FROM paper_positions WHERE user_id = $1::uuid AND symbol = $2`, userID, symbol); err != nil {
			return o, err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE paper_accounts SET cash = cash + $2 WHERE user_id = $1::uuid`, userID, o.Notional); err != nil {
			return o, err
		}
	default:
		return o, errors.New("paper: sisi order tidak dikenal")
	}
	if pnl.Valid {
		v := pnl.Float64
		o.RealizedPnL = &v
	}
	if err := tx.QueryRowContext(ctx, `INSERT INTO paper_orders (user_id, symbol, side, quantity, price, notional, realized_pnl)
VALUES ($1::uuid, $2, $3, $4, $5, $6, $7) RETURNING id::text, created_at`, userID, symbol, side, o.Quantity, price, o.Notional, pnl).Scan(&o.ID, &o.CreatedAt); err != nil {
		return o, err
	}
	return o, tx.Commit()
}

// PaperReset menghapus posisi & riwayat lalu mengisi kas virtual kembali (maks. 100.000 USD).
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
