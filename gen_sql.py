import json
cat = [
("RRGHEA241323","Downtown","Preto Fosco","XS"),("RRGHEA241324","Downtown","Preto Fosco","S"),
("RRGHEA241325","Downtown","Preto Fosco","M"),("RRGHEA241326","Downtown","Preto Fosco","L"),
("RRGHEA241327","Downtown","Preto Fosco","XL"),("RRGHEA241328","Downtown","Preto Fosco","2XL"),
("RRGHEA241336","Downtown","Cinza Brilhante","XS"),("RRGHEA241337","Downtown","Cinza Brilhante","S"),
("RRGHEA241338","Downtown","Cinza Brilhante","M"),("RRGHEA241339","Downtown","Cinza Brilhante","L"),
("RRGHEA241340","Downtown","Cinza Brilhante","XL"),("RRGHEA241341","Downtown","Cinza Brilhante","2XL"),
("RRGHEA241335","Downtown","Branco Brilhante","XS"),("RRGHEA241342","Downtown","Branco Brilhante","S"),
("RRGHEA241343","Downtown","Branco Brilhante","M"),("RRGHEA241344","Downtown","Branco Brilhante","L"),
("RRGHEA241345","Downtown","Branco Brilhante","XL"),("RRGHEA241346","Downtown","Branco Brilhante","2XL"),
("RRGHEA241347","Swift","Preto Fosco","XS"),("RRGHEA241348","Swift","Preto Fosco","S"),
("RRGHEA241349","Swift","Preto Fosco","M"),("RRGHEA241350","Swift","Preto Fosco","L"),
("RRGHEA241351","Swift","Preto Fosco","XL"),("RRGHEA241352","Swift","Preto Fosco","2XL"),
("RRGHEA241329","MOD X","Preto Fosco","XS"),("RRGHEA241330","MOD X","Preto Fosco","S"),
("RRGHEA241331","MOD X","Preto Fosco","M"),("RRGHEA241332","MOD X","Preto Fosco","L"),
("RRGHEA241333","MOD X","Preto Fosco","XL"),("RRGHEA241334","MOD X","Preto Fosco","2XL"),
]
preco={"Downtown":599.00,"Swift":799.00,"MOD X":999.00}
gfab={"Downtown":"CAPACETE DOWNTOWN ABERTO","Swift":"CAPACETE SWIFT FECHADO","MOD X":"CAPACETE MOD X MODULAR (ESCAMOTEÁVEL)"}
MALL=list(range(13))
def esc(s): return s.replace("'","''")
rows_itens=[]; rows_est=[]
for i,(cod,mdl,cor,tam) in enumerate(cat):
    nome=f"CAPACETE {mdl.upper()} {cor.upper()} - {tam}"
    g=f"{gfab[mdl]}, COR {cor.upper()}"
    d={"n":nome,"m":MALL,"k":8,"p":0,"o":"","g":g}
    dj=json.dumps(d,ensure_ascii=False)
    ordem=1001+i
    rows_itens.append(f"  ('{cod}', {ordem}, '{esc(dj)}'::jsonb, {preco[mdl]:.2f})")
    rows_est.append(f"  ('{cod}', 0, 0)")
sql=[]
sql.append("-- acessorios_v4.sql — Capacetes Royal Enfield no catálogo")
sql.append("-- Categoria nova 'Capacetes' (k=8, adicionada no front em dados.js).")
sql.append("-- Aditiva e idempotente. Estoque inicia 0 nas duas lojas (ajustar depois).")
sql.append("begin;")
sql.append("")
sql.append("insert into public.ace_itens (cod, ordem, dados, preco) values")
sql.append(",\n".join(rows_itens))
sql.append("on conflict (cod) do update set ordem = excluded.ordem, dados = excluded.dados, preco = excluded.preco;")
sql.append("")
sql.append("-- estoque: cria com 0/0 só se ainda não existir (não zera saldo já lançado)")
sql.append("insert into public.ace_estoque (cod, rp, pp) values")
sql.append(",\n".join(rows_est))
sql.append("on conflict (cod) do nothing;")
sql.append("")
sql.append("commit;")
sql.append("")
sql.append("-- conferência:")
sql.append("-- select count(*) from public.ace_itens where dados->>'k' = '8';")
open("supabase/acessorios_v4.sql","w").write("\n".join(sql))
print("escrito supabase/acessorios_v4.sql")
print("itens:",len(rows_itens))
