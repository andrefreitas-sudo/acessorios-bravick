'use strict';
const $=i=>document.getElementById(i),esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const sb=supabase.createClient(CFG.url,CFG.chave);
const MOD=["CLASSIC 650", "BEAR 650", "SHOTGUN 650", "SUPER METEOR 650", "INTERCEPTOR 650", "CONTINENTAL GT 650", "GUERRILLA 450", "HIMALAYAN 450", "GOAN CLASSIC 350", "BULLET 350", "HNTR 350", "CLASSIC 350", "METEOR 350"],CATS=["Proteção", "Pedaleiras e comandos", "Guiador e retrovisores", "Assentos e encostos", "Para-brisas e defletores", "Bagagem", "Iluminação", "Acabamento e outros"],FN=["fotos/f-eeb5c1699b52.jpg", "fotos/f-642123ffa560.jpg", "fotos/f-f33608e4947b.jpg", "fotos/f-39131853f56d.jpg", "fotos/f-7550b6b930b3.jpg", "fotos/f-acbc1b1dc1e7.jpg", "fotos/f-2f24801b724e.jpg"];
const dl={save:async({filename,data})=>{const u=URL.createObjectURL(new Blob([data],{type:filename.endsWith('.pdf')?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}};
const ok=r=>{if(r.error)throw Error(/fetch|network/i.test(r.error.message)?'Sem conexão. Verifique a internet e tente de novo.':r.error.message);return r.data};
const rpc=(f,p)=>sb.rpc('ace_'+f,p).then(ok);

/* Banco: lê a cada 30 s e logo depois de cada gravação. Uma leitura que começou antes de uma gravação é descartada. */
const criarBanco=(ADM,em)=>{let R=null,seq=0,caiu=false,tm;
const grava=async f=>{seq++;try{return await f()}finally{seq++}};
const reler=async()=>{if(!R)return;const s=seq;try{
const q=[sb.from('ace_solicitacoes').select('*').order('id',{ascending:false}).limit(500).then(ok)];if(ADM)q.push(sb.from('ace_projecao').select('*').then(ok),sb.from('ace_pedidos').select('*').order('numero',{ascending:false}).limit(1000).then(ok));
const [a,b,c]=await Promise.all(q);if(caiu){caiu=false;R.volta()}if(s!=seq){clearTimeout(tm);tm=setTimeout(reler,1500);return}if(ADM){R.projecao(b);R.pedidos(c)}R.solicitacoes(a)}catch(e){caiu=true;R.erro()}};
const vigia=async()=>{if(document.hidden)return;reler();try{const e=await rpc('eu');if(!e||!e.papel)return location.reload();if(e.estoque_em!=em&&!R.ocupado())location.reload()}catch{}};
setInterval(vigia,30000);addEventListener('visibilitychange',vigia);
return{receber:x=>{R=x;reler()},reler,
gravarProjecao:(c,v)=>grava(()=>sb.from('ace_projecao').upsert({cod:c,...v},{onConflict:'cod'}).then(ok)),
preco:(c,v)=>rpc('preco',{p_cod:c,p_valor:v}),
emitir:(p,l)=>grava(()=>rpc('emitir',{p_tipo:p.tipo,p_itens:p.itens,p_resp:p.resp,p_obs:p.obs,p_limpar:l})),
situacao:(n,s)=>grava(()=>sb.from('ace_pedidos').update({st:s}).eq('numero',+n).then(ok)),
solicitar:(c,q,l,o)=>grava(()=>rpc('solicitar',{p_cod:c,p_qtd:q,p_cliente:l,p_obs:o})),
cancelar:i=>grava(()=>rpc('cancelar_solicitacao',{p_id:i})),
analisar:(i,a,r)=>grava(()=>rpc('analisar',{p_id:i,p_acao:a,p_resposta:r||null})),
estoque:(i,n)=>grava(()=>rpc('atualizar_estoque',{p_itens:i,p_arquivo:n})),
acessos:()=>rpc('acessos'),definirAdm:(u,a)=>rpc('definir_adm',{p_user:u,p_adm:a}),criarAdm:(n,m,s,l)=>rpc('criar_adm',{p_nome:n,p_email:m,p_senha:s,p_loja:l})}};

const iniciar=(D,EU,ADM,db)=>{const MEU=EU.loja=='PP'?1:0;
const K=['c0','c1','t01','t10'],U=['Rio Preto','Prudente'],UL=['São José do Rio Preto','Presidente Prudente'];
const L=[['c0','Comprar para '+UL[0],'Comprar Rio Preto'],['c1','Comprar para '+UL[1],'Comprar Prudente'],['t01','Transferir de Rio Preto para Prudente','Rio Preto para Prudente'],['t10','Transferir de Prudente para Rio Preto','Prudente para Rio Preto']];
const by=Object.fromEntries(D.map(d=>[d.c,d])),el={},plan={};let ready=false,mode='wait',und=null;
const n=(c,k)=>plan[c]?.[k]||0,has=c=>K.some(k=>n(c,k)),nr=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const clean=o=>{const r={};for(const k of K){const v=Math.floor(Number(o?.[k]));if(v>0)r[k]=Math.min(v,9999)}return r};
CATS.forEach((m,i)=>$('fcat').add(new Option(m,i)));
(ADM?[['pl','Com projeção'],['ze','Sem estoque nas duas'],['rp','Só em Rio Preto'],['pp','Só em Prudente'],['am','Nas duas filiais']]:[['di','Com estoque em qualquer loja'],['mi','Com estoque na minha loja'],['ou','Só na outra loja'],['ze','Sem estoque nas duas']]).forEach(([v,t])=>$('fsit').add(new Option(t,v)));

const card=d=>{const f=d.f,q=f%36,bg=f<0?'':`style="background-image:url(${FN[Math.floor(f/36)]});background-position:${q%6*20}% ${Math.floor(q/6)*20}%"`;
const inp=(k,t)=>`<div><input id="${d.c}-${k}" data-c="${d.c}" data-k="${k}" type="number" inputmode="numeric" min="0" max="9999" step="1" placeholder="0" disabled aria-label="${t}, ${d.c}"></div>`;
const v=x=>`<div class="v ${x?'y':'z'}">${x}</div>`;
const corpo=ADM?`<div class="l">Comprar</div>${inp('c0','Comprar para Rio Preto')}${inp('c1','Comprar para Prudente')}<div class="l">Transferir<small>enviar à outra filial</small></div>${inp('t01','Enviar de Rio Preto para Prudente')}${inp('t10','Enviar de Prudente para Rio Preto')}<div class="l fim">Fica com</div><div class="v fim"></div><div class="v fim"></div>`:'';
return `<article class="c" id="p-${d.c}"><div class="f i" ${bg}>${f<0?'Foto não disponível':''}</div><div class="pr" data-p="${d.c}"></div><div class="t"><h4>${esc(d.n)}</h4><p><b>Código: ${d.c}</b></p>${d.g?`<p class="re">Tabela RE: ${esc(d.g)}</p>`:''}<p class="m">${d.m.length==MOD.length?'Todos os modelos Royal Enfield':d.m.map(i=>MOD[i]).join(', ')}</p>${d.o?`<p class="o">${esc(d.o)}</p>`:''}</div>
<div class="q"><div class="h"></div><div class="h">Rio Preto</div><div class="h">Prudente</div><div class="l">Estoque</div>${v(d.s[0])}${v(d.s[1])}${corpo}</div><p class="a" hidden></p><p class="pa" hidden></p>${ADM?'':`<div class="pv" data-v="${d.c}"></div>`}</article>`};
const PT=['Aplicação em mais de uma moto','Interceptor 650 / Continental GT 650','Aplicação em uma única moto'];
$('cards').innerHTML=PT.map((t,p)=>{const A=D.filter(d=>d.p==p),key=p==2?d=>MOD[d.m[0]]:d=>CATS[d.k];return `<div class="s"><h2>${t}</h2>${[...new Set(A.map(key))].map(g=>`<div class="u"><h3>${g}</h3><div class="g">${A.filter(d=>key(d)==g).map(card).join('')}</div></div>`).join('')}</div>`}).join('');
D.forEach(d=>{const e=$('p-'+d.c);el[d.c]={e,i:ADM?K.map(k=>$(d.c+'-'+k)):[],f:e.querySelectorAll('.v.fim'),a:e.querySelector('.a'),h:e.parentNode,p:e.querySelector('.pr'),o:e.querySelector('.pa')};d.x=nr(d.c+' '+d.n+' '+d.g)});

const warn=c=>{const d=by[c],a=[];[['t01',0],['t10',1]].forEach(([k,u])=>{if(n(c,k)>d.s[u])a.push(`${U[u]} tem ${d.s[u]} em estoque e a transferência pede ${n(c,k)}.`)});if(n(c,'t01')&&n(c,'t10'))a.push('Há transferência nos dois sentidos.');return a.join(' ')};
const paint=c=>{if(!ADM)return;const d=by[c],E=el[c];K.forEach((k,j)=>{const i=E.i[j];if(document.activeElement!==i)i.value=n(c,k)||'';i.classList.toggle('p',!!n(c,k))});
const r=[d.s[0]+n(c,'c0')-n(c,'t01')+n(c,'t10'),d.s[1]+n(c,'c1')-n(c,'t10')+n(c,'t01')];r.forEach((x,j)=>E.f[j].textContent=x);E.e.classList.toggle('on',has(c));const w=warn(c);E.a.textContent=w;E.a.hidden=!w};
const list=k=>D.filter(d=>n(d.c,k)),sum=k=>list(k).reduce((s,d)=>s+n(d.c,k),0),un=x=>x+(x==1?' unidade':' unidades');
const resumo=()=>{if(!ADM)return;const b=sum('c0')+sum('c1'),t=sum('t01')+sum('t10');$('tot').innerHTML=`Comprar <b>${b}</b> · Transferir <b>${t}</b>`;
$('rg').innerHTML=L.map(([k,t],j)=>{const A=list(k);return `<section class="li"><header class="${j<2?'k':''}"><h2>${t}</h2>${A.length?`<div><button class="b w1" data-em="${k}">Emitir PDF</button><button class="b" data-cp="${k}">Copiar</button></div>`:''}</header>${A.length?`<table><thead><tr><th>Código</th><th>Acessório</th><th>Qtd.</th></tr></thead><tbody>${A.map(d=>{const u=k=='t01'?0:1,m=k[0]=='t'&&n(d.c,k)>d.s[u];return `<tr><td><button data-go="${d.c}">${d.c}</button></td><td>${d.n}${m?`<span class="a">Só há ${d.s[u]} em ${U[u]}</span>`:''}</td><td>${n(d.c,k)}</td></tr>`}).join('')}</tbody><tfoot><tr><td colspan="2">Total: ${A.length} ${A.length==1?'código':'códigos'}</td><td>${sum(k)}</td></tr></tfoot></table>`:`<p class="e">Nada lançado. Preencha “${j<2?'Comprar':'Transferir'}” em ${U[j<2?j:j-2]} no catálogo.</p>`}</section>`}).join('')};
const ML=MOD.map(m=>m.toLowerCase().replace(/(^| )\w/g,x=>x.toUpperCase()).replace('Hntr','HNTR').replace('Gt','GT')),MS=MOD.map(m=>m.toLowerCase().replace(/ +/g,'-'));let cur=-1;
$('mt').innerHTML=ML.map((m,i)=>`<a href="#${MS[i]}">${m}<span>${D.filter(d=>d.m.includes(i)).length}</span></a>`).join('');
const G0=[...$('cards').children],GM=document.createElement('div');GM.hidden=true;$('cards').append(GM);
const dispor=m=>{if(m==cur)return;cur=m;GM.hidden=m<0;if(m<0){D.forEach(d=>el[d.c].h.append(el[d.c].e));GM.innerHTML=''}else{D.forEach(d=>el[d.c].h.append(el[d.c].e));const A=D.filter(d=>d.m.includes(m));GM.className='s';GM.innerHTML=`<h2>${ML[m]}</h2>`+CATS.map((c,k)=>A.some(d=>d.k==k)?`<div class="u"><h3>${c}</h3><div class="g" data-k="${k}"></div></div>`:'').join('');A.forEach(d=>GM.querySelector(`[data-k="${d.k}"]`).append(el[d.c].e))}
$('mi').hidden=m<0;if(m>=0){const A=D.filter(d=>d.m.includes(m)),x=A.filter(d=>d.m.length>1).length;$('mi').textContent=x?`${x} destes ${A.length} acessórios também servem em outras motos. ${ADM?'O estoque e a quantidade digitada são os mesmos em todas as abas, e o Resumo conta cada peça uma única vez.':'O estoque mostrado é o mesmo em todas as abas.'}`:`Estes ${A.length} acessórios servem só nesta moto.`}};
const filt=()=>{const q=nr($('busca').value.trim()).split(/\s+/),k=$('fcat').value,s=$('fsit').value;let c=0;
D.forEach(d=>{const [a,b]=d.s,ok=q.every(w=>d.x.includes(w))&&(cur<0||d.m.includes(cur))&&(k===''||d.k==k)&&(!s||(s=='pl'?has(d.c):s=='ze'?!a&&!b:s=='rp'?a&&!b:s=='pp'?b&&!a:s=='di'?a||b:s=='mi'?d.s[MEU]:s=='ou'?!d.s[MEU]&&d.s[1-MEU]:a&&b));el[d.c].e.hidden=!ok;c+=!!ok});
document.querySelectorAll('.u,.s').forEach(g=>g.hidden=!g.querySelector('.c:not([hidden])'));$('n').textContent=c?`${c} de ${cur<0?D.length:D.filter(d=>d.m.includes(cur)).length} acessórios`:'Nenhum acessório com esses filtros.'};

const say=t=>$('st').textContent=t,en=x=>D.forEach(d=>el[d.c].i.forEach(i=>i.disabled=!x));
let tt;const toast=(t,u)=>{$('ts').firstChild.textContent=t;$('und').hidden=!u;$('ts').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('ts').hidden=true,u?12000:3000)};
const dirty=new Set(),busy=new Set(),tm={},dk={};
const flush=async c=>{clearTimeout(tm[c]);if(busy.has(c)||!dirty.has(c))return;busy.add(c);dirty.delete(c);const ks=[...(dk[c]||K)];dk[c]=new Set;say('Salvando…');
try{await db.gravarProjecao(c,Object.fromEntries(ks.map(k=>[k,n(c,k)])));busy.delete(c);if(dirty.has(c))flush(c);else if(!dirty.size&&!busy.size)say('Tudo salvo.')}
catch(e){busy.delete(c);dirty.add(c);ks.forEach(k=>dk[c].add(k));say('Não foi possível salvar. Nova tentativa em instantes…');tm[c]=setTimeout(()=>flush(c),5000)}};
const save=(c,now,k)=>{dirty.add(c);dk[c]??=new Set;(k?[k]:K).forEach(x=>dk[c].add(x));clearTimeout(tm[c]);if(now)return flush(c);tm[c]=setTimeout(()=>flush(c),500)};
const tudoSalvo=async()=>{for(let i=0;i<40&&(dirty.size||busy.size);i++){[...dirty].forEach(flush);await new Promise(r=>setTimeout(r,200))}return !dirty.size&&!busy.size};
const put=(c,o)=>{const v=clean(o);if(Object.keys(v).length)plan[c]=v;else delete plan[c];paint(c)};
$('cards').addEventListener('input',e=>{const i=e.target,c=i.dataset.c;if(!c)return;put(c,{...plan[c],[i.dataset.k]:i.value});resumo();save(c,0,i.dataset.k)});
$('cards').addEventListener('focusout',e=>{const c=e.target.dataset?.c;if(c)setTimeout(()=>{paint(c)})});
$('cards').addEventListener('wheel',e=>{if(e.target===document.activeElement&&e.target.type=='number')e.target.blur()},{passive:true});
addEventListener('pagehide',()=>[...dirty].forEach(flush));addEventListener('visibilitychange',()=>{if(document.hidden)[...dirty].forEach(flush)});
['busca','fcat','fsit'].forEach(i=>$(i).addEventListener('input',filt));

const ROTAS=ADM?{'#solicitacoes':['vsol','nsol'],'#resumo':['vres','nres'],'#pedidos':['vped','nped'],'#estoque':['vest','nest'],...(EU.papel=='geral'?{'#acessos':['vace','nace']}:{})}:{'#meus-pedidos':['vsol','nsol']};
const view=()=>{const h=location.hash,R=ROTAS[h];['vsol','vres','vped','vest','vace'].forEach(i=>$(i).hidden=R?.[0]!=i);$('vcat').hidden=!!R;const mi=MS.indexOf(h.slice(1));if(!R&&mi!=cur){dispor(mi);filt()}
[...$('mt').children].forEach((a,i)=>i==mi?(a.setAttribute('aria-current','page'),innerWidth<760&&($('mt').scrollLeft=a.offsetLeft-60)):a.removeAttribute('aria-current'));
['ncat','nsol','nres','nped','nest','nace'].forEach(i=>(R?R[1]==i:i=='ncat')?$(i).setAttribute('aria-current','page'):$(i).removeAttribute('aria-current'));if(h=='#acessos'&&R)acessos()};
addEventListener('hashchange',()=>{view();scrollTo(0,0)});
const txt=k=>{const t=L.find(l=>l[0]==k)[1],A=list(k);return A.length?`${t.toUpperCase()}\n${A.map(d=>`${d.c} | ${d.n} | ${n(d.c,k)}`).join('\n')}\nTotal: ${un(sum(k))}`:''};
const copy=async t=>{if(!t)return toast('Não há nada lançado para copiar.');try{await navigator.clipboard.writeText(t);toast('Lista copiada.')}catch{toast('O navegador não permitiu copiar.')}};
$('rg').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.cp)return copy(txt(b.dataset.cp));if(b.dataset.em)return abrir(b.dataset.em);const c=b.dataset.go;$('busca').value='';['fcat','fsit'].forEach(i=>$(i).value='');history.replaceState(null,'','#catalogo');view();el[c].e.scrollIntoView({block:'center'});el[c].i[0].focus({preventScroll:true})});
$('cpt').onclick=()=>copy(K.map(txt).filter(Boolean).join('\n\n'));
$('lim').onclick=()=>{if(!D.some(d=>has(d.c)))return toast('Não há nada para limpar.');if(mode!='db')return toast('Aguarde a conexão com os dados.');$('cf').hidden=false;$('cfn').focus()};
$('cfn').onclick=()=>$('cf').hidden=true;
const many=async cs=>{for(let i=0;i<cs.length;i+=4)await Promise.all(cs.slice(i,i+4).map(c=>save(c,1)))};
$('cfs').onclick=()=>{und=JSON.parse(JSON.stringify(plan));const cs=Object.keys(plan);cs.forEach(c=>put(c,{}));resumo();filt();$('cf').hidden=true;toast('Projeção apagada.',1);many(cs)};
$('und').onclick=()=>{if(!und)return;const cs=Object.keys(und);cs.forEach(c=>put(c,und[c]));und=null;resumo();filt();toast('Projeção recuperada.');many(cs)};
const book=()=>{const w=XLSX.utils.book_new();L.forEach(([k,t,s])=>{const A=list(k),u=k[0]=='c'?[+k[1]]:k=='t01'?[0,1]:[1,0];const H=['Código','Acessório','Quantidade',...u.map(x=>'Estoque atual '+U[x])];const x=XLSX.utils.aoa_to_sheet([H,...A.map(d=>[d.c,d.n,n(d.c,k),...u.map(y=>d.s[y])]),['Total','',{t:'n',v:sum(k),...(A.length?{f:`SUM(C2:C${A.length+1})`}:{})}]]);x['!cols']=[{wch:13},{wch:62},{wch:12},{wch:24},{wch:24}];XLSX.utils.book_append_sheet(w,x,s)});return w};
$('xls').onclick=async()=>{if(!D.some(d=>has(d.c)))return toast('Não há nada lançado para baixar.');if(!self.XLSX)return toast('O gerador de Excel ainda não carregou. Tente de novo.');try{await dl.save({filename:'Projecao_Compras_Transferencias.xlsx',data:XLSX.write(book(),{type:'array',bookType:'xlsx'})});toast('Arquivo enviado para download.')}catch(e){if(e?.code!='declined')toast('Não foi possível baixar. Use Copiar tudo.')}};

const PV=Object.fromEntries(D.filter(d=>d.pv).map(d=>[d.c,d.pv])),rs=x=>x.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),preco=c=>PV[c]??by[c].v;
const pp=(c,ed)=>{const e=el[c].p,v=preco(c);if(ed){e.innerHTML=`<form><input id="v-${c}" inputmode="decimal" autocomplete="off" aria-label="Valor de venda, ${c}" placeholder="0,00"><button class="b r">Salvar</button></form><button data-x="1">Cancelar</button>`;const i=$('v-'+c);i.value=v?v.toLocaleString('pt-BR',{minimumFractionDigits:2}):'';i.select();return}
e.innerHTML=v?`<b>${rs(v)}</b><small>Valor de venda${ADM&&PV[c]!=null?' (ajustado pelo ADM)':''}</small>${ADM?'<button data-e="1">Alterar valor</button>':''}`:`<b>Consultar valor</b><small>Não consta na tabela</small>${ADM?'<button data-e="1">Informar valor</button>':''}`};
D.forEach(d=>pp(d.c));
$('cards').addEventListener('click',e=>{const c=e.target.closest('.pr')?.dataset.p,b=e.target.closest('button');if(!c||!b)return;if(b.dataset.e){if(mode!='db')return toast('Aguarde a conexão com os dados para alterar o valor.');pp(c,1)}else if(b.dataset.x)pp(c)});
$('cards').addEventListener('submit',async e=>{e.preventDefault();const c=e.target.closest('.pr').dataset.p,t=$('v-'+c).value.replace(/[R$\s]/g,''),v=Math.round(Number(t.includes(',')?t.replace(/\./g,'').replace(',','.'):/^\d{1,3}(\.\d{3})+$/.test(t)?t.replace(/\./g,''):t)*100)/100;
if(t&&!(v>0&&v<1e6))return toast('Digite um valor como 1.250,00.');const b=e.target.querySelector('button');b.disabled=true;try{if(!t||v===by[c].v){await db.preco(c,null);delete PV[c]}else{await db.preco(c,v);PV[c]=v}pp(c);toast('Valor salvo.')}catch{b.disabled=false;toast('Não foi possível salvar o valor.')}});
const TP={c0:'Pedido de compra',c1:'Pedido de compra',t01:'Pedido de transferência',t10:'Pedido de transferência'},DE={c0:UL[0],c1:UL[1],t01:UL[0]+' para '+UL[1],t10:UL[1]+' para '+UL[0]},SN={aberto:'Em aberto',recebido:'Recebido',cancelado:'Cancelado'};
const dh=t=>new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
let peds=[],pok=false,emk=null;L.forEach(([k,t])=>$('pt').add(new Option(t,k)));
const somaI=p=>p.itens.reduce((s,i)=>s+(+i.q||0),0);
const abertos=()=>{const o={};peds.filter(p=>p.st=='aberto').forEach(p=>p.itens.forEach(i=>{(o[i.c]??={})[p.tipo]=(o[i.c][p.tipo]||0)+(+i.q||0)}));const T={c0:'compra para Rio Preto',c1:'compra para Prudente',t01:'Rio Preto para Prudente',t10:'Prudente para Rio Preto'};
D.forEach(({c})=>{const x=o[c],e=el[c].o;e.hidden=!x;e.textContent=x?'Pedido em aberto: '+K.filter(k=>x[k]).map(k=>`${x[k]} (${T[k]})`).join(', ')+'.':''})};
const historico=()=>{const op=new Set([...document.querySelectorAll('#pl details[open]')].map(d=>d.dataset.i)),q=nr($('pb').value.trim()),t=$('pt').value,s=$('ps').value;
const A=peds.filter(p=>(!t||p.tipo==t)&&(!s||p.st==s)&&(!q||nr(p.id+' '+p.itens.map(i=>i.c+' '+i.n).join(' ')).includes(q)));
$('pl').innerHTML=A.length?A.map(p=>`<article class="pd"><h2>${TP[p.tipo]} nº ${esc(p.id)}<span class="sg ${p.st}">${SN[p.st]}</span></h2><p><b>${DE[p.tipo]}</b></p><p>${dh(p.em)} · ${p.itens.length} ${p.itens.length==1?'código':'códigos'}, ${un(somaI(p))}${p.resp?' · '+esc(p.resp):''}</p>${p.obs?`<p>${esc(p.obs)}</p>`:''}<details data-i="${esc(p.id)}" ${op.has(p.id)?'open':''}><summary>Ver itens</summary><table><thead><tr><th>Código</th><th>Acessório</th><th>Qtd.</th></tr></thead><tbody>${p.itens.map(i=>`<tr><td>${esc(i.c)}</td><td>${esc(i.n)}</td><td>${esc(i.q)}</td></tr>`).join('')}</tbody></table></details><div class="ac"><button class="b r" data-a="pdf" data-i="${esc(p.id)}">Baixar PDF</button>${p.st=='aberto'?`<button class="b" data-a="recebido" data-i="${esc(p.id)}">Marcar como recebido</button><button class="b" data-a="cancelado" data-i="${esc(p.id)}">Cancelar pedido</button>`:`<button class="b" data-a="aberto" data-i="${esc(p.id)}">Reabrir</button>`}</div></article>`).join(''):`<p>${!pok?'Carregando pedidos…':peds.length?'Nenhum pedido com esses filtros.':'Nenhum pedido emitido ainda. Vá ao Resumo e use “Emitir PDF” na lista que quiser.'}</p>`};
['pb','pt','ps'].forEach(i=>$(i).addEventListener('input',historico));

const folhas={},folha=n=>folhas[n]??=fetch(FN[n]).then(r=>{if(!r.ok)throw 0;return r.blob()}).then(createImageBitmap).catch(()=>{delete folhas[n];return null});
const foto=async c=>{const d=by[c];if(!d||d.f<0)return null;const b=await folha(Math.floor(d.f/36));if(!b)return null;const q=d.f%36,v=document.createElement('canvas');v.width=340;v.height=230;v.getContext('2d').drawImage(b,q%6*340,Math.floor(q/6)*230,340,230,0,0,340,230);return v.toDataURL('image/jpeg',.85)};
const lat=x=>String(x??'').replace(/[\u2013\u2014]/g,'-').replace(/[\u201c\u201d]/g,'"').replace(/[\u2018\u2019]/g,"'").replace(/[^\n\x20-\x7e\xa0-\xff]/g,'');
const pdf=async p=>{const F={};for(const i of p.itens)F[i.c]=await foto(i.c).catch(()=>null);
const d=new jspdf.jsPDF({unit:'mm',format:'a4'}),tr=p.tipo[0]=='t',W=210;d.setProperties({title:`${TP[p.tipo]} ${p.id}`});
d.setFillColor(196,22,28).rect(0,0,W,26,'F');d.setTextColor(255).setFont('helvetica','bold').setFontSize(17).text(TP[p.tipo].toUpperCase(),14,12);d.setFontSize(10).setFont('helvetica','normal').text('Royal Enfield Bravick - Acessórios',14,19);d.setFont('helvetica','bold').setFontSize(17).text('Nº '+p.id,W-14,12,{align:'right'});d.setFont('helvetica','normal').setFontSize(10).text(dh(p.em),W-14,19,{align:'right'});
let y=36;d.setTextColor(20).setFontSize(11);const ln=(a,b)=>{d.setFont('helvetica','bold').text(a,14,y);d.setFont('helvetica','normal');const t=d.splitTextToSize(lat(b),W-14-52);d.text(t,52,y);y+=t.length*5.2+1.5};
if(tr){const [a,b]=p.tipo=='t01'?UL:[UL[1],UL[0]];ln('Sai de:',a);ln('Vai para:',b)}else ln('Unidade:',DE[p.tipo]);if(p.resp)ln('Responsável:',p.resp);if(p.obs)ln('Observação:',p.obs);if(p.st=='cancelado'){d.setTextColor(196,22,28);ln('Situação:','PEDIDO CANCELADO');d.setTextColor(20)}
d.autoTable({startY:y+2,margin:{left:14,right:14,top:16,bottom:18},rowPageBreak:'avoid',showFoot:'lastPage',theme:'grid',head:[['Foto','Código','Acessório','Qtd.',...(tr?['Conferido']:[])]],body:p.itens.map(i=>['',lat(i.c),lat(i.n)+(by[i.c]?.g?'\nTabela RE: '+lat(by[i.c].g):''),String(i.q),...(tr?['']:[])]),foot:[[{content:`Total: ${p.itens.length} ${p.itens.length==1?'código':'códigos'}`,colSpan:3},String(somaI(p)),...(tr?['']:[])]],styles:{font:'helvetica',fontSize:10,valign:'middle',lineColor:[215,210,206],lineWidth:.2,textColor:20},headStyles:{fillColor:[21,21,21],textColor:255},footStyles:{fillColor:[244,242,240],textColor:20,fontStyle:'bold'},bodyStyles:{minCellHeight:17},columnStyles:{0:{cellWidth:25},1:{cellWidth:25,fontStyle:'bold'},3:{cellWidth:16,halign:'center',fontStyle:'bold',fontSize:12},...(tr?{4:{cellWidth:24}}:{})},
didParseCell:c=>{if(c.section!='body'&&c.cell.colSpan==1&&c.column.index==3)c.cell.styles.halign='center'},didDrawCell:c=>{if(c.section=='body'&&c.column.index==0){const f=F[p.itens[c.row.index].c];if(f)d.addImage(f,'JPEG',c.cell.x+1.5,c.cell.y+(c.cell.height-14.9)/2,22,14.9)}}});
y=d.lastAutoTable.finalY+24;if(y>272){d.addPage();y=40}d.setFont('helvetica','normal').setFontSize(10).setDrawColor(60).setTextColor(20);(tr?['Separado por (origem)','Recebido por (destino)']:['Solicitado por','Aprovado por']).forEach((t,j)=>{const x=14+j*96;d.line(x,y,x+86,y);d.text(t+'   Data: ___/___/_____',x,y+5)});
const N=d.getNumberOfPages();for(let i=1;i<=N;i++){d.setPage(i).setFontSize(9).setTextColor(90).text(`${TP[p.tipo]} nº ${p.id}`,14,289);d.text(`Página ${i} de ${N}`,W-14,289,{align:'right'})}return d};
const nomeA=p=>`${p.tipo[0]=='c'?'Compra':'Transferencia'}_${p.id}_${{c0:'Rio_Preto',c1:'Prudente',t01:'Rio_Preto_para_Prudente',t10:'Prudente_para_Rio_Preto'}[p.tipo]}.pdf`;
const baixar=async p=>{if(!self.jspdf)return toast('O gerador de PDF ainda não carregou. Tente de novo em instantes.');try{const d=await pdf(p);await dl.save({filename:nomeA(p),data:d.output('arraybuffer')});toast('PDF enviado para download.')}catch(e){toast(e?.code=='declined'?'Download não confirmado. O pedido continua em Pedidos emitidos.':'Não foi possível baixar agora. Tente em Pedidos emitidos.')}};
const abrir=k=>{if(mode!='db'||!pok)return toast('Para emitir, aguarde a conexão com os dados.');emk=k;const A=list(k),u=k=='t01'?0:1,z=k[0]=='t'?A.filter(d=>n(d.c,k)>d.s[u]).length:0;$('dt').textContent=L.find(l=>l[0]==k)[1];$('di').textContent=`${A.length} ${A.length==1?'código':'códigos'}, ${un(sum(k))}.`;$('dw').hidden=!z;$('dw').textContent=z?`${z} ${z==1?'item pede':'itens pedem'} mais do que há em estoque na origem.`:'';$('do').value='';try{$('dr').value=localStorage.getItem('ace-resp')||''}catch{}$('dz').checked=true;$('de').disabled=false;$('dl').showModal()};
$('dc').onclick=()=>$('dl').close();
$('de').onclick=async()=>{const k=emk;if(!list(k).length)return $('dl').close();$('de').disabled=true;const falha=t=>{$('de').disabled=false;$('dw').hidden=false;$('dw').textContent=t};
if(!await tudoSalvo())return falha('Ainda há quantidades não salvas. Verifique a internet e tente de novo.');
const A=list(k),lim=$('dz').checked,p={tipo:k,em:Date.now(),st:'aberto',resp:$('dr').value.trim(),obs:$('do').value.trim(),itens:A.map(d=>({c:d.c,n:d.n,q:n(d.c,k)}))};try{localStorage.setItem('ace-resp',p.resp)}catch{}
let id;try{id=String(await db.emitir(p,lim)).padStart(4,'0')}catch(e){return falha('Não foi possível guardar o pedido. Nada foi retirado da projeção. '+(e?.message||'Tente de novo.'))}
$('dl').close();if(!peds.some(x=>x.id==id)){peds.unshift({...p,id});historico();abertos()}
if(lim){p.itens.forEach(i=>{const v={...plan[i.c]};if(v[k]<=i.q)delete v[k];else v[k]-=i.q;put(i.c,v)});resumo();filt()}
db.reler();await baixar({...p,id})};
$('pl').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const p=peds.find(x=>x.id==b.dataset.i),a=b.dataset.a;if(!p)return;if(a=='pdf')return baixar(p);if(a=='cancelado'&&!b.dataset.ok){b.dataset.ok=1;b.textContent='Confirmar cancelamento';return}b.disabled=true;try{await db.situacao(p.id,a);p.st=a;historico();abertos();db.reler();toast('Pedido '+p.id+': '+SN[a].toLowerCase()+'.')}catch{b.disabled=false;toast('Não foi possível alterar o pedido.')}});
const novosPedidos=l=>{peds=l.filter(p=>Array.isArray(p.itens)&&TP[p.tipo]);pok=true;historico();abertos()};
/* ---------- solicitações dos vendedores ---------- */
const LJ={RP:0,PP:1},SS=ADM?{nova:'Nova',compra:'Em compra',transferencia:'Em transferência',chegou:'Chegou',recusada:'Recusada',cancelada:'Cancelada pelo vendedor'}:{nova:'Em análise',compra:'Em compra',transferencia:'Vindo da outra loja',chegou:'Chegou na loja',recusada:'Não aprovado',cancelada:'Cancelado por você'};
let sols=[],sok=false,abertaRec=null;
$('sh').textContent=ADM?'Peças que os vendedores pediram. Ao aprovar, a quantidade entra na projeção de compra ou de transferência, e você emite o pedido no Resumo.':'Peças que você pediu e o andamento de cada uma.';
(ADM?[['','Todas'],['nova','Novas'],['anda','Em andamento'],['fim','Encerradas']]:[['','Todos'],['nova','Em análise'],['anda','Em andamento'],['fim','Encerrados']]).forEach(([v,t])=>$('sf').add(new Option(t,v)));
const mini=c=>{const d=by[c];if(!d||d.f<0)return '<div class="mf"></div>';const q=d.f%36;return `<div class="mf" style="background-image:url(${FN[Math.floor(d.f/36)]});background-position:${q%6*20}% ${Math.floor(q/6)*20}%"></div>`};
const solicitacoes=()=>{const f=$('sf').value,A=sols.filter(s=>!f||(f=='nova'?s.st=='nova':f=='anda'?['compra','transferencia'].includes(s.st):['chegou','recusada','cancelada'].includes(s.st)));
const nv=sols.filter(s=>s.st=='nova').length;$('nsol').querySelector('b').textContent=nv||'';$('nsol').querySelector('b').hidden=!nv;
if(ADM&&document.activeElement?.id=='rm')return;
$('sl').innerHTML=A.length?A.map(s=>{const d=by[s.cod],u=LJ[s.loja],o=1-u,k=u?'t01':'t10',livre=d?d.s[o]-n(s.cod,k):0;
const bt=!ADM?(s.st=='nova'?`<button class="b" data-s="cancelar" data-i="${s.id}">Cancelar pedido</button>`:''):s.st=='nova'?(abertaRec==s.id?`<form class="rc" data-i="${s.id}"><label>Motivo para o vendedor (opcional)<input id="rm" maxlength="300" autocomplete="off"></label><button class="b r">Confirmar recusa</button><button type="button" class="b" data-s="fechar">Voltar</button></form>`:`<button class="b r" data-s="compra" data-i="${s.id}">Comprar</button>${d&&d.s[o]>0?`<button class="b" data-s="transferencia" data-i="${s.id}" ${livre<s.qtd?'disabled':''}>Transferir de ${U[o]}</button>`:''}<button class="b" data-s="recusar" data-i="${s.id}">Recusar</button>`):(['compra','transferencia'].includes(s.st)?`<button class="b" data-s="chegou" data-i="${s.id}">Marcar que chegou</button>`:'')+((['compra','transferencia'].includes(s.st)&&!s.pedido)||s.st=='recusada'?`<button class="b" data-s="nova" data-i="${s.id}">Voltar para análise</button>`:'');
return `<article class="pd so ${s.st}">${mini(s.cod)}<div><h2>${s.qtd} × ${esc(s.nome)}<span class="sg ${s.st=='nova'?'aberto':s.st=='chegou'?'recebido':''}">${SS[s.st]}</span></h2><p><b>Código: ${esc(s.cod)}</b>${ADM?` · Para ${UL[u]}`:''}</p><p>${dh(s.criado_em)}${ADM?' · '+esc(s.vendedor_nome):''}${s.cliente?' · Cliente: '+esc(s.cliente):''}</p>${s.obs?`<p>${esc(s.obs)}</p>`:''}${ADM&&d?`<p class="m">Estoque: ${d.s[0]} em Rio Preto, ${d.s[1]} em Prudente${s.st=='nova'&&d.s[o]>0&&livre<s.qtd?`. Para transferir, restam ${Math.max(livre,0)} em ${U[o]}`:''}</p>`:''}${ADM&&s.st!='nova'&&s.analisado_por?`<p class="m">Analisado por ${esc(s.analisado_por)}${s.pedido?' · Pedido nº '+String(s.pedido).padStart(4,'0'):s.em_projecao?' · Aguardando emissão no Resumo':''}</p>`:''}${s.resposta?`<p><b>${ADM?'Resposta':'Resposta do ADM'}:</b> ${esc(s.resposta)}</p>`:''}${bt?`<div class="ac">${bt}</div>`:''}</div></article>`}).join(''):`<p>${!sok?'Carregando…':sols.length?'Nada com esse filtro.':ADM?'Nenhum vendedor pediu peças ainda.':'Você ainda não pediu nenhuma peça. No catálogo, as peças zeradas na sua loja têm o botão “Pedir peça”.'}</p>`;
if(!ADM)D.forEach(d=>pedir(d.c))};
const pedir=c=>{const d=by[c],e=document.querySelector(`[data-v="${c}"]`),a=sols.filter(s=>s.cod==c&&['nova','compra','transferencia'].includes(s.st)),o=1-MEU;let h='';
if(!d.s[MEU])h=`<p>${d.s[o]?`Zerada na sua loja. Há ${d.s[o]} em ${U[o]}.`:'Zerada nas duas lojas.'}</p>${a.length?`<p class="ja">Você já pediu ${a.reduce((t,s)=>t+s.qtd,0)}: ${SS[a[0].st].toLowerCase()}.</p>`:''}<button class="b r" data-pd="${c}">Pedir peça</button>`;if(e.innerHTML!=h)e.innerHTML=h};
$('sf').addEventListener('input',solicitacoes);
const agir=async(b,f,ok)=>{if(b)b.disabled=true;try{await f();toast(ok)}catch(e){toast(e?.message||'Não foi possível concluir. Tente de novo.')}await db.reler();solicitacoes()};
$('sl').addEventListener('click',async e=>{const b=e.target.closest('button[data-s]');if(!b)return;const a=b.dataset.s,i=+b.dataset.i;
if(a=='recusar'){abertaRec=i;solicitacoes();$('rm')?.focus();return}if(a=='fechar'){abertaRec=null;b.focus();solicitacoes();return}
if(a=='cancelar'){if(!b.dataset.ok){b.dataset.ok=1;b.textContent='Confirmar cancelamento';return}return agir(b,()=>db.cancelar(i),'Pedido cancelado.')}
if(!await tudoSalvo())return toast('Ainda há quantidades não salvas. Tente de novo em instantes.');
agir(b,()=>db.analisar(i,a),{compra:'Incluído na projeção de compra.',transferencia:'Incluído na projeção de transferência.',chegou:'O vendedor verá que a peça chegou.',nova:'Voltou para análise.'}[a])});
$('sl').addEventListener('submit',e=>{e.preventDefault();const i=+e.target.dataset.i,t=$('rm').value;abertaRec=null;e.target.querySelector('button').focus();agir(null,()=>db.analisar(i,'recusada',t),'Pedido recusado.')});
let pc=null;
$('cards').addEventListener('click',e=>{const b=e.target.closest('[data-pd]');if(!b)return;pc=b.dataset.pd;$('vi').textContent=`${by[pc].n}, código ${pc}`;$('vq').value=1;$('vc').value=$('vo').value='';$('vw').hidden=true;$('ve').disabled=false;$('dv').showModal();$('vq').select()});
$('vx').onclick=()=>$('dv').close();
$('fv').onsubmit=async e=>{e.preventDefault();const q=Math.floor(+$('vq').value);if(!(q>=1&&q<=99)){$('vw').hidden=false;$('vw').textContent='Digite uma quantidade de 1 a 99.';return}
$('ve').disabled=true;try{await db.solicitar(pc,q,$('vc').value,$('vo').value);$('dv').close();toast('Pedido enviado ao ADM para análise.');await db.reler()}catch(x){$('ve').disabled=false;$('vw').hidden=false;$('vw').textContent=x?.message||'Não foi possível enviar. Tente de novo.'}};

/* ---------- atualização semanal do estoque ---------- */
let carga=null;
const cod=x=>String(x??'').replace(/\s/g,'').replace(/\.0$/,'').toUpperCase(),num=x=>typeof x=='number'?x:Number(String(x??'').trim().replace(/\./g,'').replace(',','.'));
const lerPlanilha=L=>{const h=L.findIndex(r=>r.some(c=>/c[oó]digo mercadoria/i.test(c))&&r.some(c=>/saldo/i.test(c)));if(h<0)throw Error('Não encontrei as colunas “Código Mercadoria” e “Saldo Disponível”. Use a mesma planilha do envio semanal.');
const H=L[h].map(String),ic=H.findIndex(c=>/c[oó]digo mercadoria/i.test(c)),is=H.findIndex(c=>/saldo/i.test(c)),iu=H.findIndex(c=>/cidade/i.test(c)),id=H.findIndex(c=>/descri/i.test(c));if(iu<0)throw Error('Não encontrei a coluna “CIDADE”, que diz de qual loja é cada linha.');
const q={},fora={},lin=[0,0];let ruim=0,tot=0;for(const r of L.slice(h+1)){const c=cod(r[ic]);if(!c)continue;tot++;const t=nr(String(r[iu]??'')),u=t.includes('rio preto')?0:t.includes('prudente')?1:-1,v=num(r[is]);if(u<0||!Number.isFinite(v)){ruim++;continue}lin[u]++;if(by[c]){q[c]??=[0,0];q[c][u]+=Math.max(0,Math.trunc(v))}else if(/^(KX[AQ]|1990)/.test(c)&&v>0)fora[c]=String(r[id]??'')}
if(!tot)throw Error('A planilha não tem linhas.');return{q,fora,lin,ruim}};
$('ea').onchange=async e=>{const f=e.target.files[0];$('ep').innerHTML='';carga=null;if(!f)return;if(!self.XLSX)return toast('O leitor de planilha ainda não carregou. Tente de novo.');
try{let w;try{w=XLSX.read(await f.arrayBuffer(),{type:'array'})}catch{throw Error('Não consegui ler este arquivo. Envie a planilha em Excel (.xlsx).')}const L=XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]],{header:1,raw:true,defval:''}),R=lerPlanilha(L),m=D.map(d=>({d,v:R.q[d.c]||[0,0]})).filter(({d,v})=>v[0]!=d.s[0]||v[1]!=d.s[1]),S=j=>D.reduce((s,d)=>s+d.s[j],0),N=j=>D.reduce((s,d)=>s+(R.q[d.c]?.[j]||0),0),falta=[0,1].filter(j=>!R.lin[j]),F=Object.entries(R.fora);
carga={nome:f.name,itens:Object.entries(R.q).map(([c,v])=>({c,rp:v[0],pp:v[1]}))};
$('ep').innerHTML=`<h2>Confira antes de gravar</h2><table class="es"><thead><tr><th>Peças em estoque</th><th>Hoje</th><th>Planilha</th></tr></thead><tbody>${[0,1].map(j=>`<tr><td>${UL[j]}</td><td>${S(j)}</td><td>${N(j)}</td></tr>`).join('')}</tbody></table>
${falta.length?`<p class="a">A planilha não tem nenhuma linha de ${falta.map(j=>UL[j]).join(' e ')}. Se gravar assim, essa loja fica com tudo zerado.</p><label class="ck"><input type="checkbox" id="ez"><span>Está certo, quero gravar mesmo assim</span></label>`:''}${R.ruim?`<p class="a">${R.ruim} linhas ignoradas: sem cidade ou saldo reconhecido.</p>`:''}
<p>${m.length?`${m.length} ${m.length==1?'acessório muda':'acessórios mudam'} de quantidade.`:'Nenhuma quantidade muda.'} Os que não aparecem na planilha ficam com zero.</p>
<div class="ac"><button class="b r" id="eg" ${falta.length||!carga.itens.length?'disabled':''}>Gravar novo estoque</button></div>
${m.length?`<details open><summary>Ver mudanças</summary><table><thead><tr><th>Código</th><th>Acessório</th><th>Rio Preto</th><th>Prudente</th></tr></thead><tbody>${m.map(({d,v})=>`<tr><td>${d.c}</td><td>${esc(d.n)}</td>${[0,1].map(j=>`<td>${d.s[j]==v[j]?v[j]:`${d.s[j]} → <b>${v[j]}</b>`}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`:''}
${F.length?`<details><summary>${F.length} códigos de acessório na planilha que não estão no catálogo</summary><table><tbody>${F.map(([c,t])=>`<tr><td>${esc(c)}</td><td>${esc(t)}</td></tr>`).join('')}</tbody></table></details>`:''}`;
if($('ez'))$('ez').onchange=x=>$('eg').disabled=!x.target.checked||!carga.itens.length;
$('eg').onclick=async()=>{$('eg').disabled=true;$('eg').textContent='Gravando…';if(!await tudoSalvo()){$('eg').disabled=false;$('eg').textContent='Gravar novo estoque';return toast('Ainda há quantidades não salvas. Tente de novo.')}try{await db.estoque(carga.itens,carga.nome);location.hash='';location.reload()}catch(x){$('eg').disabled=false;$('eg').textContent='Gravar novo estoque';toast(x?.message||'Não foi possível gravar.')}}
}catch(x){$('ep').innerHTML=`<p class="a">${esc(x?.message||'Não foi possível ler este arquivo.')}</p>`}};

/* ---------- acessos (só ADM geral) ---------- */
const NV={geral:'ADM geral',estoque:'ADM Estoque'};
const acessos=async()=>{let A;try{A=await db.acessos()}catch(e){$('al').innerHTML=`<p class="a">${esc(e?.message||'Não foi possível carregar.')}</p>`;return}
$('al').innerHTML=`<table><thead><tr><th>Pessoa</th><th>Loja</th><th>Acesso aqui</th></tr></thead><tbody>${A.map(p=>`<tr><td><b>${esc(p.nome)}</b><small>${esc(p.email)}</small></td><td>${U[LJ[p.loja]]||''}</td><td>${NV[p.nivel]||'Vendedor'}${p.nivel=='geral'?'':`<br><button data-u="${esc(p.id)}" data-q="${p.nivel?0:1}">${p.nivel?(p.so_estoque?'Remover acesso':'Voltar a vendedor'):'Tornar ADM Estoque'}</button>`}</td></tr>`).join('')}</tbody></table>`};
$('al').addEventListener('click',async e=>{const b=e.target.closest('button[data-u]');if(!b)return;if(!b.dataset.ok){b.dataset.ok=1;b.textContent='Toque de novo para confirmar';return}b.disabled=true;try{await db.definirAdm(b.dataset.u,b.dataset.q=='1');toast('Acesso alterado.')}catch(x){toast(x?.message||'Não foi possível alterar.')}acessos()});
$('fa').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await db.criarAdm($('an').value,$('am').value,$('as').value,$('ao').value);e.target.reset();toast('ADM Estoque cadastrado. Passe a ele o e-mail e a senha.');acessos()}catch(x){toast(x?.message||'Não foi possível cadastrar.')}b.disabled=false};

/* ---------- início e sincronização ---------- */
db.receber({
projecao:l=>{const got=Object.fromEntries(l.map(r=>[r.cod,r]));D.forEach(({c})=>{if(dirty.has(c)||busy.has(c))return;const v=clean(got[c]);if(JSON.stringify(v)!=JSON.stringify(clean(plan[c])))put(c,v)});resumo();if(!ready){ready=true;mode='db';en(true);say('Pronto. O que você digitar é salvo automaticamente.');filt()}},
pedidos:l=>novosPedidos(l.map(p=>({...p,id:String(p.numero).padStart(4,'0'),em:Date.parse(p.em)}))),
solicitacoes:l=>{sols=l;sok=true;solicitacoes()},
ocupado:()=>dirty.size||busy.size||document.querySelector('dialog[open]')||carga,
erro:()=>say('Sem conexão com os dados. Tentando de novo…'),volta:()=>say(ADM?'Tudo salvo.':'')});
D.forEach(d=>paint(d.c));resumo();filt();if(ADM)historico();solicitacoes();view();
};

/* ---------- entrada ---------- */
const tela=t=>['vload','vlogin','app'].forEach(i=>$(i).hidden=i!=t);
const entrar=async()=>{tela('vload');$('vload').textContent='Carregando o catálogo…';
let e,I,E;try{const {data}=await sb.auth.getSession();if(!data.session){tela('vlogin');return}
[e,I,E]=await Promise.all([rpc('eu'),sb.from('ace_itens').select('*').order('ordem').then(ok),sb.from('ace_estoque').select('*').then(ok)])}
catch(x){if(/jwt|session|token/i.test(x.message)){await sb.auth.signOut({scope:'local'});tela('vlogin');return}$('vload').innerHTML='Não foi possível carregar. Verifique a internet. <button class="b" id="tn">Tentar de novo</button>';$('tn').onclick=entrar;return}
if(!e?.papel){await sb.auth.signOut({scope:'local'});tela('vlogin');$('lm').textContent='Este usuário não tem acesso. Fale com o ADM.';return}
const s=Object.fromEntries(E.map(x=>[x.cod,[x.rp,x.pp]])),D=I.map(x=>({...x.dados,c:x.cod,s:s[x.cod]||[0,0],v:x.preco==null?null:+x.preco,pv:x.preco_manual==null?null:+x.preco_manual}));
const como=e.papel!='vendedor'&&sessionStorage.getItem('ace-ver')=='1',ADM=e.papel!='vendedor'&&!como;
document.body.classList.toggle('adm',ADM);document.body.classList.toggle('geral',ADM&&e.papel=='geral');
$('un').textContent=(e.nome||'').toLowerCase().replace(/(^|\s)\S/g,x=>x.toUpperCase());$('ul').textContent=ADM?(e.papel=='geral'?'ADM geral':'ADM Estoque'):e.loja=='PP'?'Presidente Prudente':'São José do Rio Preto';
$('bv').hidden=e.papel=='vendedor';$('bv').textContent=como?'Voltar ao painel do ADM':'Ver como vendedor';$('bv').onclick=()=>{como?sessionStorage.removeItem('ace-ver'):sessionStorage.setItem('ace-ver','1');location.hash='';location.reload()};
const dt=e.estoque_em&&new Date(e.estoque_em),dias=dt?Math.floor((Date.now()-dt)/864e5):0;$('ed').textContent=dt?`Estoque atualizado em ${dt.toLocaleDateString('pt-BR')}.`:'Estoque ainda não informado.';$('ed').append(ADM?'':' Confirme a peça na prateleira antes de fechar a venda.');$('ev').hidden=!(dias>7);$('ev').textContent=`O estoque está há ${dias} dias sem atualização.`;
$('nsol').firstChild.textContent=ADM?'Solicitações':'Meus pedidos';$('ncat').textContent=ADM?'Estoque geral':'Catálogo';
tela('app');iniciar(D,e,ADM,criarBanco(ADM,e.estoque_em))};
$('fl').onsubmit=async v=>{v.preventDefault();$('lb').disabled=true;$('lm').textContent='';const r=await sb.auth.signInWithPassword({email:$('le').value.trim().toLowerCase(),password:$('ls').value}).catch(()=>({error:{message:'fetch'}}));$('lb').disabled=false;if(r.error){$('lm').textContent=/fetch|network/i.test(r.error.message)?'Sem conexão. Verifique a internet.':'E-mail ou senha incorretos.';return}$('ls').value='';entrar()};
$('bs').onclick=async()=>{await sb.auth.signOut({scope:'local'});sessionStorage.removeItem('ace-ver');location.hash='';location.reload()};
$('bt').onclick=()=>{$('ts1').value='';$('tm').hidden=true;$('dt2').showModal()};$('tx').onclick=()=>$('dt2').close();
$('ft').onsubmit=async v=>{v.preventDefault();const r=await sb.auth.updateUser({password:$('ts1').value});$('tm').hidden=false;$('tm').textContent=r.error?'Não foi possível trocar: '+r.error.message:'Senha trocada. Ela vale também no Vendas Royal.';if(!r.error)$('ts1').value=''};
if('serviceWorker' in navigator&&location.protocol=='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
entrar();
