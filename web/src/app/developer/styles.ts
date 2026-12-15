/** Gaya halaman pengembang: biru Ocean Pedia, latar terang, tombol pil, tanpa bayangan. */
export const DEV_CSS = `
.dv{--b:#2F74EB;--ink:#0B0B0F;--mut:#5F6B7D;--line:#E6ECF4;--soft:#F5F8FC;max-width:980px;margin:0 auto;padding:20px 20px 60px;color:var(--ink);font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:15px;line-height:1.6;box-sizing:border-box}
.dv *{box-sizing:border-box}
.dv a{color:var(--b)}
.dv h1,.dv h2,.dv h3{font-weight:700;line-height:1.25;margin:0}
.dv code{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:1px 5px;word-break:break-word}
.dv-top{display:flex;align-items:center;gap:10px;padding:6px 0 18px;border-bottom:1px solid var(--line)}
.dv-brand{font-weight:800;font-size:19px;color:var(--ink)!important;text-decoration:none}
.dv-tag{font-size:12px;font-weight:600;color:var(--b);background:#E8F0FF;border-radius:999px;padding:3px 10px}
.dv-sp{flex:1}
.dv-pill,.dv-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 18px;border-radius:999px;background:var(--b);color:#fff!important;font-weight:600;font-size:14px;text-decoration:none;border:0;cursor:pointer;font-family:inherit}
.dv-btn[disabled]{opacity:.6;cursor:default}
.dv-btn.ghost{background:#fff;color:var(--ink)!important;border:1px solid var(--line)}
.dv-btn.danger{background:#fff;color:#C2253A!important;border:1px solid #F3C9CF}
.dv-btn.sm{height:32px;padding:0 12px;font-size:13px}
.dv-hero{padding:34px 0 10px}
.dv-hero h1{font-size:38px;letter-spacing:-.02em}
.dv-hero p{color:var(--mut);font-size:17px;max-width:720px;margin:12px 0 22px}
.dv-facts{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.dv-facts>div{border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:6px;background:#fff}
.dv-facts strong{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut)}
.dv-toc{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 8px}
.dv-toc a{border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600;color:var(--ink);text-decoration:none}
.dv-toc a:hover{border-color:var(--b);color:var(--b)}
.dv-sec{padding:30px 0 8px;border-bottom:1px solid var(--line)}
.dv-sec h2{font-size:26px;margin-bottom:12px}
.dv-sec h3{font-size:18px;margin:22px 0 8px}
.dv-sec p{margin:10px 0;color:#2A3140}
.dv-steps,.dv-params{padding-left:20px;margin:10px 0;display:flex;flex-direction:column;gap:6px;color:#2A3140}
.dv-code{background:#0F1729;color:#E6EDF7;border-radius:14px;padding:16px 18px;overflow:auto;margin:12px 0;font-size:13px;line-height:1.55}
.dv-code code{background:none;border:0;padding:0;color:inherit;font-size:13px;white-space:pre}
.dv-table-wrap{overflow:auto;border:1px solid var(--line);border-radius:14px}
.dv-table{border-collapse:collapse;width:100%;font-size:14px}
.dv-table th,.dv-table td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}
.dv-table tr:last-child td{border-bottom:0}
.dv-table th{background:var(--soft);font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--mut)}
.dv-table td:first-child{white-space:nowrap}
.dv-card{border:1px solid var(--line);border-radius:16px;padding:18px;background:#fff;margin:12px 0}
.dv-form{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:10px;align-items:end}
.dv-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:var(--mut)}
.dv-form input{height:40px;border:1px solid var(--line);border-radius:12px;padding:0 12px;font:inherit;font-size:14px;color:var(--ink);background:#fff}
.dv-form input:focus{outline:2px solid #BFD4FB;border-color:var(--b)}
.dv-secret{border:1px solid #BFD4FB;background:#F3F7FF;border-radius:16px;padding:16px;margin:12px 0;display:flex;flex-direction:column;gap:10px}
.dv-secret code{font-size:14px;background:#fff;padding:8px 10px;display:block;user-select:all}
.dv-err{color:#C2253A;font-size:14px;margin:8px 0}
.dv-ok{color:#13804B;font-size:14px;margin:8px 0}
.dv-keys{display:flex;flex-direction:column;gap:10px;margin-top:14px}
.dv-key{border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.dv-key.off{opacity:.55}
.dv-key-main{flex:1;min-width:200px;display:flex;flex-direction:column;gap:2px}
.dv-key-main strong{font-size:15px}
.dv-key-meta{font-size:13px;color:var(--mut)}
.dv-badge{font-size:12px;font-weight:600;border-radius:999px;padding:2px 9px;background:#E7F6EE;color:#13804B}
.dv-badge.off{background:#F1F3F6;color:var(--mut)}
.dv-foot{display:flex;gap:16px;padding-top:24px;font-size:13px;color:var(--mut)}
.dv-foot a{color:var(--mut)}
@media (max-width:760px){.dv-hero h1{font-size:30px}.dv-facts{grid-template-columns:1fr}.dv-form{grid-template-columns:1fr}.dv-top .dv-pill{display:none}}
`;
