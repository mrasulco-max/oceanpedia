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
// harga eksekusi diambil server dari data pasar OceanPedia saat order dikirim.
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
	// ErrPaperNoTrigger: pemicu (SL/TP/entry) sudah tidak berlaku saat dieksekusi (mis. sudah diproses permintaan lain).
	ErrPaperNoTrigger = errors.New("paper: pemicu tidak berlaku lagi")
)

// PaperExits level keluar posisi beli: stop loss, take profit, dan TP parsial (sebagian posisi
// ditutup sekali saat harga menyentuh TPPartialPrice). Nil = tidak dipasang.
type PaperExits struct {
	StopLoss       *float64 `json:"stop_loss"`
	TakeProfit     *float64 `json:"take_profit"`
	TPPartialPrice *float64 `json:"tp_partial_price"`
	TPPartialPct   *float64 `json:"tp_partial_pct"`
}

// Empty true bila tidak ada level yang dipasang.
func (e PaperExits) Empty() bool {
	return e.StopLoss == nil && e.TakeProfit == nil && e.TPPartialPrice == nil
}

// PaperPending order entry beli yang menunggu harga (limit: harga ≤ entry, stop: harga ≥ entry).
type PaperPending struct {
	ID         string    `json:"id"`
	Symbol     string    `json:"symbol"`
	Kind       string    `json:"kind"` // limit | stop
	Quantity   float64   `json:"quantity"`
	EntryPrice float64   `json:"entry_price"`
	Leverage   int       `json:"leverage"`
	Status     string    `json:"status"` // open | filled | cancelled | rejected
	Note       string    `json:"note,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
	PaperExits
}

// PaperAccount ringkasan akun simulasi (nilai dalam USD).
type PaperAccount struct {
	StartingBalance float64         `json:"starting_balance"`
	Balance         float64         `json:"balance"`
	DefaultLeverage int             `json:"default_leverage"`
	CreatedAt       time.Time       `json:"created_at"`
	ResetAt         time.Time       `json:"reset_at"`
	Positions       []PaperPosition `json:"positions"`
	Orders          []PaperOrder    `json:"orders"`
	Pending         []PaperPending  `json:"pending"`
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
	PaperExits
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
	Reason      string    `json:"reason"` // manual | stop_out | close | entry | stop_loss | take_profit | tp_partial
	CreatedAt   time.Time `json:"created_at"`
}

// PaperTradeIn masukan eksekusi order simulasi.
type PaperTradeIn struct {
	Symbol   string
	Side     string // buy | sell
	Quantity float64
	Price    float64 // harga USD dari server
	Leverage int     // untuk beli
	Reason   string  // manual | stop_out | close | entry | stop_loss | take_profit | tp_partial
	// Exits (beli): level yang dipasang/ditimpa pada posisi; field nil membiarkan level lama.
	Exits *PaperExits
	// PendingID (beli, reason entry): order entry yang diisi; diklaim dalam transaksi yang sama.
	PendingID string
	// Unrealized: P/L belum terealisasi seluruh posisi pada harga kini (dihitung API),
	// dipakai untuk margin bebas = balance + Unrealized − margin terpakai.
	Unrealized float64
}

const qPaperEnsure = `INSERT INTO paper_accounts (user_id) VALUES ($1::uuid) ON CONFLICT (user_id) DO NOTHING`

// PaperAccount mengembalikan akun simulasi pengguna (dibuat otomatis dengan saldo 100.000 USD).
func (p *PG) PaperAccount(ctx context.Context, userID string, orderLimit int) (PaperAccount, error) {
	a := PaperAccount{Positions: []PaperPosition{}, Orders: []PaperOrder{}, Pending: []PaperPending{}}
	if _, err := p.DB.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return a, err
	}
	err := p.DB.QueryRowContext(ctx, `SELECT starting_balance::float8, cash::float8, default_leverage, created_at, reset_at,
  COALESCE((SELECT sum(realized_pnl)::float8 FROM paper_orders WHERE user_id = $1::uuid), 0)
FROM paper_accounts WHERE user_id = $1::uuid`, userID).Scan(&a.StartingBalance, &a.Balance, &a.DefaultLeverage, &a.CreatedAt, &a.ResetAt, &a.RealizedPnL)
	if err != nil {
		return a, err
	}
	rows, err := p.DB.QueryContext(ctx, `SELECT symbol, quantity::float8, avg_price::float8, leverage, margin::float8, updated_at,
  stop_loss::float8, take_profit::float8, tp_partial_price::float8, tp_partial_pct::float8
FROM paper_positions WHERE user_id = $1::uuid ORDER BY updated_at DESC`, userID)
	if err != nil {
		return a, err
	}
	defer rows.Close()
	for rows.Next() {
		var x PaperPosition
		var sl, tp, tpp, tpc sql.NullFloat64
		if err := rows.Scan(&x.Symbol, &x.Quantity, &x.AvgPrice, &x.Leverage, &x.Margin, &x.UpdatedAt, &sl, &tp, &tpp, &tpc); err != nil {
			return a, err
		}
		x.PaperExits = exitsFrom(sl, tp, tpp, tpc)
		a.Positions = append(a.Positions, x)
	}
	if err := rows.Err(); err != nil {
		return a, err
	}
	prow, err := p.DB.QueryContext(ctx, `SELECT id::text, symbol, kind, quantity::float8, entry_price::float8, leverage, status, COALESCE(note, ''), created_at,
  stop_loss::float8, take_profit::float8, tp_partial_price::float8, tp_partial_pct::float8
FROM paper_pending WHERE user_id = $1::uuid AND status = 'open' ORDER BY created_at DESC LIMIT 100`, userID)
	if err != nil {
		return a, err
	}
	defer prow.Close()
	for prow.Next() {
		var x PaperPending
		var sl, tp, tpp, tpc sql.NullFloat64
		if err := prow.Scan(&x.ID, &x.Symbol, &x.Kind, &x.Quantity, &x.EntryPrice, &x.Leverage, &x.Status, &x.Note, &x.CreatedAt, &sl, &tp, &tpp, &tpc); err != nil {
			return a, err
		}
		x.PaperExits = exitsFrom(sl, tp, tpp, tpc)
		a.Pending = append(a.Pending, x)
	}
	if err := prow.Err(); err != nil {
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
	var sl, tp, tpp, tpc sql.NullFloat64
	err = tx.QueryRowContext(ctx, `SELECT quantity::float8, avg_price::float8, leverage, margin::float8,
  stop_loss::float8, take_profit::float8, tp_partial_price::float8, tp_partial_pct::float8
FROM paper_positions WHERE user_id = $1::uuid AND symbol = $2 FOR UPDATE`, userID, in.Symbol).Scan(&held, &avg, &posLev, &posMargin, &sl, &tp, &tpp, &tpc)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return o, err
	}
	var pnl sql.NullFloat64
	switch in.Side {
	case "buy":
		if in.PendingID != "" {
			// Klaim order entry: hanya satu permintaan yang boleh mengisinya.
			res, err := tx.ExecContext(ctx, `UPDATE paper_pending SET status = 'filled', updated_at = now() WHERE id = $1::uuid AND user_id = $2::uuid AND status = 'open'`, in.PendingID, userID)
			if err != nil {
				return o, err
			}
			if n, _ := res.RowsAffected(); n == 0 {
				return o, ErrPaperNoTrigger
			}
		}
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
		if in.Exits != nil && !in.Exits.Empty() {
			e := *in.Exits
			if e.TPPartialPrice == nil || e.TPPartialPct == nil {
				e.TPPartialPrice, e.TPPartialPct = nil, nil
			}
			if _, err := tx.ExecContext(ctx, `UPDATE paper_positions SET
  stop_loss = COALESCE($3, stop_loss), take_profit = COALESCE($4, take_profit),
  tp_partial_price = CASE WHEN $5::numeric IS NULL THEN tp_partial_price ELSE $5 END,
  tp_partial_pct = CASE WHEN $5::numeric IS NULL THEN tp_partial_pct ELSE $6 END
WHERE user_id = $1::uuid AND symbol = $2`, userID, in.Symbol, e.StopLoss, e.TakeProfit, e.TPPartialPrice, e.TPPartialPct); err != nil {
				return o, err
			}
		}
	case "sell":
		// Pemicu otomatis diperiksa ulang di bawah kunci baris agar tidak tereksekusi dua kali.
		switch reason {
		case "stop_loss":
			if held <= 0 || !sl.Valid || price > sl.Float64 {
				return o, ErrPaperNoTrigger
			}
			qty = held
		case "take_profit":
			if held <= 0 || !tp.Valid || price < tp.Float64 {
				return o, ErrPaperNoTrigger
			}
			qty = held
		case "tp_partial":
			if held <= 0 || !tpp.Valid || !tpc.Valid || price < tpp.Float64 {
				return o, ErrPaperNoTrigger
			}
			qty = held * tpc.Float64 / 100
			if _, err := tx.ExecContext(ctx, `UPDATE paper_positions SET tp_partial_price = NULL, tp_partial_pct = NULL WHERE user_id = $1::uuid AND symbol = $2`, userID, in.Symbol); err != nil {
				return o, err
			}
		}
		o.Quantity, o.Notional = qty, qty*price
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

func exitsFrom(sl, tp, tpp, tpc sql.NullFloat64) PaperExits {
	var e PaperExits
	f := func(n sql.NullFloat64) *float64 {
		if !n.Valid {
			return nil
		}
		v := n.Float64
		return &v
	}
	e.StopLoss, e.TakeProfit, e.TPPartialPrice, e.TPPartialPct = f(sl), f(tp), f(tpp), f(tpc)
	if e.TPPartialPrice == nil || e.TPPartialPct == nil {
		e.TPPartialPrice, e.TPPartialPct = nil, nil
	}
	return e
}

// PaperSetExits mengganti semua level keluar posisi (nil = hapus level itu).
func (p *PG) PaperSetExits(ctx context.Context, userID, symbol string, e PaperExits) error {
	if e.TPPartialPrice == nil || e.TPPartialPct == nil {
		e.TPPartialPrice, e.TPPartialPct = nil, nil
	}
	res, err := p.DB.ExecContext(ctx, `UPDATE paper_positions SET stop_loss = $3, take_profit = $4, tp_partial_price = $5, tp_partial_pct = $6, updated_at = now()
WHERE user_id = $1::uuid AND symbol = $2`, userID, symbol, e.StopLoss, e.TakeProfit, e.TPPartialPrice, e.TPPartialPct)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrPaperHoldings
	}
	return nil
}

// PaperPendingCreate menyimpan order entry beli yang menunggu harga.
func (p *PG) PaperPendingCreate(ctx context.Context, userID string, x PaperPending) (PaperPending, error) {
	if _, err := p.DB.ExecContext(ctx, qPaperEnsure, userID); err != nil {
		return x, err
	}
	e := x.PaperExits
	if e.TPPartialPrice == nil || e.TPPartialPct == nil {
		e.TPPartialPrice, e.TPPartialPct = nil, nil
	}
	x.PaperExits, x.Status = e, "open"
	err := p.DB.QueryRowContext(ctx, `INSERT INTO paper_pending (user_id, symbol, kind, quantity, entry_price, leverage, stop_loss, take_profit, tp_partial_price, tp_partial_pct)
VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id::text, created_at`,
		userID, x.Symbol, x.Kind, x.Quantity, x.EntryPrice, x.Leverage, e.StopLoss, e.TakeProfit, e.TPPartialPrice, e.TPPartialPct).Scan(&x.ID, &x.CreatedAt)
	return x, err
}

// PaperPendingClose menutup order entry yang masih terbuka: status cancelled (dibatalkan pengguna)
// atau rejected (gagal diisi, mis. margin tidak cukup) dengan catatan. False bila sudah tidak terbuka.
func (p *PG) PaperPendingClose(ctx context.Context, userID, id, status, note string) (bool, error) {
	if status != "cancelled" && status != "rejected" {
		return false, errors.New("paper: status tidak valid")
	}
	res, err := p.DB.ExecContext(ctx, `UPDATE paper_pending SET status = $3, note = NULLIF($4, ''), updated_at = now()
WHERE id = $1::uuid AND user_id = $2::uuid AND status = 'open'`, id, userID, status, note)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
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
	if _, err := tx.ExecContext(ctx, `DELETE FROM paper_pending WHERE user_id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO paper_accounts (user_id, starting_balance, cash, reset_at) VALUES ($1::uuid, $2, $2, now())
ON CONFLICT (user_id) DO UPDATE SET starting_balance = EXCLUDED.starting_balance, cash = EXCLUDED.cash, reset_at = now()`, userID, balance); err != nil {
		return err
	}
	return tx.Commit()
}
