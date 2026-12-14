package api

import (
	"testing"
	"time"
)

func TestMaintenanceActive(t *testing.T) {
	end := time.Date(2026, 12, 14, 7, 0, 0, 0, time.UTC) // 15.00 WITA
	m := Maintenance{Enabled: true, Until: &end}
	if !m.Active(end.Add(-time.Second)) {
		t.Fatal("harus aktif sebelum 15.00 WITA")
	}
	if m.Active(end) || m.Active(end.Add(time.Minute)) {
		t.Fatal("harus berakhir tepat 15.00 WITA")
	}
	if (Maintenance{Enabled: false, Until: &end}).Active(end.Add(-time.Hour)) {
		t.Fatal("mati bila tidak dinyalakan")
	}
	if !(Maintenance{Enabled: true}).Active(end.Add(time.Hour)) {
		t.Fatal("tanpa batas waktu tetap aktif")
	}
}
